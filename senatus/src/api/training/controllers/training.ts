import { getCurrentUser } from '../../../utils/current-user';
import { visibleEventScope } from '../../../utils/event-access';
import { problemSummaryView } from '../../../utils/participant-view';
import { loadScoredSubmissions, SCORED_TEST_CASE } from '../../../utils/scored-submissions';
import { calculateProblemSubmissionStats, calculateSubmissionScore } from '../../../utils/scoring';

export default {
  /** The problems of ended events, with how the participant did in practice. */
  async trainingProblems(ctx) {
    // auth: false on the route, so the check lives here: training problems are for signed-in users only
    const user = await getCurrentUser(strapi, ctx);
    if (!user) {
      return ctx.unauthorized('Authentication required');
    }

    const endedEvents = await strapi.documents('api::event.event').findMany({
      status: 'published',
      filters: {
        $and: [{ end: { $lt: new Date().toISOString() } }, await visibleEventScope(strapi, user)],
      },
      populate: { problems: { populate: { testCases: SCORED_TEST_CASE } } },
      sort: 'end:desc',
    });
    const submissions = (
      await loadScoredSubmissions(strapi, { user: { documentId: user.documentId } }, 'published')
    ).filter((submission) => submission.metadata?.mode === 'practice');

    ctx.body = (endedEvents as any[]).flatMap((event) =>
      (event.problems ?? [])
        // Without test cases there is nothing to solve
        .filter((problem: any) => problem.testCases?.length > 0)
        .map((problem: any) => {
          const results = submissions
            .filter((submission) => submission.problem?.documentId === problem.documentId)
            .map((submission) => {
              const { score, problemMaxScore, solved } = calculateSubmissionScore(
                problem,
                submission.executions ?? [],
                true,
              );
              return { score, maxScore: problemMaxScore, solved };
            });
          return {
            ...problemSummaryView(problem),
            eventId: event.documentId,
            eventTitle: event.title,
            ...calculateProblemSubmissionStats(results),
          };
        }),
    );
  },
};
