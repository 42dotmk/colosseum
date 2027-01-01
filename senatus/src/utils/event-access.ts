import type { StrapiInstance, UserIdentity } from './types';
import { canUserRegisterForEvent, canUserSeeInviteOnlyEvent } from './event-registration';

export const isRegistered = async (strapi: StrapiInstance, eventId: string, user: UserIdentity) => {
  const registration = await strapi
    .documents('api::event-registration.event-registration')
    .findFirst({
      filters: { event: { documentId: eventId }, user: { documentId: user.documentId } },
      fields: ['documentId'],
    });
  return !!registration;
};

/** An invite-only event exists only for users who are registered or invited. */
export const canSeeEvent = async (
  strapi: StrapiInstance,
  event: Parameters<typeof canUserSeeInviteOnlyEvent>[0],
  user: UserIdentity,
) => canUserSeeInviteOnlyEvent(event, user, await isRegistered(strapi, event.documentId, user));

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

/** Registered events, without the invite-only ones whose invite list no longer has the user. */
export const getPlayableEventIds = async (strapi: StrapiInstance, user: UserIdentity) => {
  const registeredEventIds = await getRegisteredEventIds(strapi, user);
  if (registeredEventIds.length === 0) {
    return [];
  }

  const inviteOnly = (await strapi.documents('api::event.event').findMany({
    filters: { documentId: { $in: registeredEventIds }, registrationMode: 'invite_only' },
    status: 'published',
  })) as any[];
  const withdrawn = inviteOnly
    .filter((event) => !canUserRegisterForEvent(event, user))
    .map((event) => event.documentId as string);
  return registeredEventIds.filter((documentId) => !withdrawn.includes(documentId));
};

/** Locked test cases are never listed or counted for participants. */
export const UNLOCKED_TEST_CASE = { $or: [{ locked: false }, { locked: { $null: true } }] };

/** Invite-only events are visible to registered and invited users only, also when they are over. */
const getHiddenEventIds = async (strapi: StrapiInstance, user: UserIdentity) => {
  const registeredEventIds = await getRegisteredEventIds(strapi, user);
  // The invite list is free text, so it cannot be matched in the database
  const inviteOnly = (await strapi.documents('api::event.event').findMany({
    filters: { registrationMode: 'invite_only' },
    status: 'published',
  })) as any[];
  return inviteOnly
    .filter(
      (event) =>
        !canUserSeeInviteOnlyEvent(event, user, registeredEventIds.includes(event.documentId)),
    )
    .map((event) => event.documentId as string);
};

export const visibleEventScope = async (strapi: StrapiInstance, user: UserIdentity) => {
  const hidden = await getHiddenEventIds(strapi, user);
  return hidden.length > 0 ? { documentId: { $notIn: hidden } } : {};
};

/**
 * Scope for problems: those of ended events the user can see (practice) and of running events the user may play.
 * Problems of events that have not started, or without an event, are never readable.
 */
export const readableProblemScope = async (strapi: StrapiInstance, user: UserIdentity) => {
  const playableEventIds = await getPlayableEventIds(strapi, user);
  const visible = await visibleEventScope(strapi, user);
  const now = new Date().toISOString();
  return {
    $and: [
      { event: { start: { $lte: now } } },
      {
        $or: [
          { event: { end: { $lt: now }, ...visible } },
          ...(playableEventIds.length > 0
            ? [{ event: { documentId: { $in: playableEventIds } } }]
            : []),
        ],
      },
    ],
  };
};
