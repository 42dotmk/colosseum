/**
 * The only shapes participants receive. Built field by field from raw documents, so a new attribute stays private
 * until it is added here, whatever the client asked for and whatever permissions its role has.
 *
 * Never exposed: interactorSource and checkerSource, locked test cases, the input/output/explanation of hidden ones,
 * the invite list of an event, and user records.
 */
const pick = (source: any, fields: readonly string[]) =>
  Object.fromEntries(
    fields.filter((field) => field in source).map((field) => [field, source[field]]),
  );

export const languageView = (language: any) =>
  language
    ? pick(language, [
        'id',
        'documentId',
        'name',
        'codeName',
        'entrypoint',
        'defaultMaxCpuTime',
        'defaultMaxMemory',
      ])
    : null;

export const testCaseView = (testCase: any) => {
  // Without the flags we cannot tell whether it is protected: treat it as locked
  if (!testCase || !('locked' in testCase) || !('hidden' in testCase) || testCase.locked) {
    return null;
  }
  // As the score reads it: spaces around the name do not matter
  const group = testCase.group?.trim() || null;
  return pick({ ...testCase, group }, [
    'id',
    'documentId',
    'hidden',
    'locked',
    'weight',
    'group',
    ...(testCase.hidden ? [] : ['input', 'output', 'explanation']),
  ]);
};

export const executionView = (execution: any) => {
  const testCase = testCaseView(execution?.testCase);
  if (!testCase) {
    return null;
  }
  return {
    ...pick(execution, [
      'id',
      'documentId',
      'processed',
      'passed',
      'executionTime',
      'processedAt',
      'createdAt',
    ]),
    stdout: testCase.hidden ? '' : (execution.stdout ?? ''),
    stderr: testCase.hidden ? '' : (execution.stderr ?? ''),
    testCase,
  };
};

const isPresent = <T>(value: T | null): value is T => value !== null;

export const executionViews = (executions: any[] | undefined) =>
  (executions ?? []).map(executionView).filter(isPresent);

/** Enough to list a problem. Contains no statement, so it is safe for users who may not open the problem. */
export const problemSummaryView = (problem: any) =>
  problem
    ? pick(problem, [
        'id',
        'documentId',
        'title',
        'slug',
        'points',
        'isInteractive',
        'leaderboardVisibilityMode',
      ])
    : null;

/** The full problem page. Check access to the problem before using it. */
export const problemView = (problem: any) => ({
  ...problemSummaryView(problem),
  ...pick(problem, ['description', 'maxCpuTime', 'maxMemory']),
  testCases: (problem.testCases ?? []).map(testCaseView).filter(isPresent),
  starterCodes: (problem.starterCodes ?? []).map((starterCode: any) => ({
    code: starterCode.code,
    language: languageView(starterCode.language),
  })),
});

export const eventSummaryView = (event: any) =>
  event ? pick(event, ['id', 'documentId', 'title', 'start', 'end']) : null;

export const eventView = (event: any) => ({
  ...eventSummaryView(event),
  ...pick(event, ['description', 'slug', 'registrationMode', 'allowPostStartRegistration']),
  supportedLanguages: (event.supportedLanguages ?? []).map(languageView),
});

export const submissionView = (submission: any, score: { score: number; maxScore: number }) => ({
  ...pick(submission, [
    'id',
    'documentId',
    'code',
    'metadata',
    'createdAt',
    'triggeredAt',
    'finishedAt',
  ]),
  ...score,
  language: languageView(submission.language),
  problem: problemSummaryView(submission.problem),
  event: eventSummaryView(submission.event),
  // False when it was saved but never reached the judge
  judged: (submission.executions ?? []).length > 0,
  // Also counts the locked test cases, which are not in the list
  running: (submission.executions ?? []).some((execution: any) => !execution.processed),
  executions: executionViews(submission.executions),
});

/** Tutorials are public: they must not tell about contests that are still to come or for invited participants only. */
const isOpenToEveryone = (event: any) =>
  !!event && new Date(event.start) <= new Date() && event.registrationMode !== 'invite_only';

export const tutorialView = (tutorial: any) => ({
  ...pick(tutorial, [
    'id',
    'documentId',
    'title',
    'summary',
    'content',
    'readTimeMinutes',
    'thumbnailUrl',
    'publishedAt',
  ]),
  thumbnail: tutorial.thumbnail
    ? pick(tutorial.thumbnail, ['documentId', 'url', 'alternativeText', 'width', 'height'])
    : null,
  relatedProblem: isOpenToEveryone(tutorial.relatedProblem?.event)
    ? {
        ...pick(tutorial.relatedProblem, ['documentId', 'title']),
        event: pick(tutorial.relatedProblem.event, ['end']),
      }
    : null,
});
