import type { RequestContext } from '../../utils/types';
import { withLock } from '../../utils/lock';
import { getUsernameProblem, isUsernameTaken, normalizeUsername } from '../../utils/username';

/**
 * Users can read and update only their own user record through the REST API.
 *
 * The profile page needs PUT /users/:id for the current user, but Strapi's default
 * controllers let any authenticated user target any id, so one participant could
 * rename or read another participant's account.
 */
const onlySelf = (handler: (ctx: RequestContext) => any) => async (ctx: RequestContext) => {
  const currentUserId = ctx.state?.user?.id;
  if (currentUserId === undefined || String(currentUserId) !== String(ctx.params?.id)) {
    return ctx.forbidden('You can only access your own user record');
  }
  return handler(ctx);
};

/** Names on a leaderboard must be easy to tell apart. Strapi only refuses exactly the same one. */
const withUniqueUsername = async (
  ctx: RequestContext,
  save: (ctx: RequestContext) => Promise<unknown>,
  currentUserId?: number,
) => {
  const body = (ctx.request.body ?? {}) as { username?: unknown };
  // Strapi reports one that is missing or not text
  if (typeof body.username !== 'string') return save(ctx);

  const username = normalizeUsername(body.username);
  const problem = getUsernameProblem(username);
  if (username && problem) return ctx.badRequest(problem);

  return withLock(strapi, `username:${username.toLowerCase()}`, async () => {
    if (await isUsernameTaken(strapi, username, currentUserId)) {
      return ctx.badRequest('Username already taken');
    }
    ctx.request.body = { ...body, username };
    return save(ctx);
  });
};

const MAX_AVATAR_URL_LENGTH = 2000;

/** Null for no picture, undefined for a value that is not the address of one. */
const parseAvatarUrl = (value: unknown) => {
  if (value === null || value === '') return null;
  return typeof value === 'string' &&
    value.length <= MAX_AVATAR_URL_LENGTH &&
    /^https?:\/\/\S+$/i.test(value) &&
    URL.canParse(value)
    ? value
    : undefined;
};

export default (plugin: any) => {
  plugin.contentTypes.user.schema.attributes.avatarUrl = { type: 'text' };

  const originalAuthController = plugin.controllers.auth;
  plugin.controllers.auth = (context: any) => {
    const controller = originalAuthController(context);
    return {
      ...controller,
      register: (ctx: RequestContext) => withUniqueUsername(ctx, controller.register),
    };
  };

  const originalUserController = plugin.controllers.user;

  plugin.controllers.user = (context: any) => {
    const controller =
      typeof originalUserController === 'function'
        ? originalUserController(context)
        : originalUserController;

    return {
      ...controller,
      update: onlySelf((ctx) => {
        // Strapi would save any attribute sent here, including role, blocked and confirmed
        const body = (ctx.request.body ?? {}) as { username?: unknown; avatarUrl?: unknown };
        const data: { username?: unknown; avatarUrl?: string | null } = {};
        if (body.username !== undefined) data.username = body.username;
        if (body.avatarUrl !== undefined) {
          const avatarUrl = parseAvatarUrl(body.avatarUrl);
          if (avatarUrl === undefined) {
            return ctx.badRequest('The avatar must be the http:// or https:// address of an image');
          }
          data.avatarUrl = avatarUrl;
        }
        ctx.request.body = data;
        return withUniqueUsername(ctx, controller.update, ctx.state.user.id);
      }),
      findOne: onlySelf(controller.findOne),
      me: async (ctx: RequestContext) => {
        await controller.me(ctx);
        // The web server limits the open editors of each user, and can only read headers
        if (ctx.state.user) ctx.set('X-User-Id', String(ctx.state.user.id));
      },
    };
  };

  return plugin;
};
