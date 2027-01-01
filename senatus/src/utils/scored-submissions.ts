import type { ExecutionLike, ProblemLike } from './scoring';
import type { StrapiInstance } from './types';

export type SubmissionLike = {
  documentId: string;
  createdAt?: string;
  metadata?: {
    mode?: string;
  };
  user?: {
    documentId: string;
    username?: string;
    email?: string;
  };
  problem?: ProblemLike;
  executions?: ExecutionLike[];
  event?: {
    documentId: string;
  };
};

/**
 * Submissions with only what a leaderboard needs, oldest first. Leaving out source code, output and test data matters:
 * a contest easily has 20,000 executions.
 */
export const loadScoredSubmissions = async (
  strapi: StrapiInstance,
  filters: Record<string, unknown>,
  status: 'draft' | 'published',
) =>
  (await strapi.documents('api::submission.submission').findMany({
    status,
    filters,
    fields: ['createdAt', 'metadata'],
    populate: {
      user: { fields: ['username'] },
      problem: { fields: ['documentId'] },
      executions: {
        fields: ['processed', 'passed', 'executionTime'],
        populate: { testCase: { fields: ['documentId'] } },
      },
    },
    sort: 'createdAt:asc',
  })) as SubmissionLike[];

const loading = new Map<string, Promise<SubmissionLike[]>>();

/** Participants who open the same leaderboard at the same moment share one query. Nothing is kept afterwards. */
export const findScoredSubmissions = (
  strapi: StrapiInstance,
  filters: Record<string, unknown>,
  status: 'draft' | 'published' = 'draft',
) => {
  const key = JSON.stringify([filters, status]);
  const running = loading.get(key);
  if (running) return running;

  const submissions = loadScoredSubmissions(strapi, filters, status).finally(() =>
    loading.delete(key),
  );
  loading.set(key, submissions);
  return submissions;
};

/** What scores depend on, without the inputs and outputs: those can be megabytes. */
export const SCORED_TEST_CASE: {
  fields: ('documentId' | 'hidden' | 'locked' | 'weight' | 'group')[];
} = {
  fields: ['documentId', 'hidden', 'locked', 'weight', 'group'],
};
