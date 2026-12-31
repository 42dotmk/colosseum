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
} from '../../../utils/scoring';

type LeaderboardVisibilityMode = 'public_only_live' | 'full_live';

type TestCaseLike = {
  documentId: string;
  hidden?: boolean;
  locked?: boolean;
  weight?: number;
};

type ExecutionLike = {
  processed?: boolean;
  passed?: boolean;
  stdout?: string;
  executionTime?: number;
  testCase?: {
    documentId: string;
    output?: string;
  };
};

type ProblemLike = {
  documentId: string;
  title?: string;
  points?: number;
  leaderboardVisibilityMode?: LeaderboardVisibilityMode;
  testCases?: TestCaseLike[];
};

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

type EventQuestionLike = {
  documentId: string;
  question?: string;
  answer?: string;
  answeredAt?: string;
  createdAt?: string;
  user?: {
    documentId?: string;
    username?: string;
    email?: string;
  };
  answeredBy?: {
    documentId?: string;
    username?: string;
    email?: string;
  };
};

export const getSafeWeight = (value?: number) =>
  typeof value === 'number' && value > 0 ? value : 1;

export const round2 = (value: number) => Math.round(value * 100) / 100;

export const isExecutionPassed = (execution?: ExecutionLike) => {
  if (!execution?.processed) {
    return false;
  }

  if (typeof execution.passed === 'boolean') {
    return execution.passed;
  }

  const stdout = (execution.stdout || '').trim();
  const expected = (execution.testCase?.output || '').trim();
  return stdout.length > 0 && stdout === expected;
};

export const shouldUseTestCaseInLiveScore = (
  problem: ProblemLike,
  testCase: TestCaseLike,
  eventEnded: boolean,
) => {
  const mode: LeaderboardVisibilityMode = problem.leaderboardVisibilityMode || 'public_only_live';

  if (eventEnded) {
    return true;
  }

  if (mode === 'full_live') {
    return true;
  }

  return !testCase.hidden && !testCase.locked;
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
    problems: hasEventStarted(event)
      ? (event.problems ?? []).map((problem: any) => ({
          ...problemSummaryView(problem),
          ...(canReadStatements ? { description: problem.description } : {}),
        }))
      : [],
  };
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
          return { score: result.score, maxScore: result.problemMaxScore };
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

  async questions(ctx) {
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

    const visible = await ensureEventIsVisibleForUser(strapi, event, user);
    if (!visible) {
      return ctx.notFound('Event not found');
    }

    const records = (await strapi.documents('api::event-question.event-question').findMany({
      filters: {
        event: {
          documentId: event.documentId,
        },
        answer: {
          $notNull: true,
        },
      },
      populate: ['user', 'answeredBy'],
      sort: ['answeredAt:desc', 'createdAt:desc'],
      pagination: {
        page: 1,
        pageSize: 10000,
      },
    })) as EventQuestionLike[];

    ctx.body = {
      data: (records || []).map((record) => ({
        documentId: record.documentId,
        question: record.question || '',
        answer: record.answer || '',
        answeredAt: record.answeredAt || record.createdAt,
        askedBy: {
          documentId: record.user?.documentId,
          displayName: record.user?.username || 'participant',
        },
        answeredBy: {
          documentId: record.answeredBy?.documentId,
          displayName: record.answeredBy?.username || 'organizer',
        },
      })),
    };
  },

  async askQuestion(ctx) {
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

    const visible = await ensureEventIsVisibleForUser(strapi, event, user);
    if (!visible) {
      return ctx.notFound('Event not found');
    }

    const registrations = await getEventRegistrations(strapi, event.documentId);
    if (!isUserRegisteredForEvent(registrations, user)) {
      return ctx.forbidden('You must register for this event before posting questions');
    }

    const rawQuestion = ctx.request.body?.data?.question || ctx.request.body?.question || '';
    const question = String(rawQuestion).trim();

    if (!question) {
      return ctx.badRequest('Question is required');
    }

    if (question.length > 2000) {
      return ctx.badRequest('Question is too long');
    }

    const created = await strapi.documents('api::event-question.event-question').create({
      data: {
        question,
        event: event.documentId,
        user: user.documentId || user.id,
      },
    });

    ctx.body = {
      data: {
        documentId: created.documentId,
        question: created.question,
        createdAt: created.createdAt,
        status: 'pending_answer',
      },
    };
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
      .filter((problem: any) => !!problem?.documentId) as TrainingProblemLike[];

    const uniqueProblems = Array.from(
      new Map(trainingProblems.map((problem) => [problem.documentId, problem])).values(),
    );

    const eligibleProblemIds = uniqueProblems
      .filter((problem) =>
        (problem.testCases || []).some((testCase) => !testCase.hidden && !testCase.locked),
      )
      .map((problem) => problem.documentId);

    if (eligibleProblemIds.length === 0) {
      ctx.body = {
        totals: {
          problems: 0,
        },
        leaderboard: [],
      };
      return;
    }

    const submissions = (await strapi.documents('api::submission.submission').findMany({
      filters: {
        problem: {
          documentId: {
            $in: eligibleProblemIds,
          },
        },
      },
      populate: ['user', 'problem', 'executions', 'executions.testCase'],
      pagination: {
        page: 1,
        pageSize: 10000,
      },
      sort: 'createdAt:asc',
    })) as SubmissionLike[];

    const practiceSubmissions = (submissions || []).filter(
      (submission) => submission?.metadata?.mode === 'practice',
    );

    const problemById = new Map(uniqueProblems.map((problem) => [problem.documentId, problem]));
    const usersById = new Map<string, { documentId: string; username?: string }>();

    const byUserProblem = new Map<
      string,
      {
        solved: boolean;
        time: number;
        createdAtTs: number;
      }
    >();

    for (const submission of practiceSubmissions) {
      if (!submission.user?.documentId || !submission.problem?.documentId) {
        continue;
      }

      usersById.set(submission.user.documentId, submission.user);

      const problem = problemById.get(submission.problem.documentId);
      if (!problem) {
        continue;
      }

      const scopedCases = (problem.testCases || []).filter(
        (testCase) => !testCase.hidden && !testCase.locked,
      );
      if (scopedCases.length === 0) {
        continue;
      }

      const executionMap = new Map(
        (submission.executions || [])
          .filter((execution) => execution.testCase?.documentId)
          .map((execution) => [execution.testCase!.documentId, execution]),
      );

      let solved = true;
      let totalTime = 0;

      for (const testCase of scopedCases) {
        const execution = executionMap.get(testCase.documentId);
        if (!execution || !isExecutionPassed(execution)) {
          solved = false;
          break;
        }

        if (typeof execution.executionTime === 'number' && execution.executionTime >= 0) {
          totalTime += execution.executionTime;
        }
      }

      const createdAtTs = submission.createdAt
        ? new Date(submission.createdAt).getTime()
        : Number.MAX_SAFE_INTEGER;

      const key = `${submission.user.documentId}::${submission.problem.documentId}`;
      const existing = byUserProblem.get(key);

      if (!existing) {
        byUserProblem.set(key, {
          solved,
          time: totalTime,
          createdAtTs,
        });
        continue;
      }

      if (solved && !existing.solved) {
        byUserProblem.set(key, {
          solved: true,
          time: totalTime,
          createdAtTs,
        });
        continue;
      }

      if (solved && existing.solved) {
        const shouldReplace =
          totalTime < existing.time ||
          (totalTime === existing.time && createdAtTs < existing.createdAtTs);

        if (shouldReplace) {
          byUserProblem.set(key, {
            solved: true,
            time: totalTime,
            createdAtTs,
          });
        }
      }
    }

    const rows = new Map<
      string,
      {
        user: { documentId: string; username?: string; displayName: string };
        solvedCount: number;
        totalTime: number;
      }
    >();

    for (const [key, result] of byUserProblem.entries()) {
      if (!result.solved) {
        continue;
      }

      const [userId] = key.split('::');
      const userRecord = usersById.get(userId);
      const displayName = userRecord?.username || `user-${userId.slice(0, 8)}`;

      if (!rows.has(userId)) {
        rows.set(userId, {
          user: {
            documentId: userId,
            username: userRecord?.username,
            displayName,
          },
          solvedCount: 0,
          totalTime: 0,
        });
      }

      const row = rows.get(userId)!;
      row.solvedCount += 1;
      row.totalTime += result.time;
    }

    const leaderboard = Array.from(rows.values())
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
        problems: eligibleProblemIds.length,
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

    const submissions = (await strapi.documents('api::submission.submission').findMany({
      filters: {
        event: {
          documentId: event.documentId,
        },
      },
      populate: ['user', 'problem', 'executions', 'executions.testCase'],
      pagination: {
        page: 1,
        pageSize: 10000,
      },
      sort: 'createdAt:asc',
    })) as SubmissionLike[];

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
