/**
 * training router
 */

import { TrainingProblemLike } from '../../event/controllers/event';
import { calculateSubmissionScore, calculateProblemSubmissionStats } from '../../../utils/scoring';
import { getCurrentUser } from '../../../utils/current-user';

export default {
  async trainingProblems(ctx) {
    // auth: false on the route, so the check lives here: training problems are for signed-in users only
    const user = await getCurrentUser(strapi, ctx);
    if (!user) {
      return ctx.unauthorized('Authentication required');
    }

    const now = Date.now();

    const endedEvents = await strapi.documents('api::event.event').findMany({
      status: 'published',
      filters: {
        end: {
          $lt: now,
        },
      },
      populate: ['problems'],
    });
    const problems = ((endedEvents || []) as any[])
      .flatMap((event) =>
        (event.problems || [])
          // judge-side sources must never be sent to participants
          .map((problem: any) => ({
            ...problem,
            interactorSource: undefined,
            checkerSource: undefined,
            eventId: event.documentId,
            eventTitle: event.title,
          })),
      )
      .filter((problem: any) => !!problem?.documentId) as TrainingProblemLike[];
    //*/

    const rawSubmissions = await strapi.documents('api::submission.submission').findMany({
      status: 'published',
      filters: {
        user: {
          documentId: user.documentId,
        },
      },
      populate: {
        problem: {
          fields: ['documentId', 'points'],
          populate: {
            testCases: true,
            event: {
              fields: ['end'],
            },
          },
        },
        executions: {
          populate: {
            testCase: true,
          },
        },
      },
      sort: ['createdAt:asc'],
    });
    const submissions = rawSubmissions.filter(
      // the problem is gone when an organizer deleted it
      (submission: any) => submission.problem && submission.metadata?.mode !== 'competition',
    );

    const submissionsWithScore = submissions.map((submission: any) => {
      const result = calculateSubmissionScore(
        submission.problem,
        submission.executions || [],
        true,
      );
      return {
        ...submission,
        score: result.score,
        maxScore: result.problemMaxScore,
        solved: result.solved,
      };
    });
    const problemsWithScores = problems.map((problem) => {
      const submissionsForProblem = submissionsWithScore.filter(
        (submission: any) => submission.problem.documentId === problem.documentId,
      );
      const bestSubmission = calculateProblemSubmissionStats(submissionsForProblem);
      return {
        ...problem,
        ...bestSubmission,
        solved: submissionsForProblem.some((submission: any) => submission.solved),
      };
    });
    ctx.body = problemsWithScores;
  },
};
