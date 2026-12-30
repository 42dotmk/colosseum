import type { StrapiInstance } from './types';

export type ExecutionResult = {
  stdout?: string;
  stderr?: string;
  time?: number | null;
  /** Set by the executioner when the program ended cleanly within its limits. */
  ok?: boolean;
  metadata?: { executionId?: string };
};

const normalizeOutput = (value: unknown) =>
  String(value ?? '')
    .replace(/\r\n/g, '\n')
    .trim();

/** Right output is not enough: a program that crashed or ran into a limit fails, whatever it printed before. */
export const isResultPassed = (result: ExecutionResult, expectedOutput: unknown) =>
  result.ok === true && normalizeOutput(result.stdout) === normalizeOutput(expectedOutput);

const saveResult = async (strapi: StrapiInstance, result: ExecutionResult) => {
  const executionId = result.metadata?.executionId;
  if (!executionId) {
    throw new Error('Result has no execution id');
  }

  const executions = strapi.documents('api::execution.execution');
  // The published test case: changes that are only saved as a draft must not affect the verdict
  const existing = await executions.findOne({
    documentId: executionId,
    status: 'published',
    populate: ['testCase'],
  });
  if (!existing) {
    throw new Error(`Execution ${executionId} was not found`);
  }
  // A job can run twice, for example when RabbitMQ restarts. The participant may have seen the first verdict
  if (existing.processed) return;
  if (!existing.testCase) {
    throw new Error(`Execution ${executionId} has no test case`);
  }

  await executions.update({
    documentId: executionId,
    data: {
      stdout: result.stdout,
      stderr: result.stderr,
      executionTime: result.time,
      processed: true,
      passed: isResultPassed(result, existing.testCase.output),
      processedAt: new Date(),
      publishedAt: new Date(),
    },
    status: 'published',
  });
};

// Executions being saved, so that two results for the same one cannot pass the check on processed together
const saving = new Set<string>();

/** Saves the results of one job. A result that cannot be saved does not hold back the others. */
export const saveResults = async (strapi: StrapiInstance, results: ExecutionResult[]) => {
  for (const result of results) {
    const executionId = result.metadata?.executionId ?? '';
    if (saving.has(executionId)) continue;
    saving.add(executionId);
    try {
      await saveResult(strapi, result);
    } catch (error) {
      console.error('Could not save an execution result', error);
    } finally {
      saving.delete(executionId);
    }
  }
};
