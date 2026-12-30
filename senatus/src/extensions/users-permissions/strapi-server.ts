import type { RequestContext } from '../../utils/types';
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

export default (plugin: any) => {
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
        const { username } = (ctx.request.body ?? {}) as { username?: unknown };
        ctx.request.body = username === undefined ? {} : { username };
        return controller.update(ctx);
      }),
      findOne: onlySelf(controller.findOne),
    };
  };

  return plugin;
};
