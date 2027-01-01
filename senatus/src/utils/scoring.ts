export type LeaderboardVisibilityMode = 'public_only_live' | 'full_live';

export type TestCaseLike = {
  documentId: string;
  hidden?: boolean;
  locked?: boolean;
  weight?: number;
  /** Test cases with the same group give their points together, or none when one of them fails. */
  group?: string | null;
};

export type ExecutionLike = {
  processed?: boolean;
  passed?: boolean;
  executionTime?: number;
  testCase?: {
    documentId: string;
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

type ScoredSubmission = { score: number; maxScore: number; solved: boolean };

export const calculateSubmissionScore = (
  problem: ProblemLike,
  executions: ExecutionLike[],
  eventEnded: boolean,
) => {
  const scopedCases = (problem.testCases || []).filter((testCase) =>
    shouldUseTestCaseInLiveScore(problem, testCase, eventEnded),
  );

  const executionMap = new Map(
    (executions || [])
      .filter((execution) => execution.testCase?.documentId)
      .map((execution) => [execution.testCase!.documentId, execution]),
  );

  // A test case without a group is one of its own
  const groups = new Map<string, { weight: number; passed: boolean }>();
  let totalExecutionTime = 0;
  let allProcessed = true;

  for (const testCase of scopedCases) {
    const execution = executionMap.get(testCase.documentId);
    const name = testCase.group?.trim();
    const key = name ? `group:${name}` : testCase.documentId;
    const group = groups.get(key) ?? { weight: 0, passed: true };
    groups.set(key, {
      weight: group.weight + getSafeWeight(testCase.weight),
      passed: group.passed && !!execution?.processed && !!execution.passed,
    });

    if (!execution?.processed) {
      allProcessed = false;
      continue;
    }

    if (typeof execution.executionTime === 'number' && execution.executionTime >= 0) {
      totalExecutionTime += execution.executionTime;
    }
  }

  const sumWeights = (scored: { weight: number }[]) =>
    scored.reduce((sum, { weight }) => sum + weight, 0);
  const allGroups = [...groups.values()];
  const passedGroups = allGroups.filter(({ passed }) => passed);
  const totalWeight = sumWeights(allGroups);
  const problemMaxScore = getProblemPoints(problem);
  const rawScore = totalWeight > 0 ? (sumWeights(passedGroups) / totalWeight) * problemMaxScore : 0;
  return {
    score: round2(rawScore),
    problemMaxScore,
    solved: allGroups.length > 0 && passedGroups.length === allGroups.length,
    totalExecutionTime,
    allProcessed,
  };
};

/** How a participant did on a problem. The best submission counts, as on the leaderboard. */
export const calculateProblemSubmissionStats = (submissions: ScoredSubmission[]) => {
  const best = submissions.reduce<ScoredSubmission | null>(
    (current, submission) => (current && current.score >= submission.score ? current : submission),
    null,
  );
  return {
    bestSubmission: best && { score: best.score, maxScore: best.maxScore },
    solved: submissions.some(({ solved }) => solved),
  };
};
