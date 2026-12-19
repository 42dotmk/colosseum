import type { StrapiInstance, RequestContext } from './types';
const DEV_USER = { id: 0, documentId: 'dev-user', username: 'dev', email: 'dev@localhost' };

export const getCurrentUser = async (strapi: StrapiInstance, ctx: RequestContext) => {
  if (!strapi.config.server.app.authEnabled) {
    if (ctx.state?.user) {
      return ctx.state.user;
    }
    const dbUser = await strapi.db.query('plugin::users-permissions.user').findOne({
      where: {},
      select: ['id', 'documentId', 'username', 'email'],
    });
    return dbUser ?? DEV_USER;
  }

  const authUser = ctx.state?.user;
  if (authUser?.documentId) {
    return authUser;
  }

  if (authUser?.id) {
    const dbUser = await strapi.db.query('plugin::users-permissions.user').findOne({
      where: { id: authUser.id },
      select: ['id', 'documentId', 'username', 'email'],
    });

    return dbUser || authUser;
  }

  const jwtService = strapi.plugin('users-permissions')?.service('jwt');
  let tokenUserId: number | undefined;
  try {
    const token = jwtService?.getToken ? await jwtService.getToken(ctx) : null;
    tokenUserId = token?.id;
  } catch {
    // not a user JWT (for example an API token): no user, never a 500
    tokenUserId = undefined;
  }

  if (!tokenUserId) {
    return null;
  }

  const dbUser = await strapi.db.query('plugin::users-permissions.user').findOne({
    where: { id: tokenUserId },
    select: ['id', 'documentId', 'username', 'email'],
  });

  return dbUser || null;
};

/** True when the request was authenticated with an admin-issued API token instead of a user JWT. */
export const isApiTokenRequest = (ctx: RequestContext) =>
  ctx.state?.auth?.strategy?.name === 'api-token';
