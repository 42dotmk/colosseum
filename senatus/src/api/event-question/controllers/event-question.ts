/**
 * event-question controller
 *
 * Participants read answered questions through /events/:id/questions. The core endpoints also return unanswered
 * ones and who asked them, so they are for API tokens only.
 */

import { factories } from '@strapi/strapi';
import { isApiTokenRequest } from '../../../utils/current-user';

export default factories.createCoreController('api::event-question.event-question', () => ({
  async find(ctx) {
    return isApiTokenRequest(ctx) ? super.find(ctx) : ctx.forbidden();
  },

  async findOne(ctx) {
    return isApiTokenRequest(ctx) ? super.findOne(ctx) : ctx.forbidden();
  },
}));
