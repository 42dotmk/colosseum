import type { RequestContext } from '../../../utils/types';
import { getCurrentUser } from '../../../utils/current-user';
import { canSeeEvent, isRegistered } from '../../../utils/event-access';
import { withLock } from '../../../utils/lock';

/** So that one participant cannot bury the questions of the others. */
const MAX_PENDING_QUESTIONS = 5;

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

    const questions = strapi.documents('api::event-question.event-question');
    const created = await withLock(strapi, `questions:${user.id}`, async () => {
      const pending = await questions.count({
        filters: {
          event: { documentId: event.documentId },
          user: { documentId: user.documentId },
          answer: { $null: true },
        },
      });
      return pending < MAX_PENDING_QUESTIONS
        ? questions.create({
            data: { question, event: event.documentId, user: user.documentId },
          })
        : null;
    });
    if (!created) {
      return ctx.tooManyRequests(
        `You have ${MAX_PENDING_QUESTIONS} questions without an answer. Wait for the organizers to answer one`,
      );
    }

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
