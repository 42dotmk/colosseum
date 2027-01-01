import type { StrapiInstance, UserIdentity } from '../../../utils/types';
/**
 * event controller
 */

import { factories } from '@strapi/strapi';
import {
  canUserRegisterNow,
  canUserRegisterForEvent,
  canUserSeeInviteOnlyEvent,
  isRegistrationOpenNow,
} from '../../../utils/event-registration';
import { getCurrentUser, isApiTokenRequest } from '../../../utils/current-user';
import {
  getPlayableEventIds,
  getRegisteredEventIds,
  visibleEventScope,
} from '../../../utils/event-access';
import { withLock } from '../../../utils/lock';
import { findParticipantPage } from '../../../utils/participant-query';
import { eventView, problemSummaryView } from '../../../utils/participant-view';
import {
  calculateSubmissionScore,
  calculateProblemSubmissionStats,
  getProblemPoints,
  round2,
  shouldUseTestCaseInLiveScore,
  type ExecutionLike,
  type LeaderboardVisibilityMode,
  type ProblemLike,
  type TestCaseLike,
} from '../../../utils/scoring';

type SubmissionLike = {
  documentId: string;
  createdAt?: string;
  metadata?: {
    mode?: string;
  };
  user?: {
    documentId: string;
    username?: string;
    email?: string;
  };
  problem?: ProblemLike;
  executions?: ExecutionLike[];
  event?: {
    documentId: string;
  };
};

export type TrainingProblemLike = {
  documentId: string;
  testCases?: TestCaseLike[];
};

type EventRegistrationLike = {
  documentId: string;
  registeredAt?: string;
  user?: {
    documentId?: string;
    id?: number;
    username?: string;
    email?: string;
  };
};

type EventLike = {
  documentId: string;
  title?: string;
  start?: string;
  end?: string;
  registrationMode?: 'open' | 'invite_only';
  allowedRegistrationUsers?: string | null;
  allowPostStartRegistration?: boolean;
  problems?: ProblemLike[];
};

const getEventRegistrations = async (strapi: StrapiInstance, eventDocumentId: string) =>
  (await strapi.documents('api::event-registration.event-registration').findMany({
    filters: {
      event: {
        documentId: eventDocumentId,
      },
    },
    populate: ['user'],
    pagination: {
      page: 1,
      pageSize: 10000,
    },
  })) as EventRegistrationLike[];

const isUserRegisteredForEvent = (
  registrations: EventRegistrationLike[],
  user: UserIdentity | null | undefined,
) => {
  if (!user) {
    return false;
  }

  return registrations.some((registration) => {
    const registrationUser = registration.user;
    if (!registrationUser) {
      return false;
    }

    if (
      registrationUser.documentId &&
      user.documentId &&
      registrationUser.documentId === user.documentId
    ) {
      return true;
    }

    if (
      typeof registrationUser.id === 'number' &&
      typeof user.id === 'number' &&
      registrationUser.id === user.id
    ) {
      return true;
    }

    return false;
  });
};

const ensureEventIsVisibleForUser = async (
  strapi: StrapiInstance,
  event: EventLike,
  user: UserIdentity | null | undefined,
) => {
  const registrations = await getEventRegistrations(strapi, event.documentId);
  const isRegistered = isUserRegisteredForEvent(registrations, user);

  return canUserSeeInviteOnlyEvent(
    {
      documentId: event.documentId,
      registrationMode: event.registrationMode,
      allowedRegistrationUsers: event.allowedRegistrationUsers,
    },
    user,
    isRegistered,
  );
};

const hasEventStarted = (event: EventLike, nowMs = Date.now()) => {
  if (!event.start) {
    return true;
  }

  const startMs = new Date(event.start).getTime();
  if (Number.isNaN(startMs)) {
    return true;
  }

  return startMs <= nowMs;
};

const hasEventEnded = (event: EventLike, nowMs = Date.now()) =>
  !!event.end && new Date(event.end).getTime() <= nowMs;

/** Problems appear when the event starts; their statements only for users who may open them. */
const toEventResponse = (event: EventLike, isPlayable: boolean) => {
  const canReadStatements = isPlayable || hasEventEnded(event);
  return {
    ...eventView(event),
    // By this clock, which decides about the problems and scores. The one of the participant may differ
    started: hasEventStarted(event),
    ended: hasEventEnded(event),
    problems: hasEventStarted(event)
      ? (event.problems ?? []).map((problem: any) => ({
          ...problemSummaryView(problem),
          ...(canReadStatements ? { description: problem.description } : {}),
        }))
      : [],
  };
};

/**
 * Submissions with only what a leaderboard needs, oldest first. Leaving out source code, output and test data matters:
 * a contest easily has 20,000 executions.
 */
const loadScoredSubmissions = async (
  strapi: StrapiInstance,
  filters: Record<string, unknown>,
  status: 'draft' | 'published',
) =>
  (await strapi.documents('api::submission.submission').findMany({
    status,
    filters,
    fields: ['createdAt', 'metadata'],
    populate: {
      user: { fields: ['username'] },
      problem: { fields: ['documentId'] },
      executions: {
        fields: ['processed', 'passed', 'executionTime'],
        populate: { testCase: { fields: ['documentId'] } },
      },
    },
    sort: 'createdAt:asc',
  })) as SubmissionLike[];

const loading = new Map<string, Promise<SubmissionLike[]>>();

/** Participants who open the same leaderboard at the same moment share one query. Nothing is kept afterwards. */
const findScoredSubmissions = (
  strapi: StrapiInstance,
  filters: Record<string, unknown>,
  status: 'draft' | 'published' = 'draft',
) => {
  const key = JSON.stringify([filters, status]);
  const running = loading.get(key);
  if (running) return running;

  const submissions = loadScoredSubmissions(strapi, filters, status).finally(() =>
    loading.delete(key),
  );
  loading.set(key, submissions);
  return submissions;
};

const EVENT_POPULATE = { problems: true, supportedLanguages: true };

export default factories.createCoreController('api::event.event', ({ strapi }) => ({
  async find(ctx) {
    // Admin-issued API tokens are trusted server-to-server credentials: Strapi already enforced their permissions
    if (isApiTokenRequest(ctx)) {
      return super.find(ctx);
    }

    const user = await getCurrentUser(strapi, ctx);
    if (!user) {
      return ctx.unauthorized('Authentication required');
    }

    const registeredEventIds = await getRegisteredEventIds(strapi, user);
    const playableEventIds = await getPlayableEventIds(strapi, user);
    const { rows, meta } = await findParticipantPage(strapi, ctx, 'api::event.event', {
      filterable: ['documentId', 'title', 'start', 'end'],
      sortable: ['start', 'end', 'title', 'createdAt'],
      defaultSort: 'createdAt:asc',
      scope: await visibleEventScope(strapi, user, registeredEventIds),
      populate: EVENT_POPULATE,
    });
    return {
      data: rows.map((event: EventLike) =>
        toEventResponse(event, playableEventIds.includes(event.documentId)),
      ),
      meta,
    };
  },

  async findOne(ctx) {
    if (isApiTokenRequest(ctx)) {
      return super.findOne(ctx);
    }

    const user = await getCurrentUser(strapi, ctx);
    if (!user) {
      return ctx.unauthorized('Authentication required');
    }

    const event = (await strapi.documents('api::event.event').findOne({
      documentId: ctx.params.id,
      populate: EVENT_POPULATE,
      status: 'published',
    } as any)) as EventLike | null;

    if (!event || !(await ensureEventIsVisibleForUser(strapi, event, user))) {
      return ctx.notFound('Event not found');
    }

    const playableEventIds = await getPlayableEventIds(strapi, user);
    const view = toEventResponse(event, playableEventIds.includes(event.documentId));

    const submissions = (await strapi.documents('api::submission.submission').findMany({
      filters: {
        event: {
          documentId: event.documentId,
        },
        user: {
          documentId: user.documentId,
        },
      },
      populate: {
        event: true,
        problem: {
          populate: {
            testCases: true,
          },
        },
        executions: {
          populate: {
            testCase: true,
          },
        },
      },
      sort: ['createdAt:asc'],
      pagination: {
        page: 1,
        pageSize: 10000,
      },
    })) as SubmissionLike[];

    const problems = view.problems.map((problem: any) => {
      const submissionsForProblem = submissions
        .filter((submission) => submission.problem?.documentId === problem.documentId)
        .map((submission: any) => {
          const result = calculateSubmissionScore(
            submission.problem,
            submission.executions || [],
            hasEventEnded(event),
          );
          return {
            score: result.score,
            maxScore: result.problemMaxScore,
            solved: result.solved,
          };
        });
      return {
        ...problem,
        ...calculateProblemSubmissionStats(submissionsForProblem),
      };
    });

    return { data: { ...view, problems }, meta: {} };
  },

  async registrationStatus(ctx) {
    const eventId = ctx.params.id as string;
    if (!eventId) {
      return ctx.badRequest('Missing event id');
    }

    const user = await getCurrentUser(strapi, ctx);
    if (!user) {
      return ctx.unauthorized('Authentication required');
    }

    const event = (await strapi.documents('api::event.event').findOne({
      documentId: eventId,
      status: 'published',
    })) as EventLike | null;

    if (!event) {
      return ctx.notFound('Event not found');
    }

    const registrations = await getEventRegistrations(strapi, event.documentId);
    const isRegistered = isUserRegisteredForEvent(registrations, user);
    const isEligible = canUserRegisterForEvent(
      {
        documentId: event.documentId,
        start: event.start,
        registrationMode: event.registrationMode,
        allowedRegistrationUsers: event.allowedRegistrationUsers,
        allowPostStartRegistration: event.allowPostStartRegistration,
      },
      user,
    );
    const registrationOpen = isRegistrationOpenNow({
      documentId: event.documentId,
      start: event.start,
      allowPostStartRegistration: event.allowPostStartRegistration,
    });
    const canRegister = canUserRegisterNow(
      {
        documentId: event.documentId,
        start: event.start,
        registrationMode: event.registrationMode,
        allowedRegistrationUsers: event.allowedRegistrationUsers,
        allowPostStartRegistration: event.allowPostStartRegistration,
      },
      user,
    );

    ctx.body = {
      eventId: event.documentId,
      registrationMode: event.registrationMode || 'open',
      allowPostStartRegistration: !!event.allowPostStartRegistration,
      registrationOpen,
      isEligible,
      isRegistered,
      canRegister: canRegister && !isRegistered,
    };
  },

  async register(ctx) {
    const eventId = ctx.params.id as string;
    if (!eventId) {
      return ctx.badRequest('Missing event id');
    }

    const user = await getCurrentUser(strapi, ctx);
    if (!user) {
      return ctx.unauthorized('Authentication required');
    }

    const event = (await strapi.documents('api::event.event').findOne({
      documentId: eventId,
      status: 'published',
    })) as EventLike | null;

    if (!event) {
      return ctx.notFound('Event not found');
    }

    const canRegister = canUserRegisterNow(
      {
        documentId: event.documentId,
        start: event.start,
        registrationMode: event.registrationMode,
        allowedRegistrationUsers: event.allowedRegistrationUsers,
        allowPostStartRegistration: event.allowPostStartRegistration,
      },
      user,
    );

    if (!canRegister) {
      return ctx.forbidden('You are not allowed to register for this event');
    }

    const alreadyRegistered = await withLock(strapi, `registrations:${user.id}`, async () => {
      const existing = await strapi
        .documents('api::event-registration.event-registration')
        .findFirst({
          filters: { event: { documentId: event.documentId }, user: { id: user.id } },
          fields: ['documentId'],
        });
      if (existing) {
        return true;
      }

      await (strapi.documents as any)('api::event-registration.event-registration').create({
        data: {
          event: event.documentId,
          user: user.documentId || user.id,
          registeredAt: new Date(),
        },
      });
      return false;
    });

    ctx.body = { ok: true, alreadyRegistered };
  },

  async trainingLeaderboard(ctx) {
    const user = await getCurrentUser(strapi, ctx);
    if (!user) {
      return ctx.unauthorized('Authentication required');
    }

    const now = Date.now();

    const endedEvents = await strapi.documents('api::event.event').findMany({
      status: 'published',
      filters: {
        end: {
          $lt: new Date(now).toISOString(),
        },
      },
      populate: {
        problems: {
          populate: {
            testCases: true,
          },
        },
      },
      pagination: {
        page: 1,
        pageSize: 10000,
      },
    });

    const trainingProblems = ((endedEvents || []) as any[])
      .flatMap((event) => event.problems || [])
      .filter((problem: any) => !!problem?.documentId) as ProblemLike[];

    const problemById = new Map(
      trainingProblems
        .filter((problem) => problem.testCases?.length)
        .map((problem) => [problem.documentId, problem]),
    );

    const submissions = await findScoredSubmissions(
      strapi,
      { problem: { documentId: { $in: [...problemById.keys()] } } },
      'published',
    );

    // Per user, the time of the fastest solution of each solved problem
    const solvers = new Map<string, { username?: string; times: Map<string, number> }>();

    for (const { metadata, user: solver, problem, executions } of submissions) {
      const trainingProblem = problemById.get(problem?.documentId ?? '');
      if (metadata?.mode !== 'practice' || !solver?.documentId || !trainingProblem) {
        continue;
      }

      const result = calculateSubmissionScore(trainingProblem, executions || [], true);
      if (!result.solved) {
        continue;
      }

      const { times } = solvers.get(solver.documentId) ?? { times: new Map<string, number>() };
      const best = times.get(trainingProblem.documentId) ?? Infinity;
      times.set(trainingProblem.documentId, Math.min(best, result.totalExecutionTime));
      solvers.set(solver.documentId, { username: solver.username, times });
    }

    const rows = Array.from(solvers, ([documentId, { username, times }]) => ({
      user: {
        documentId,
        username,
        displayName: username || `user-${documentId.slice(0, 8)}`,
      },
      solvedCount: times.size,
      totalTime: [...times.values()].reduce((sum, time) => sum + time, 0),
    }));

    const leaderboard = rows
      .sort((a, b) => {
        if (b.solvedCount !== a.solvedCount) return b.solvedCount - a.solvedCount;
        if (a.totalTime !== b.totalTime) return a.totalTime - b.totalTime;
        return a.user.displayName.localeCompare(b.user.displayName);
      })
      .map((row, index) => ({
        rank: index + 1,
        ...row,
      }));

    ctx.body = {
      totals: {
        problems: problemById.size,
      },
      leaderboard,
    };
  },

  async leaderboard(ctx) {
    const eventId = ctx.params.id as string;

    if (!eventId) {
      return ctx.badRequest('Missing event id');
    }

    // The route is not protected by the auth middleware (auth: false), so require a user here:
    // the leaderboard lists participants and must not be readable anonymously.
    const requester = await getCurrentUser(strapi, ctx);
    if (!requester) {
      return ctx.unauthorized('Authentication required');
    }

    const event = await strapi.documents('api::event.event').findOne({
      documentId: eventId,
      status: 'published',
      populate: {
        problems: {
          populate: {
            testCases: true,
          },
        },
      },
    });

    if (!event || !(await ensureEventIsVisibleForUser(strapi, event as EventLike, requester))) {
      return ctx.notFound('Event not found');
    }

    const now = Date.now();
    const eventStarted = hasEventStarted(event as EventLike, now);
    const eventEnded = event.end ? new Date(event.end).getTime() <= now : false;

    if (!eventStarted) {
      ctx.body = {
        event: {
          documentId: event.documentId,
          title: event.title,
          start: event.start,
          end: event.end,
          eventStarted: false,
          eventEnded,
        },
        totals: {
          maxPoints: 0,
          scoredCap: 0,
        },
        leaderboardAvailable: false,
        problems: [],
        leaderboard: [],
      };
      return;
    }

    const uniqueProblems = Array.from(
      new Map(
        ((event.problems || []) as ProblemLike[])
          .filter((problem) => !!problem?.documentId)
          .map((problem) => [problem.documentId, problem]),
      ).values(),
    );

    const problems = uniqueProblems.map((problem) => ({
      ...problem,
      points: getProblemPoints(problem),
      leaderboardVisibilityMode:
        (problem.leaderboardVisibilityMode as LeaderboardVisibilityMode) || 'public_only_live',
      testCases: problem.testCases || [],
    }));

    const registrations = await getEventRegistrations(strapi, event.documentId);

    const submissions = await findScoredSubmissions(strapi, {
      event: { documentId: event.documentId },
    });

    const problemMap = new Map(problems.map((problem) => [problem.documentId, problem]));
    const bestByUserProblem = new Map<
      string,
      {
        score: number;
        time: number;
        createdAtTs: number;
        solved: boolean;
        problemId: string;
      }
    >();

    for (const submission of submissions) {
      if (submission?.metadata?.mode === 'practice') {
        continue;
      }

      if (!submission.user?.documentId || !submission.problem?.documentId) {
        continue;
      }

      const problem = problemMap.get(submission.problem.documentId);
      if (!problem) {
        continue;
      }

      const { score, totalExecutionTime, solved } = calculateSubmissionScore(
        problem,
        submission.executions || [],
        eventEnded,
      );
      const createdAtTs = submission.createdAt
        ? new Date(submission.createdAt).getTime()
        : Number.MAX_SAFE_INTEGER;

      const key = `${submission.user.documentId}::${problem.documentId}`;
      const existing = bestByUserProblem.get(key);

      // The best submission counts, the earliest one of equals: submitting again never costs points
      const shouldReplace =
        !existing ||
        score > existing.score ||
        (score === existing.score && solved && !existing.solved);

      if (shouldReplace) {
        bestByUserProblem.set(key, {
          score,
          time: totalExecutionTime,
          createdAtTs,
          solved,
          problemId: problem.documentId,
        });
      }
    }

    const usersById = new Map<string, { documentId: string; username?: string }>();
    submissions.forEach((submission) => {
      if (submission.user?.documentId && !usersById.has(submission.user.documentId)) {
        usersById.set(submission.user.documentId, submission.user);
      }
    });

    registrations.forEach((registration) => {
      if (!registration.user?.documentId) {
        return;
      }

      if (!usersById.has(registration.user.documentId)) {
        usersById.set(registration.user.documentId, {
          documentId: registration.user.documentId,
          username: registration.user.username,
        });
      }
    });

    const rows = new Map<
      string,
      {
        user: { documentId: string; username?: string; displayName: string };
        totalScore: number;
        solvedCount: number;
        totalTime: number;
        lastSubmissionTs: number;
        byProblem: Record<string, { score: number }>;
      }
    >();

    for (const [key, best] of bestByUserProblem.entries()) {
      const [userId] = key.split('::');
      const user = usersById.get(userId);
      const displayName = user?.username || `user-${userId.slice(0, 8)}`;

      if (!rows.has(userId)) {
        rows.set(userId, {
          user: {
            documentId: userId,
            username: user?.username,
            displayName,
          },
          totalScore: 0,
          solvedCount: 0,
          totalTime: 0,
          lastSubmissionTs: 0,
          byProblem: {},
        });
      }

      const row = rows.get(userId)!;
      row.totalScore += best.score;
      row.totalTime += best.time;
      row.lastSubmissionTs = Math.max(row.lastSubmissionTs, best.createdAtTs);
      row.byProblem[best.problemId] = { score: best.score };

      if (best.solved) {
        row.solvedCount += 1;
      }
    }

    for (const registration of registrations) {
      const registrationUser = registration.user;
      if (!registrationUser?.documentId) {
        continue;
      }

      if (rows.has(registrationUser.documentId)) {
        continue;
      }

      const displayName =
        registrationUser.username || `user-${registrationUser.documentId.slice(0, 8)}`;

      rows.set(registrationUser.documentId, {
        user: {
          documentId: registrationUser.documentId,
          username: registrationUser.username,
          displayName,
        },
        totalScore: 0,
        solvedCount: 0,
        totalTime: 0,
        lastSubmissionTs: registration.registeredAt
          ? new Date(registration.registeredAt).getTime()
          : Number.MAX_SAFE_INTEGER,
        byProblem: {},
      });
    }

    const ranked = Array.from(rows.values())
      .map((row) => ({
        ...row,
        totalScore: round2(row.totalScore),
        problemScores: problems.map((problem) => ({
          problemId: problem.documentId,
          score: row.byProblem[problem.documentId]?.score ?? 0,
          maxScore: problem.points,
        })),
      }))
      .sort((a, b) => {
        if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
        if (b.solvedCount !== a.solvedCount) return b.solvedCount - a.solvedCount;
        if (a.totalTime !== b.totalTime) return a.totalTime - b.totalTime;
        return a.lastSubmissionTs - b.lastSubmissionTs;
      })
      .map((row, index) => ({
        rank: index + 1,
        ...row,
      }));

    const totalMaxPoints = problems.reduce((sum, problem) => sum + problem.points, 0);
    const totalScoredCap = problems.reduce((sum, problem) => {
      const scopedCases = (problem.testCases || []).filter((testCase) =>
        shouldUseTestCaseInLiveScore(problem, testCase, eventEnded),
      );

      if (scopedCases.length === 0) {
        return sum;
      }

      return sum + problem.points;
    }, 0);

    ctx.body = {
      event: {
        documentId: event.documentId,
        title: event.title,
        start: event.start,
        end: event.end,
        eventStarted: true,
        eventEnded,
      },
      totals: {
        maxPoints: totalMaxPoints,
        scoredCap: totalScoredCap,
      },
      leaderboardAvailable: true,
      problems: problems.map((problem) => ({
        documentId: problem.documentId,
        title: problem.title,
        points: problem.points,
        leaderboardVisibilityMode: problem.leaderboardVisibilityMode || 'public_only_live',
      })),
      leaderboard: ranked,
    };
  },
}));
