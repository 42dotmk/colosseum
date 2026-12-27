/**
 * event-registration controller
 */

import { factories } from '@strapi/strapi';
import { getCurrentUser, isApiTokenRequest } from '../../../utils/current-user';
import { findParticipantPage } from '../../../utils/participant-query';
import { eventSummaryView } from '../../../utils/participant-view';

export default factories.createCoreController(
  'api::event-registration.event-registration',
  ({ strapi }) => ({
    async find(ctx) {
      // Admin-issued API tokens are trusted server-to-server credentials: Strapi already enforced their permissions
      if (isApiTokenRequest(ctx)) {
        return super.find(ctx);
      }

      const user = await getCurrentUser(strapi, ctx);
      if (!user) {
        return ctx.unauthorized('Authentication required');
      }

      const { rows, meta } = await findParticipantPage(
        strapi,
        ctx,
        'api::event-registration.event-registration',
        {
          filterable: ['event.documentId'],
          sortable: ['registeredAt', 'createdAt'],
          defaultSort: 'registeredAt:desc',
          scope: { user: { documentId: user.documentId } },
          populate: { event: true },
        },
      );
      return {
        data: rows.map((registration) => ({
          id: registration.id,
          documentId: registration.documentId,
          registeredAt: registration.registeredAt,
          event: eventSummaryView(registration.event),
        })),
        meta,
      };
    },

    async findOne(ctx) {
      return isApiTokenRequest(ctx) ? super.findOne(ctx) : ctx.forbidden();
    },
  }),
);
