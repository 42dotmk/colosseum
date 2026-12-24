/**
 * problem controller
 */

import { factories } from '@strapi/strapi';
import { canUserRegisterForEvent } from '../../../utils/event-registration';
import { getCurrentUser, isApiTokenRequest } from '../../../utils/current-user';
import { getRegisteredEventIds, readableProblemScope } from '../../../utils/event-access';
import { findParticipantPage } from '../../../utils/participant-query';
import { eventSummaryView, problemView } from '../../../utils/participant-view';

const POPULATE = {
  event: true,
  testCases: true,
  starterCodes: { populate: { language: true } },
};

const toResponse = (problem: any) => ({
  ...problemView(problem),
  event: eventSummaryView(problem.event),
});

export default factories.createCoreController('api::problem.problem', ({ strapi }) => ({
  /**
   * Listing must not leak problem statements the user could not open via findOne:
   * problems of events that have not started, or of running events the user is not registered for.
   * Ended events stay readable (practice mode).
   */
  async find(ctx) {
    // Admin-issued API tokens are trusted server-to-server credentials: Strapi already enforced their permissions
    if (isApiTokenRequest(ctx)) {
      return super.find(ctx);
    }

    const user = await getCurrentUser(strapi, ctx);
    if (!user) {
      return ctx.unauthorized('Authentication required');
    }

    const { rows, meta } = await findParticipantPage(strapi, ctx, 'api::problem.problem', {
      filterable: ['documentId', 'title', 'event.documentId'],
      sortable: ['createdAt', 'title', 'points'],
      defaultSort: 'createdAt:asc',
      scope: readableProblemScope(await getRegisteredEventIds(strapi, user)),
      populate: POPULATE,
    });
    return { data: rows.map(toResponse), meta };
  },

  async findOne(ctx) {
    if (isApiTokenRequest(ctx)) {
      return super.findOne(ctx);
    }

    const user = await getCurrentUser(strapi, ctx);
    if (!user) {
      return ctx.unauthorized('Authentication required');
    }

    const problem = (await strapi.documents('api::problem.problem').findOne({
      documentId: ctx.params.id,
      populate: POPULATE,
      status: 'published',
    } as any)) as any;

    if (!problem) {
      return ctx.notFound('Problem not found');
    }

    const event = problem.event;
    if (!event?.documentId) {
      return ctx.forbidden('Problem is not available for competition');
    }

    const now = Date.now();
    if (event.start && new Date(event.start).getTime() > now) {
      return ctx.forbidden('Problems will be available when the event starts');
    }

    const hasEnded = !!event.end && new Date(event.end).getTime() < now;
    if (!hasEnded) {
      const registeredEventIds = await getRegisteredEventIds(strapi, user);
      if (!registeredEventIds.includes(event.documentId) || !canUserRegisterForEvent(event, user)) {
        return ctx.forbidden('You must be registered for this event to access problems');
      }
    }

    return { data: toResponse(problem), meta: {} };
  },
}));
