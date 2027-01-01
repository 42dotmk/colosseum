import type { StrapiInstance, RequestContext, UserIdentity } from '../../../utils/types';
/**
 * submission controller
 */

import { factories } from '@strapi/strapi';
import {
  canUserRegisterForEvent,
  normalizeComparableIdentifiers,
} from '../../../utils/event-registration';
import { getCurrentUser, isApiTokenRequest } from '../../../utils/current-user';
import { canSeeEvent, isRegistered } from '../../../utils/event-access';
import { findParticipantPage } from '../../../utils/participant-query';
import { submissionView } from '../../../utils/participant-view';
import {
  claimSubmission,
  findExecutionIds,
  findTestCases,
  judgeSubmission,
  QueueUnavailableError,
  releaseSubmission,
} from '../../../utils/judge';
import { findSupportedLanguages } from '../../../utils/supported-languages';
import { withLock } from '../../../utils/lock';
import { SCORED_TEST_CASE } from '../../../utils/scored-submissions';
import { calculateSubmissionScore } from '../../../utils/scoring';
import { getWaitReason, isSourceTooLong, MAX_SOURCE_KB } from '../../../utils/submission-limits';

type CompetitionBlockReason = {
  code: 'EVENT_NOT_STARTED' | 'EVENT_ENDED' | 'EVENT_REGISTRATION_REQUIRED' | 'EVENT_NOT_ELIGIBLE';
  message: string;
  details: Record<string, any>;
};

type CompetitionGuardOptions = {
  allowEndedPractice?: boolean;
};

const getCompetitionBlockReason = async (
  strapi: StrapiInstance,
  user: UserIdentity | null | undefined,
  event: any,
  options: CompetitionGuardOptions = {},
) => {
  if (!event?.documentId || !user) {
    return {
      code: 'EVENT_REGISTRATION_REQUIRED',
      message: 'Problem is not linked to a valid event',
      details: {
        eventDocumentId: event?.documentId || null,
      },
    } as CompetitionBlockReason;
  }

  if (event.start) {
    const eventStartMs = new Date(event.start).getTime();
    if (!Number.isNaN(eventStartMs) && eventStartMs > Date.now()) {
      return {
        code: 'EVENT_NOT_STARTED',
        message: 'Event has not started yet',
        details: {
          eventDocumentId: event.documentId,
          eventStart: event.start,
          now: new Date().toISOString(),
        },
      } as CompetitionBlockReason;
    }
  }

  if (event.end) {
    const eventEndMs = new Date(event.end).getTime();
    if (!Number.isNaN(eventEndMs) && eventEndMs < Date.now()) {
      if (options.allowEndedPractice) {
        return null;
      }

      return {
        code: 'EVENT_ENDED',
        message: 'Event has ended. Submissions are disabled.',
        details: {
          eventDocumentId: event.documentId,
          eventEnd: event.end,
          now: new Date().toISOString(),
        },
      } as CompetitionBlockReason;
    }
  }

  if (!(await isRegistered(strapi, event.documentId, user))) {
    return {
      code: 'EVENT_REGISTRATION_REQUIRED',
      message: 'You must register for this event before submitting',
      details: {
        eventDocumentId: event.documentId,
        userIdentifiers: normalizeComparableIdentifiers(user),
      },
    } as CompetitionBlockReason;
  }

  const eligible = canUserRegisterForEvent(
    {
      documentId: event.documentId,
      registrationMode: event.registrationMode,
      allowedRegistrationUsers: event.allowedRegistrationUsers,
    },
    user,
  );

  if (!eligible) {
    return {
      code: 'EVENT_NOT_ELIGIBLE',
      message: 'You are not eligible to compete in this event',
      details: {
        eventDocumentId: event.documentId,
        registrationMode: event.registrationMode || 'open',
        userIdentifiers: normalizeComparableIdentifiers(user),
      },
    } as CompetitionBlockReason;
  }

  return null;
};

const respondForbiddenWithReason = (ctx: RequestContext, reason: CompetitionBlockReason) => {
  ctx.status = 403;
  ctx.body = {
    error: {
      status: 403,
      name: 'ForbiddenError',
      message: reason.message,
      details: {
        code: reason.code,
        ...reason.details,
      },
    },
  };
};

const isOwnedByUser = (
  owner: UserIdentity | null | undefined,
  user: UserIdentity | null | undefined,
) => {
  if (!owner || !user) {
    return false;
  }

  if (owner.documentId && user.documentId) {
    return owner.documentId === user.documentId;
  }

  if (typeof owner.id === 'number' && typeof user.id === 'number') {
    return owner.id === user.id;
  }

  return false;
};

const isEventEnded = (event: any) => {
  if (!event?.end) return false;
  const endMs = new Date(event.end).getTime();
  return !Number.isNaN(endMs) && endMs <= Date.now();
};

const SUBMISSION_POPULATE = {
  language: true,
  event: true,
  problem: { populate: { testCases: SCORED_TEST_CASE, event: true } },
  executions: { populate: { testCase: SCORED_TEST_CASE } },
};

/**
 * Adds the input and output of the test cases that participants may read. Loaded once instead of for every execution,
 * and never for hidden ones: together they can be many megabytes.
 */
const withVisibleTestCases = async (strapi: StrapiInstance, submissions: any[]) => {
  const executions = submissions.flatMap((submission) => submission.executions ?? []);
  const visibleIds = new Set(
    executions
      .filter(({ testCase }) => testCase && !testCase.hidden && !testCase.locked)
      .map(({ testCase }) => testCase.documentId as string),
  );
  if (visibleIds.size === 0) return submissions;

  const testCases = await strapi.documents('api::test-case.test-case').findMany({
    status: 'published',
    filters: { documentId: { $in: [...visibleIds] } },
  });
  const byId = new Map(testCases.map((testCase) => [testCase.documentId, testCase]));
  for (const execution of executions) {
    execution.testCase = byId.get(execution.testCase?.documentId) ?? execution.testCase;
  }
  return submissions;
};

const toResponse = (submission: any) => {
  if (!submission.problem) {
    return submissionView(submission, { score: 0, maxScore: 0 });
  }

  // Scored on the raw test cases: hidden and locked ones may count, but only the result is returned
  const { score, problemMaxScore } = calculateSubmissionScore(
    submission.problem,
    submission.executions || [],
    isEventEnded(submission.problem.event),
  );
  return submissionView(submission, { score, maxScore: problemMaxScore });
};

// Resolves ctx.request.body.data.language to an explicit documentId relation in-place.
// Accepts codeName ("gcc"), documentId string, or numeric id.
const resolveLanguageInBody = async (ctx: RequestContext, strapi: StrapiInstance) => {
  const payload = ctx.request.body?.data;
  if (!payload?.language) return;

  const isNumericId = !isNaN(Number(payload.language));
  const lang = await strapi.documents('api::language.language').findFirst({
    filters: isNumericId ? { id: Number(payload.language) } : { codeName: payload.language },
  });
  // Bare digit-leading document IDs are mistaken for row IDs by Strapi's
  // shorthand relation parser. Explicit documentId relations avoid that ambiguity.
  payload.language = { documentId: lang?.documentId ?? payload.language };
};

/**
 * The language a new submission asks for, among those its problem allows.
 * Accepts codeName ("cpp"), documentId, or numeric id. Several languages may share a codeName.
 */
const findSubmissionLanguage = async (strapi: StrapiInstance, requested: unknown, problem: any) => {
  const value = String(requested);
  const matches = await strapi.documents('api::language.language').findMany({
    status: 'published',
    filters: /^\d+$/.test(value)
      ? { id: Number(value) }
      : { $or: [{ codeName: value }, { documentId: value }] },
  });
  const supported = findSupportedLanguages(problem).map(({ documentId }) => documentId);
  return matches.find(
    (language) =>
      (supported.length === 0 || supported.includes(language.documentId)) &&
      // A query cannot talk to an interactor
      !(problem.isInteractive && language.codeName === 'sql'),
  );
};

export default factories.createCoreController('api::submission.submission', ({ strapi }) => ({
  async find(ctx) {
    // Admin-issued API tokens are trusted server-to-server credentials: Strapi already enforced their permissions
    if (isApiTokenRequest(ctx)) {
      return super.find(ctx);
    }

    const user = await getCurrentUser(strapi, ctx);
    if (!user) {
      return ctx.unauthorized('Authentication required');
    }

    const { rows, meta } = await findParticipantPage(strapi, ctx, 'api::submission.submission', {
      filterable: ['documentId', 'problem.documentId', 'event.documentId'],
      sortable: ['createdAt'],
      defaultSort: 'createdAt:desc',
      scope: { user: { documentId: user.documentId } },
      populate: SUBMISSION_POPULATE,
    });
    return { data: (await withVisibleTestCases(strapi, rows)).map(toResponse), meta };
  },

  async findOne(ctx) {
    if (isApiTokenRequest(ctx)) {
      return super.findOne(ctx);
    }

    const user = await getCurrentUser(strapi, ctx);
    if (!user) {
      return ctx.unauthorized('Authentication required');
    }

    const submission = await strapi.documents('api::submission.submission').findFirst({
      filters: { documentId: ctx.params.id, user: { documentId: user.documentId } },
      populate: SUBMISSION_POPULATE,
      status: 'published',
    } as any);
    if (!submission) {
      return ctx.notFound('Submission not found');
    }
    await withVisibleTestCases(strapi, [submission]);
    return { data: toResponse(submission), meta: {} };
  },

  async update(ctx) {
    await resolveLanguageInBody(ctx, strapi);
    const payload = ctx.request.body?.data || {};

    // metadata is a JSON column — wrap plain strings so Postgres accepts them.
    if (typeof payload.metadata === 'string') {
      payload.metadata = JSON.stringify(payload.metadata);
    }

    // ctx.params.id may be numeric (legacy) or a documentId
    const id = ctx.params.id;
    let documentId: string;
    if (!isNaN(Number(id))) {
      const row = await strapi.db.query('api::submission.submission').findOne({
        where: { id: Number(id) },
        select: ['documentId'],
      });
      if (!row) {
        return ctx.notFound('Submission not found');
      }
      documentId = row.documentId;
    } else {
      documentId = id;
    }

    const updated = await strapi.documents('api::submission.submission').update({
      documentId,
      data: payload,
    });

    ctx.body = { data: updated, meta: {} };
  },

  async create(ctx) {
    const user = await getCurrentUser(strapi, ctx);
    if (!user) {
      return ctx.unauthorized('Authentication required');
    }

    const problemId = ctx.request.body?.data?.problem as string | undefined;
    if (!problemId) {
      return ctx.badRequest('Problem is required');
    }

    const problem = await strapi.documents('api::problem.problem').findOne({
      documentId: problemId,
      status: 'published',
      populate: { supportedLanguages: true, event: { populate: { supportedLanguages: true } } },
    });

    // The same answer for both, or it would tell that a hidden problem exists
    if (!problem || (problem.event && !(await canSeeEvent(strapi, problem.event as any, user)))) {
      return ctx.notFound('Problem not found');
    }
    if (!problem.event) {
      return ctx.badRequest('Problem is not linked to an event');
    }

    const payload = ctx.request.body?.data || {};
    const isPracticeSubmission =
      payload?.mode === 'practice' || payload?.metadata?.mode === 'practice';

    if (isPracticeSubmission) {
      const eventEndMs = problem.event?.end ? new Date(problem.event.end).getTime() : Number.NaN;
      if (Number.isNaN(eventEndMs) || eventEndMs > Date.now()) {
        return ctx.forbidden('Practice mode is available only for ended events');
      }
    } else {
      const blockReason = await getCompetitionBlockReason(strapi, user, problem.event);
      if (blockReason) {
        respondForbiddenWithReason(ctx, blockReason);
        return;
      }
    }

    if (!payload.language) {
      return ctx.badRequest('Language is required');
    }
    const language = await findSubmissionLanguage(strapi, payload.language, problem);
    if (!language) {
      return ctx.badRequest('This language is not available for this problem');
    }

    if (typeof payload.code !== 'string') {
      return ctx.badRequest('Source code is required');
    }
    if (isSourceTooLong(payload.code)) {
      return ctx.badRequest(`Source code is longer than ${MAX_SOURCE_KB} KB`);
    }

    const waitReason = await getWaitReason(strapi, user, problemId);
    if (waitReason) {
      return ctx.tooManyRequests(waitReason);
    }

    // What the participant typed, without the code the editor adds around it
    const userCode = payload.metadata?.userCode;

    const createdSubmission = await strapi.documents('api::submission.submission').create({
      data: {
        code: payload.code,
        // Explicit relation: Strapi mistakes bare document IDs that start with a digit for row IDs
        language: { documentId: language.documentId },
        problem: problemId,
        user: user.documentId || user.id,
        event: isPracticeSubmission ? null : problem.event.documentId,
        metadata: {
          ...(typeof userCode === 'string' && !isSourceTooLong(userCode) ? { userCode } : {}),
          mode: isPracticeSubmission ? 'practice' : 'competition',
          sourceEvent: problem.event.documentId,
        },
        publishedAt: new Date(),
      },
      status: 'published',
    });

    ctx.body = {
      data: createdSubmission,
      meta: {},
    };
  },

  async submit(ctx) {
    const user = await getCurrentUser(strapi, ctx);
    if (!user) {
      return ctx.unauthorized('Authentication required');
    }

    const id = ctx.request.query.id as string;
    if (!id) {
      return ctx.badRequest('No submission id provided');
    }

    // Accept either a documentId (string) or numeric id.
    let submission: any = null;
    if (!isNaN(Number(id))) {
      const row = await strapi.db.query('api::submission.submission').findOne({
        where: { id: Number(id) },
        select: ['documentId'],
      });
      if (row) {
        submission = await strapi.documents('api::submission.submission').findOne({
          documentId: row.documentId,
          populate: ['user', 'problem', 'problem.event', 'language'],
        });
      }
    } else {
      submission = await strapi.documents('api::submission.submission').findOne({
        documentId: id,
        populate: ['user', 'problem', 'problem.event', 'language'],
      });
    }

    if (!submission) {
      return ctx.notFound('Submission not found');
    }

    if (!isOwnedByUser(submission.user, user)) {
      return ctx.notFound('Submission not found');
    }

    const problem = await strapi.documents('api::problem.problem').findOne({
      documentId: submission?.problem?.documentId,
      status: 'published',
      populate: ['event'],
    });

    if (!problem) {
      return ctx.badRequest('Problem not found for this submission');
    }
    if (problem.event && !(await canSeeEvent(strapi, problem.event as any, user))) {
      return ctx.notFound('Problem not found');
    }

    if (!submission.language) {
      return ctx.badRequest('Submission has no language');
    }

    if (submission.code === null) {
      return ctx.badRequest('Submission has no source code');
    }

    const testCases = await findTestCases(strapi, problem.documentId);

    if (testCases.length === 0) {
      return ctx.badRequest('This problem has no test cases');
    }

    const submissionMode = (submission?.metadata as any)?.mode;
    const isPracticeSubmission = submissionMode === 'practice';
    if (!isPracticeSubmission) {
      const blockReason = await getCompetitionBlockReason(strapi, user, problem?.event);
      if (blockReason) {
        respondForbiddenWithReason(ctx, blockReason);
        return;
      }
    }

    const { claimed, waitReason } = await withLock(strapi, `submissions:${user.id}`, async () => {
      if (!(await claimSubmission(strapi, submission))) {
        return { claimed: false, waitReason: null };
      }
      const reason = await getWaitReason(strapi, user, problem.documentId, submission.id);
      if (reason) {
        await releaseSubmission(strapi, submission);
      }
      return { claimed: !reason, waitReason: reason };
    });
    if (waitReason) {
      return ctx.tooManyRequests(waitReason);
    }
    if (!claimed) {
      ctx.body = {
        state: 'Queued',
        executions: await findExecutionIds(strapi, submission.documentId),
      };
      return;
    }

    try {
      ctx.body = {
        state: 'Queued',
        executions: await judgeSubmission(strapi, submission, problem, testCases),
      };
    } catch (error) {
      await releaseSubmission(strapi, submission);
      if (error instanceof QueueUnavailableError) {
        return ctx.internalServerError(error.message);
      }
      throw error;
    }
  },
}));
