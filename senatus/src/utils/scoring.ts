import {
  isExecutionPassed,
  shouldUseTestCaseInLiveScore,
  getSafeWeight,
  round2,
} from '../api/event/controllers/event';
const DEFAULT_POINTS = 100;

/** 0 is a valid number of points; only a problem without a value gets the default. */
export const getProblemPoints = (problem: { points?: number | null }) =>
  typeof problem.points === 'number' && problem.points >= 0 ? problem.points : DEFAULT_POINTS;

type ScoringProblem = Parameters<typeof shouldUseTestCaseInLiveScore>[0];
type ScoringExecution = NonNullable<Parameters<typeof isExecutionPassed>[0]>;
type ScoredSubmission = { score: number; maxScore: number };

export const calculateSubmissionScore = (
  problem: ScoringProblem,
  executions: ScoringExecution[],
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
