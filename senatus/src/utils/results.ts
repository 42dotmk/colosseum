import type { StrapiInstance } from './types';

export type ExecutionResult = {
  stdout?: string;
  stderr?: string;
  time?: number | null;
  /** Set by the executioner when the program ended cleanly within its limits. */
  ok?: boolean;
  metadata?: { executionId?: string };
};

// Enough to see what went wrong. Without a limit, one submission can store 4 MB for every test case
const MAX_STORED_OUTPUT = 256 * 1024;

const shorten = (output = '') =>
  output.length > MAX_STORED_OUTPUT
    ? `${output.slice(0, MAX_STORED_OUTPUT)}\n... (the rest is not shown)`
    : output;

/** Nobody can see spaces at the end of a line, so they do not matter. */
const normalizeOutput = (value: unknown) =>
  String(value ?? '')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trim();

type JudgedTestCase = { output?: unknown; problem?: { isInteractive?: boolean | null } | null };

/**
 * Right output is not enough: a program that crashed or ran into a limit fails, whatever it printed before.
 * In an interactive problem the interactor decides, and the runtime only reports ok when it accepted.
 */
export const isResultPassed = (result: ExecutionResult, testCase: JudgedTestCase) =>
  result.ok === true &&
  (!!testCase.problem?.isInteractive ||
    normalizeOutput(result.stdout) === normalizeOutput(testCase.output));

/** The results in a message. None for a message that is not from an executioner: there is nothing to save. */
export const parseResults = (message: string): ExecutionResult[] => {
  try {
    const { result } = JSON.parse(message);
    if (Array.isArray(result)) return result;
  } catch {
    // reported below
  }
  console.error('Ignoring a message without results');
  return [];
};

/** PostgreSQL refused the data itself (class 22) or its size (class 54), so saving the same again cannot work. */
const isRefused = (error: unknown) =>
  /^(22|54)/.test(String((error as { code?: unknown } | null)?.code));

const saveResult = async (strapi: StrapiInstance, executionId: string, result: ExecutionResult) => {
  const executions = strapi.documents('api::execution.execution');
  // The published test case: changes that are only saved as a draft must not affect the verdict
  const existing = await executions.findOne({
    documentId: executionId,
    status: 'published',
    populate: {
      testCase: {
        fields: ['output'],
        populate: { problem: { fields: ['isInteractive'] } },
      },
    },
  });
  // Deleted meanwhile, or replaced because the submission was judged again
  if (!existing) return;
  // A job can run twice, for example when RabbitMQ restarts. The participant may have seen the first verdict
  if (existing.processed) return;

  const save = (output: Pick<ExecutionResult, 'stdout' | 'stderr'>) =>
    executions.update({
      documentId: executionId,
      data: {
        ...output,
        executionTime: result.time,
        processed: true,
        // The test case is gone when an organizer deleted it
        passed: !!existing.testCase && isResultPassed(result, existing.testCase),
        processedAt: new Date(),
      },
    });

  try {
    await save({ stdout: shorten(result.stdout), stderr: shorten(result.stderr) });
  } catch (error) {
    // The message is delivered again when the database works
    if (!isRefused(error)) throw error;
    console.error(`Could not save the output of execution ${executionId}`, error);
    await save({ stdout: '', stderr: 'The output could not be saved' });
  }
};

// Executions being saved, so that two results for the same one cannot pass the check on processed together
const saving = new Set<string>();

/**
 * Saves the results of one job. Throws when the database does not work: the message is then delivered again, and what is
 * already saved is skipped.
 */
export const saveResults = async (strapi: StrapiInstance, results: ExecutionResult[]) => {
  for (const result of results) {
    const executionId = result?.metadata?.executionId;
    if (!executionId || saving.has(executionId)) continue;
    saving.add(executionId);
    try {
      await saveResult(strapi, executionId, result);
    } finally {
      saving.delete(executionId);
    }
  }
};
