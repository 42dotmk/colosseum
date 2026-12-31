import type { StrapiInstance, RequestContext, UserIdentity } from '../../../utils/types';
/**
 * submission controller
 */

import { connect } from '@colosseum/queue';
import { factories } from '@strapi/strapi';
import {
  canUserRegisterForEvent,
  normalizeComparableIdentifiers,
} from '../../../utils/event-registration';
import { getCurrentUser, isApiTokenRequest } from '../../../utils/current-user';
import { findParticipantPage } from '../../../utils/participant-query';
import { executionViews, submissionView } from '../../../utils/participant-view';
import { executionLimits } from '../../../utils/limits';
import { withLock } from '../../../utils/lock';
import { calculateSubmissionScore } from '../../../utils/scoring';
import { getWaitReason, isSourceTooLong, MAX_SOURCE_KB } from '../../../utils/submission-limits';

let queueClientPromise: Promise<Awaited<ReturnType<typeof connect>>> | null = null;

const getQueueClient = async (strapi: StrapiInstance) => {
  if (!queueClientPromise) {
    // The participant is waiting: report a queue that is down after about 10 seconds. The client keeps reconnecting.
    queueClientPromise = connect(strapi.config.get('server.app.rabbitUrl'), {
      acquireTimeout: 5000,
      publishAttempts: 2,
    });
  }

  try {
    return await queueClientPromise;
  } catch (error) {
    queueClientPromise = null;
    throw error;
  }
};

const publishExecutionJob = async (strapi: StrapiInstance, msg: string) => {
  const queueClient = await getQueueClient(strapi);
  await queueClient.publish('execution', msg);
};

const getEventRegistrations = async (strapi: StrapiInstance, eventDocumentId: string) =>
  await strapi.documents('api::event-registration.event-registration').findMany({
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
  });

type CompetitionBlockReason = {
  code: 'EVENT_NOT_STARTED' | 'EVENT_ENDED' | 'EVENT_REGISTRATION_REQUIRED' | 'EVENT_NOT_ELIGIBLE';
  message: string;
  details: Record<string, any>;
};

type CompetitionGuardOptions = {
  allowEndedPractice?: boolean;
};

const isUserRegisteredForEvent = (registrations: any[], user: UserIdentity | null | undefined) =>
  registrations.some((registration) => isOwnedByUser(registration?.user, user));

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

  const registrations = await getEventRegistrations(strapi, event.documentId);
  if (!isUserRegisteredForEvent(registrations, user)) {
    return {
      code: 'EVENT_REGISTRATION_REQUIRED',
      message: 'You must register for this event before submitting',
      details: {
        eventDocumentId: event.documentId,
        userIdentifiers: normalizeComparableIdentifiers(user),
        registrationCount: registrations.length,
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

const isInteractiveProblem = (problem: any) => !!(problem as any)?.isInteractive;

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
  problem: { populate: { testCases: true, event: true } },
  executions: { populate: { testCase: true } },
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
 * Marks the submission as sent to the judge. One database statement, so of several requests only one gets true.
 * Released again when the job did not reach the queue: then the participant may retry.
 */
const claimSubmission = async (strapi: StrapiInstance, submission: { id: number }) => {
  const { count } = await strapi.db.query('api::submission.submission').updateMany({
    where: { id: submission.id, triggeredAt: null },
    data: { triggeredAt: new Date() },
  });
  return count > 0;
};

const releaseSubmission = async (strapi: StrapiInstance, submission: { id: number }) => {
  await strapi.db.query('api::submission.submission').updateMany({
    where: { id: submission.id },
    data: { triggeredAt: null },
  });
};

const findExecutionIds = async (strapi: StrapiInstance, submissionId: string) => {
  const executions = await strapi.documents('api::execution.execution').findMany({
    filters: { submission: { documentId: submissionId } },
    fields: ['documentId'],
  });
  return executions.map((execution) => execution.documentId);
};

/**
 * The language a new submission asks for, among those its event allows (all of them if the event lists none).
 * Accepts codeName ("cpp"), documentId, or numeric id. Several languages may share a codeName.
 */
const findSubmissionLanguage = async (strapi: StrapiInstance, requested: unknown, event: any) => {
  const value = String(requested);
  const matches = await strapi.documents('api::language.language').findMany({
    status: 'published',
    filters: /^\d+$/.test(value)
      ? { id: Number(value) }
      : { $or: [{ codeName: value }, { documentId: value }] },
  });
  const supported = ((event.supportedLanguages ?? []) as { documentId: string }[]).map(
    (language) => language.documentId,
  );
  return matches.find(
    (language) => supported.length === 0 || supported.includes(language.documentId),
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
    return { data: rows.map(toResponse), meta };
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
    return submission
      ? { data: toResponse(submission), meta: {} }
      : ctx.notFound('Submission not found');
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
      populate: { event: { populate: { supportedLanguages: true } } },
    });

    if (!problem?.event?.documentId) {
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
    const language = await findSubmissionLanguage(strapi, payload.language, problem.event);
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

    if (!submission.language) {
      return ctx.badRequest('Submission has no language');
    }

    if (submission.code === null) {
      return ctx.badRequest('Submission has no source code');
    }

    const testCases = await strapi.documents('api::test-case.test-case').findMany({
      status: 'published',
      filters: {
        problem: { documentId: problem.documentId },
      },
    });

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

    const executionsToQueue: { testCase: any; execution: any }[] = [];
    try {
      // Left over from an attempt that did not reach the queue
      for (const documentId of await findExecutionIds(strapi, submission.documentId)) {
        await strapi.documents('api::execution.execution').delete({ documentId });
      }

      for (const testCase of testCases) {
        const execution = await strapi.documents('api::execution.execution').create({
          data: {
            stdout: '',
            stderr: '',
            executionTime: -1,
            testCase: testCase.id,
            submission: submission.id,
            processed: false,
            publishedAt: new Date(),
            code: submission.code,
          },
          status: 'published',
        });
        executionsToQueue.push({
          testCase,
          execution,
        });
      }

      const qPayload = {
        sources: [
          {
            filename: submission.language.entrypoint,
            content: submission.code,
          },
        ],
        input: executionsToQueue.map((pair) => ({
          filename: pair.execution.documentId.toString(),
          content: pair.testCase.input,
          metadata: {
            testCaseId: pair.testCase.documentId,
            executionId: pair.execution.documentId,
          },
        })),
        options: {
          language: submission.language.codeName,
          entrypointFile: submission.language.entrypoint,
          ...executionLimits(problem, submission.language),
          ...(isInteractiveProblem(problem)
            ? {
                interactive: '1',
                interactorSource: (problem as any).interactorSource || '',
                checkerSource: (problem as any).checkerSource || '',
              }
            : {}),
        },
        metadata: {
          submissionId: submission.documentId,
        },
      };

      const msg = JSON.stringify(qPayload);

      try {
        await publishExecutionJob(strapi, msg);
      } catch (publishError: any) {
        for (const pair of executionsToQueue) {
          await strapi.documents('api::execution.execution').update({
            documentId: pair.execution.documentId,
            data: {
              processed: true,
              passed: false,
              stderr: `Queue publish failed: ${publishError?.message || 'unknown error'}`,
            },
            // participants read the published version
            status: 'published',
          });
        }
        await releaseSubmission(strapi, submission);

        return ctx.internalServerError('Execution queue is temporarily unavailable. Please retry.');
      }

      ctx.body = {
        state: 'Queued',
        executions: executionsToQueue.map((pair) => pair.execution.documentId),
      };
    } catch (error) {
      await releaseSubmission(strapi, submission);
      throw error;
    }
  },

  async getExecutions(ctx) {
    const user = await getCurrentUser(strapi, ctx);
    if (!user) {
      return ctx.unauthorized('Authentication required');
    }

    const ids = ctx.request.query.ids as string;
    if (!ids) {
      return ctx.badRequest('No execution ids provided');
    }

    const executionIds = ids.split(',').map((id) => id.trim());

    const executions = await strapi.documents('api::execution.execution').findMany({
      filters: {
        documentId: { $in: executionIds },
      },
      populate: ['testCase', 'submission', 'submission.user'],
    });

    const ownedExecutions = (executions || []).filter((execution: any) =>
      isOwnedByUser(execution?.submission?.user, user),
    );

    const sanitizedExecutions = executionViews(ownedExecutions) as any[];

    const allProcessed = sanitizedExecutions.every((exec) => exec.processed);
    const results = sanitizedExecutions
      .filter((exec: any) => !!exec?.testCase?.documentId)
      .map((exec) => ({
        id: exec.documentId,
        processed: exec.processed,
        passed: exec.passed,
        executionTime: exec.executionTime,
        stdout: exec.stdout,
        stderr: exec.stderr,
        testCase: {
          id: exec.testCase.documentId,
          input: exec.testCase.input,
          output: exec.testCase.output,
          hidden: !!exec.testCase.hidden,
          locked: !!exec.testCase.locked,
        },
      }));

    ctx.body = {
      complete: allProcessed,
      executions: results,
    };
  },
}));
