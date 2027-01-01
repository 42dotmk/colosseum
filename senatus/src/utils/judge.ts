import { connect } from '@colosseum/queue';
import { executionLimits } from './limits';
import { LOST_AFTER_MS } from './submission-limits';
import type { StrapiInstance } from './types';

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

export class QueueUnavailableError extends Error {}

export const findExecutionIds = async (strapi: StrapiInstance, submissionId: string) => {
  const executions = await strapi.documents('api::execution.execution').findMany({
    filters: { submission: { documentId: submissionId } },
    fields: ['documentId'],
  });
  return executions.map((execution) => execution.documentId);
};

export const findTestCases = (strapi: StrapiInstance, problemId: string) =>
  strapi.documents('api::test-case.test-case').findMany({
    status: 'published',
    filters: { problem: { documentId: problemId } },
  });

type TestCases = Awaited<ReturnType<typeof findTestCases>>;

/**
 * Marks the submission as sent to the judge. One database statement, so of several requests only one gets true.
 * Released again when the job did not reach the queue: then the participant may retry.
 */
export const claimSubmission = async (
  strapi: StrapiInstance,
  submission: { id: number | string; documentId: string; triggeredAt?: unknown },
) => {
  const claimedAt = submission.triggeredAt ? new Date(submission.triggeredAt as string) : null;
  // Senatus stopped after an earlier claim, before anything was sent
  const isAbandoned =
    !!claimedAt &&
    claimedAt.getTime() < Date.now() - LOST_AFTER_MS &&
    (await findExecutionIds(strapi, submission.documentId)).length === 0;

  const { count } = await strapi.db.query('api::submission.submission').updateMany({
    where: { id: submission.id, triggeredAt: isAbandoned ? claimedAt : null },
    data: { triggeredAt: new Date() },
  });
  return count > 0;
};

export const releaseSubmission = async (
  strapi: StrapiInstance,
  submission: { id: number | string },
) => {
  await strapi.db.query('api::submission.submission').updateMany({
    where: { id: submission.id },
    data: { triggeredAt: null },
  });
};

const createExecutions = async (
  strapi: StrapiInstance,
  submission: any,
  testCases: TestCases,
  executionIds: string[],
) => {
  const executions = strapi.documents('api::execution.execution');
  for (const testCase of testCases) {
    const execution = await executions.create({
      data: {
        stdout: '',
        stderr: '',
        executionTime: -1,
        // By documentId, so both are linked in their draft and published version. The status of a query picks one
        testCase: { documentId: testCase.documentId },
        submission: { documentId: submission.documentId },
        processed: false,
      },
    });
    executionIds.push(execution.documentId);
  }
};

const deleteExecutions = async (strapi: StrapiInstance, executionIds: string[]) => {
  for (const documentId of executionIds) {
    await strapi.documents('api::execution.execution').delete({ documentId });
  }
};

// RabbitMQ refuses messages above 16 MiB. An executioner that passes a job on adds a little
const MAX_JOB_BYTES = 15.5 * 1024 * 1024;

/** Splits the inputs of a submission over as many jobs as their size needs. */
const splitInputs = <T>(inputs: T[], maxBytes: number) => {
  const parts: T[][] = [[]];
  let size = 0;
  for (const input of inputs) {
    const inputSize = Buffer.byteLength(JSON.stringify(input)) + 1;
    if (size > 0 && size + inputSize > maxBytes) {
      parts.push([]);
      size = 0;
    }
    parts[parts.length - 1].push(input);
    size += inputSize;
  }
  return parts;
};

const publishJobs = async (
  strapi: StrapiInstance,
  submission: any,
  language: any,
  problem: any,
  testCases: TestCases,
  executionIds: string[],
) => {
  const job = {
    sources: [{ filename: language.entrypoint, content: submission.code }],
    options: {
      language: language.codeName,
      entrypointFile: language.entrypoint,
      ...executionLimits(problem, language),
      ...(problem.isInteractive
        ? {
            interactive: '1',
            interactorSource: problem.interactorSource || '',
            checkerSource: problem.checkerSource || '',
          }
        : {}),
    },
    metadata: { submissionId: submission.documentId },
  };
  const inputs = testCases.map((testCase, index) => ({
    filename: executionIds[index],
    content: testCase.input,
    // What the verdict depends on comes back with the result: the problem can change while the job waits
    metadata: {
      testCaseId: testCase.documentId,
      executionId: executionIds[index],
      isInteractive: !!problem.isInteractive,
    },
  }));

  const maxInputBytes = MAX_JOB_BYTES - Buffer.byteLength(JSON.stringify(job));

  try {
    const queueClient = await getQueueClient(strapi);
    for (const input of splitInputs(inputs, maxInputBytes)) {
      await queueClient.publish('execution', JSON.stringify({ ...job, input }));
    }
  } catch (error) {
    strapi.log.error(`Could not queue submission ${submission.documentId}: ${error}`);
    throw new QueueUnavailableError('Execution queue is temporarily unavailable. Please retry.');
  }
};

const replaceExecutions = async (
  strapi: StrapiInstance,
  submission: any,
  problem: any,
  testCases: TestCases,
) => {
  // The published language: changes that are only saved as a draft must not affect the verdict
  const language =
    (await strapi.documents('api::language.language').findOne({
      documentId: submission.language.documentId,
      status: 'published',
    })) ?? submission.language;
  const earlierIds = await findExecutionIds(strapi, submission.documentId);
  const executionIds: string[] = [];

  try {
    await createExecutions(strapi, submission, testCases, executionIds);
    await publishJobs(strapi, submission, language, problem, testCases, executionIds);
  } catch (error) {
    // The earlier verdict stays. Results of a part that was already sent are ignored
    await deleteExecutions(strapi, executionIds);
    throw error;
  }
  await deleteExecutions(strapi, earlierIds);
  return executionIds;
};

// A participant can submit while an organizer judges the same submission again
const judging = new Map<string, Promise<unknown>>();

/**
 * Sends a submission with its language to the executioner, one at a time for each submission. New executions replace
 * the earlier ones, so results that still arrive for those are ignored. Returns the ids of the new executions.
 */
export const judgeSubmission = async (
  strapi: StrapiInstance,
  submission: any,
  problem: any,
  testCases: TestCases,
) => {
  const { documentId } = submission;
  const replace = () => replaceExecutions(strapi, submission, problem, testCases);
  const current = (judging.get(documentId) ?? Promise.resolve()).then(replace, replace);
  judging.set(documentId, current);
  try {
    return await current;
  } finally {
    if (judging.get(documentId) === current) judging.delete(documentId);
  }
};
