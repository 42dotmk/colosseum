/**
 * execution controller
 */

import { factories } from '@strapi/strapi';
import { getCurrentUser, isApiTokenRequest } from '../../../utils/current-user';
import { UNLOCKED_TEST_CASE } from '../../../utils/event-access';
import { findParticipantPage, parseFilters } from '../../../utils/participant-query';
import { executionViews } from '../../../utils/participant-view';

const FILTERABLE = ['documentId', 'submission.documentId'];

export default factories.createCoreController('api::execution.execution', ({ strapi }) => ({
  async find(ctx) {
    // Admin-issued API tokens are trusted server-to-server credentials: Strapi already enforced their permissions
    if (isApiTokenRequest(ctx)) {
      return super.find(ctx);
    }

    const user = await getCurrentUser(strapi, ctx);
    if (!user) {
      return ctx.unauthorized('Authentication required');
    }

    if (Object.keys(parseFilters(ctx.query?.filters, FILTERABLE)).length === 0) {
      return ctx.forbidden('Submission filter is required');
    }

    const { rows, meta } = await findParticipantPage(strapi, ctx, 'api::execution.execution', {
      filterable: FILTERABLE,
      sortable: ['createdAt', 'processedAt'],
      defaultSort: 'createdAt:asc',
      scope: {
        submission: { user: { documentId: user.documentId } },
        testCase: UNLOCKED_TEST_CASE,
      },
      populate: { testCase: true },
    });
    return { data: executionViews(rows), meta };
  },

  async findOne(ctx) {
    if (isApiTokenRequest(ctx)) {
      return super.findOne(ctx);
    }

    const user = await getCurrentUser(strapi, ctx);
    if (!user) {
      return ctx.unauthorized('Authentication required');
    }

    const execution = await strapi.documents('api::execution.execution').findFirst({
      filters: {
        documentId: ctx.params.id,
        submission: { user: { documentId: user.documentId } },
      },
      populate: { testCase: true },
      status: 'published',
    } as any);
    const [view] = executionViews(execution ? [execution] : []);
    return view ? { data: view, meta: {} } : ctx.notFound('Execution not found');
  },
}));
