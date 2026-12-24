import type { StrapiInstance, UserIdentity } from './types';
import { canUserSeeInviteOnlyEvent } from './event-registration';

export const getRegisteredEventIds = async (strapi: StrapiInstance, user: UserIdentity) => {
  const registrations = (await strapi
    .documents('api::event-registration.event-registration')
    .findMany({
      filters: { user: { documentId: user.documentId } },
      populate: { event: { fields: ['documentId'] } },
    } as any)) as any[];

  return registrations
    .map((registration) => registration.event?.documentId as string | undefined)
    .filter((documentId): documentId is string => !!documentId);
};

/** Scope for events: invite-only ones are visible to registered and invited users only. */
export const visibleEventScope = async (
  strapi: StrapiInstance,
  user: UserIdentity,
  registeredEventIds: string[],
) => {
  // The invite list is free text, so it cannot be matched in the database
  const inviteOnly = (await strapi.documents('api::event.event').findMany({
    filters: { registrationMode: 'invite_only' },
    status: 'published',
  })) as any[];
  const hidden = inviteOnly
    .filter(
      (event) =>
        !canUserSeeInviteOnlyEvent(event, user, registeredEventIds.includes(event.documentId)),
    )
    .map((event) => event.documentId as string);

  return hidden.length > 0 ? { documentId: { $notIn: hidden } } : {};
};

/**
 * Scope for problems: those of ended events (practice) and of running events the user is registered for.
 * Problems of events that have not started, or without an event, are never readable.
 */
export const readableProblemScope = (registeredEventIds: string[]) => {
  const now = new Date().toISOString();
  return {
    $and: [
      { event: { start: { $lte: now } } },
      {
        $or: [
          { event: { end: { $lt: now } } },
          ...(registeredEventIds.length > 0
            ? [{ event: { documentId: { $in: registeredEventIds } } }]
            : []),
        ],
      },
    ],
  };
};
