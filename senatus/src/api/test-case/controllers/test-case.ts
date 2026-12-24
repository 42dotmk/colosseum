/**
 * test-case controller
 *
 * Participants see the test cases of problems they may open. Locked ones are never listed, hidden ones lose their
 * input, output and explanation.
 */

import { factories } from '@strapi/strapi';
import { getCurrentUser, isApiTokenRequest } from '../../../utils/current-user';
import { getRegisteredEventIds, readableProblemScope } from '../../../utils/event-access';
import { findParticipantPage } from '../../../utils/participant-query';
import { testCaseView } from '../../../utils/participant-view';
import type { StrapiInstance, UserIdentity } from '../../../utils/types';

const readableTestCaseScope = async (strapi: StrapiInstance, user: UserIdentity) => ({
  $and: [
    { $or: [{ locked: false }, { locked: { $null: true } }] },
    { problem: readableProblemScope(await getRegisteredEventIds(strapi, user)) },
  ],
});

export default factories.createCoreController('api::test-case.test-case', ({ strapi }) => ({
  async find(ctx) {
    if (isApiTokenRequest(ctx)) {
      return super.find(ctx);
    }

    const user = await getCurrentUser(strapi, ctx);
    if (!user) {
      return ctx.unauthorized('Authentication required');
    }

    const { rows, meta } = await findParticipantPage(strapi, ctx, 'api::test-case.test-case', {
      filterable: ['documentId', 'problem.documentId'],
      sortable: ['createdAt', 'weight'],
      defaultSort: 'createdAt:asc',
      scope: await readableTestCaseScope(strapi, user),
    });
    return { data: rows.map(testCaseView).filter(Boolean), meta };
  },

  async findOne(ctx) {
    if (isApiTokenRequest(ctx)) {
      return super.findOne(ctx);
    }

    const user = await getCurrentUser(strapi, ctx);
    if (!user) {
      return ctx.unauthorized('Authentication required');
    }

    const testCase = await strapi.documents('api::test-case.test-case').findFirst({
      filters: {
        $and: [{ documentId: ctx.params.id }, await readableTestCaseScope(strapi, user)],
      },
      status: 'published',
    } as any);
    const view = testCaseView(testCase);
    return view ? { data: view, meta: {} } : ctx.notFound('Test case not found');
  },
}));
