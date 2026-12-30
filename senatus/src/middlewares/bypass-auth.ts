import type { RequestContext, StrapiInstance } from '../utils/types';

/**
 * Login-free mode for local development (AUTH_ENABLED=false; refused in production, see src/index.ts).
 * API requests without credentials are signed in as a dedicated demo user, never as an existing account, and then
 * go through the normal authentication and permission checks.
 */
const DEMO_USER = { username: 'demo', email: 'demo@colosseum.local' };

const getDemoUser = async (strapi: StrapiInstance) => {
  const users = strapi.db.query('plugin::users-permissions.user');
  const existing = await users.findOne({ where: { email: DEMO_USER.email } });
  if (existing) return existing;

  const role = await strapi.db
    .query('plugin::users-permissions.role')
    .findOne({ where: { type: 'authenticated' } });
  return strapi
    .plugin('users-permissions')
    .service('user')
    .add({ ...DEMO_USER, provider: 'local', confirmed: true, blocked: false, role: role.id });
};

export default (_config: unknown, { strapi }: { strapi: StrapiInstance }) => {
  let demoUser: Promise<{ id: number }> | null = null;

  return async (ctx: RequestContext, next: () => Promise<unknown>) => {
    if (
      !strapi.config.get('server.app.authEnabled') &&
      ctx.path.startsWith('/api/') &&
      !ctx.path.startsWith('/api/auth/') && // logging in and registering are for signed-out visitors
      !ctx.request.header.authorization
    ) {
      demoUser ??= getDemoUser(strapi).catch((error: unknown) => {
        demoUser = null;
        throw error;
      });
      const { id } = await demoUser;
      const token = strapi.plugin('users-permissions').service('jwt').issue({ id });
      ctx.request.header.authorization = `Bearer ${token}`;
    }

    await next();
  };
};
