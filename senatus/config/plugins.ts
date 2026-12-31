export default ({ env }) => ({
  // For developers only: they show everything about the API without a login
  documentation: { enabled: env('NODE_ENV') !== 'production' },
  mcp: { enabled: env('NODE_ENV') !== 'production' },
  'users-permissions': {
    config: {
      // Per IP address, for the login and registration routes. A classroom shares one address, so Strapi's
      // default would lock participants out when a contest starts.
      ratelimit: {
        interval: { min: 1 },
        max: env.int('AUTH_RATE_LIMIT', 60),
      },
    },
  },
});
