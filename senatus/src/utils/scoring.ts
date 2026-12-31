export type LeaderboardVisibilityMode = 'public_only_live' | 'full_live';

export type TestCaseLike = {
  documentId: string;
  hidden?: boolean;
  locked?: boolean;
  weight?: number;
};

export type ExecutionLike = {
  processed?: boolean;
  passed?: boolean;
  stdout?: string;
  executionTime?: number;
  testCase?: {
    documentId: string;
    output?: string;
  };
};

export type ProblemLike = {
  documentId: string;
  title?: string;
  points?: number;
  leaderboardVisibilityMode?: LeaderboardVisibilityMode;
  testCases?: TestCaseLike[];
};

const DEFAULT_POINTS = 100;

/** 0 is a valid number of points; only a problem without a value gets the default. */
export const getProblemPoints = (problem: { points?: number | null }) =>
  typeof problem.points === 'number' && problem.points >= 0 ? problem.points : DEFAULT_POINTS;

const getSafeWeight = (value?: number) => (typeof value === 'number' && value > 0 ? value : 1);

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

type ScoredSubmission = { score: number; maxScore: number };

export const calculateSubmissionScore = (
  problem: ProblemLike,
  executions: ExecutionLike[],
  eventEnded: boolean,
) => {
  const scopedCases = (problem.testCases || []).filter((testCase) =>
    shouldUseTestCaseInLiveScore(problem, testCase, eventEnded),
  );

  const totalWeight = scopedCases.reduce(
    (sum, testCase) => sum + getSafeWeight(testCase.weight),
    0,
  );

  const executionMap = new Map(
    (executions || [])
      .filter((execution) => execution.testCase?.documentId)
      .map((execution) => [execution.testCase!.documentId, execution]),
  );

  let passedWeight = 0;
  let passedCount = 0;
  let totalExecutionTime = 0;
  let allProcessed = true;

  for (const testCase of scopedCases) {
    const execution = executionMap.get(testCase.documentId);
    if (!execution?.processed) {
      allProcessed = false;
      continue;
    }

    const testWeight = getSafeWeight(testCase.weight);

    if (isExecutionPassed(execution)) {
      passedWeight += testWeight;
      passedCount += 1;
    }

    if (typeof execution.executionTime === 'number' && execution.executionTime >= 0) {
      totalExecutionTime += execution.executionTime;
    }
  }

  const problemMaxScore = getProblemPoints(problem);
  const rawScore = totalWeight > 0 ? (passedWeight / totalWeight) * problemMaxScore : 0;
  return {
    score: round2(rawScore),
    problemMaxScore,
    solved: scopedCases.length > 0 && passedCount === scopedCases.length,
    totalExecutionTime,
    allProcessed,
  };
};

export const calculateProblemSubmissionStats = (submissions: ScoredSubmission[]) => {
  if (submissions.length === 0) {
    return {
      lastSubmission: null,
      bestSubmission: null,
    };
  }
  const lastSubmission = submissions[submissions.length - 1];
  let bestSubmission = submissions[0];
  for (const submission of submissions) {
    if (bestSubmission.score < submission.score) bestSubmission = submission;
  }
  return {
    lastSubmission: lastSubmission
      ? {
          score: lastSubmission.score,
          maxScore: lastSubmission.maxScore,
        }
      : null,
    bestSubmission: bestSubmission
      ? {
          score: bestSubmission.score,
          maxScore: bestSubmission.maxScore,
        }
      : null,
  };
};
