import type { RequestContext } from '../../../utils/types';
import { getCurrentUser } from '../../../utils/current-user';
import { canSeeEvent, isRegistered } from '../../../utils/event-access';

type EventLike = {
  documentId: string;
  registrationMode?: 'open' | 'invite_only';
  allowedRegistrationUsers?: string | null;
};

export default {
  async questions(ctx: RequestContext) {
    const eventId = ctx.params.id as string;
    if (!eventId) {
      return ctx.badRequest('Missing event id');
    }

    const user = await getCurrentUser(strapi, ctx);
    if (!user) {
      return ctx.unauthorized('Authentication required');
    }

    const event = (await strapi.documents('api::event.event').findOne({
      documentId: eventId,
      status: 'published',
    })) as EventLike | null;

    if (!event) {
      return ctx.notFound('Event not found');
    }

    const visible = await canSeeEvent(strapi, event, user);
    if (!visible) {
      return ctx.notFound('Event not found');
    }

    const records = await strapi.documents('api::event-question.event-question').findMany({
      filters: {
        event: {
          documentId: event.documentId,
        },
        answer: {
          $notNull: true,
        },
      },
      populate: ['answeredBy'],
      sort: ['answeredAt:desc', 'createdAt:desc'],
      pagination: {
        page: 1,
        pageSize: 10000,
      },
    });

    ctx.body = {
      data: (records || []).map((record: any) => ({
        documentId: record.documentId,
        question: record.question || '',
        answer: record.answer || '',
        answeredAt: record.answeredAt || record.createdAt,
        answeredBy: {
          documentId: record.answeredBy?.documentId,
          displayName: record.answeredBy?.username || 'organizer',
        },
      })),
    };
  },

  async askQuestion(ctx: RequestContext) {
    const eventId = ctx.params.id as string;
    if (!eventId) {
      return ctx.badRequest('Missing event id');
    }

    const user = await getCurrentUser(strapi, ctx);
    if (!user) {
      return ctx.unauthorized('Authentication required');
    }

    const event = (await strapi.documents('api::event.event').findOne({
      documentId: eventId,
      status: 'published',
    })) as EventLike | null;

    if (!event) {
      return ctx.notFound('Event not found');
    }

    const visible = await canSeeEvent(strapi, event, user);
    if (!visible) {
      return ctx.notFound('Event not found');
    }

    if (!(await isRegistered(strapi, event.documentId, user))) {
      return ctx.forbidden('You must register for this event before posting questions');
    }

    const rawQuestion = ctx.request.body?.data?.question || ctx.request.body?.question || '';
    const question = String(rawQuestion).trim();

    if (!question) {
      return ctx.badRequest('Question is required');
    }

    if (question.length > 2000) {
      return ctx.badRequest('Question is too long');
    }

    const created = await strapi.documents('api::event-question.event-question').create({
      data: {
        question,
        event: event.documentId,
        user: user.documentId || user.id,
      },
    });

    ctx.body = {
      data: {
        documentId: created.documentId,
        question: created.question,
        createdAt: created.createdAt,
        status: 'pending_answer',
      },
    };
  },
};
