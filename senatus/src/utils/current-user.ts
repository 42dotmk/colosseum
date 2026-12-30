import type { StrapiInstance, RequestContext, UserIdentity } from './types';

/**
 * The signed-in user, or null. Strapi has already resolved it on routes that use its auth. Custom routes with
 * `auth: false` reach this without that step, so the token is checked here with the same rules.
 */
export const getCurrentUser = async (
  strapi: StrapiInstance,
  ctx: RequestContext,
): Promise<UserIdentity | null> => {
  if (ctx.state?.user?.documentId) {
    return ctx.state.user;
  }

  let userId: number | undefined;
  try {
    const token = await strapi.plugin('users-permissions').service('jwt').getToken(ctx);
    userId = token?.id;
  } catch {
    // not a user JWT (for example an API token): no user, never a 500
  }
  if (!userId) {
    return null;
  }

  const user = await strapi.db.query('plugin::users-permissions.user').findOne({
    where: { id: userId },
    select: ['id', 'documentId', 'username', 'email', 'blocked', 'confirmed'],
  });
  if (!user || user.blocked) {
    return null;
  }

  const settings = (await strapi
    .store({ type: 'plugin', name: 'users-permissions', key: 'advanced' })
    .get()) as { email_confirmation?: boolean } | null;
  if (settings?.email_confirmation && !user.confirmed) {
    return null;
  }

  return { id: user.id, documentId: user.documentId, username: user.username, email: user.email };
};

/** True when the request was authenticated with an admin-issued API token instead of a user JWT. */
export const isApiTokenRequest = (ctx: RequestContext) =>
  ctx.state?.auth?.strategy?.name === 'content-api-token';
