import { connect } from '@colosseum/queue';
import { executionLimits } from './limits';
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

/**
 * Sends a submission with its language to the executioner. New executions replace the earlier ones, so results that
 * still arrive for those are ignored. Returns the ids of the new executions.
 */
export const judgeSubmission = async (
  strapi: StrapiInstance,
  submission: any,
  problem: any,
  testCases: Awaited<ReturnType<typeof findTestCases>>,
) => {
  const executions = strapi.documents('api::execution.execution');
  for (const documentId of await findExecutionIds(strapi, submission.documentId)) {
    await executions.delete({ documentId });
  }

  const executionIds: string[] = [];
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

  const job = {
    sources: [{ filename: submission.language.entrypoint, content: submission.code }],
    input: testCases.map((testCase, index) => ({
      filename: executionIds[index],
      content: testCase.input,
      metadata: { testCaseId: testCase.documentId, executionId: executionIds[index] },
    })),
    options: {
      language: submission.language.codeName,
      entrypointFile: submission.language.entrypoint,
      ...executionLimits(problem, submission.language),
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

  try {
    const queueClient = await getQueueClient(strapi);
    await queueClient.publish('execution', JSON.stringify(job));
  } catch (error: any) {
    for (const documentId of executionIds) {
      await executions.update({
        documentId,
        data: {
          processed: true,
          passed: false,
          stderr: `Queue publish failed: ${error?.message || 'unknown error'}`,
        },
      });
    }
    throw new QueueUnavailableError('Execution queue is temporarily unavailable. Please retry.');
  }
  return executionIds;
};
