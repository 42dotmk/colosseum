/**
 * tutorial controller
 */

import { factories } from '@strapi/strapi';
import { isApiTokenRequest } from '../../../utils/current-user';
import { findParticipantPage } from '../../../utils/participant-query';
import { tutorialView } from '../../../utils/participant-view';

const POPULATE = { thumbnail: true, relatedProblem: { populate: { event: true } } };

export default factories.createCoreController('api::tutorial.tutorial', ({ strapi }) => ({
  async find(ctx) {
    if (isApiTokenRequest(ctx)) {
      return super.find(ctx);
    }

    const { rows, meta } = await findParticipantPage(strapi, ctx, 'api::tutorial.tutorial', {
      filterable: ['documentId', 'title'],
      sortable: ['publishedAt', 'createdAt', 'title'],
      defaultSort: 'publishedAt:desc',
      scope: {},
      populate: POPULATE,
    });
    return { data: rows.map(tutorialView), meta };
  },

  async findOne(ctx) {
    if (isApiTokenRequest(ctx)) {
      return super.findOne(ctx);
    }

    const tutorial = await strapi.documents('api::tutorial.tutorial').findOne({
      documentId: ctx.params.id,
      populate: POPULATE,
      status: 'published',
    } as any);
    return tutorial
      ? { data: tutorialView(tutorial), meta: {} }
      : ctx.notFound('Tutorial not found');
  },
}));
