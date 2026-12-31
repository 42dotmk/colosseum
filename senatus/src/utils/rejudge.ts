import { claimSubmission, findTestCases, judgeSubmission, releaseSubmission } from './judge';
import type { RequestContext, StrapiInstance } from './types';

const running = new Set<string>();

const judgeAll = async (
  strapi: StrapiInstance,
  problem: any,
  testCases: Awaited<ReturnType<typeof findTestCases>>,
  submissionIds: string[],
) => {
  let done = 0;
  try {
    for (const documentId of submissionIds) {
      const submission = await strapi.documents('api::submission.submission').findOne({
        documentId,
        populate: ['language'],
      });
      // Deleted meanwhile, or its language was
      if (submission?.language) {
        // One that never reached the queue counts as sent from now on
        const claimed = await claimSubmission(strapi, submission);
        try {
          await judgeSubmission(strapi, submission, problem, testCases);
        } catch (error) {
          if (claimed) await releaseSubmission(strapi, submission);
          throw error;
        }
      }
      done++;
    }
    strapi.log.info(`Judged ${done} submissions of "${problem.title}" again`);
  } catch (error) {
    strapi.log.error(
      `Judging "${problem.title}" again stopped after ${done} of ${submissionIds.length} submissions: ${error}`,
    );
  } finally {
    running.delete(problem.documentId);
  }
};

/** Judges every submission of a problem again, one after the other in the background, oldest first. */
const rejudgeProblem = async (strapi: StrapiInstance, ctx: RequestContext) => {
  const problem = await strapi.documents('api::problem.problem').findOne({
    documentId: ctx.params.id,
    status: 'published',
  });
  if (!problem) return ctx.notFound('Publish the problem first');

  const testCases = await findTestCases(strapi, problem.documentId);
  if (testCases.length === 0) return ctx.badRequest('This problem has no published test cases');

  if (running.has(problem.documentId)) {
    return ctx.conflict('The submissions of this problem are already being judged again');
  }
  running.add(problem.documentId);
  try {
    const submissions = await strapi.documents('api::submission.submission').findMany({
      filters: { problem: { documentId: problem.documentId } },
      fields: ['documentId'],
      sort: 'createdAt:asc',
    });
    void judgeAll(
      strapi,
      problem,
      testCases,
      submissions.map(({ documentId }) => documentId),
    );
    ctx.body = { count: submissions.length };
  } catch (error) {
    running.delete(problem.documentId);
    throw error;
  }
};

/** Routes in src/api are always for participants and API tokens. This one is for the button in the admin panel. */
export const registerRejudgeRoute = (strapi: StrapiInstance) => {
  strapi.server.routes({
    type: 'admin',
    routes: [
      {
        method: 'POST',
        path: '/rejudge/:id',
        handler: (ctx: RequestContext) => rejudgeProblem(strapi, ctx),
        info: { type: 'admin' },
        config: {
          policies: [
            'admin::isAuthenticatedAdmin',
            {
              name: 'admin::hasPermissions',
              config: {
                actions: [
                  {
                    action: 'plugin::content-manager.explorer.publish',
                    subject: 'api::problem.problem',
                  },
                ],
              },
            },
          ],
        },
      },
    ],
  } as any);
};
