export default ({ env }) => ({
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
  graphql: {
    // GraphQL resolvers bypass the REST controller sanitizers (hidden/locked test cases, problem
    // visibility, judge sources), and the web app does not use it. Opt in explicitly if needed.
    enabled: env.bool('ENABLE_GRAPHQL', false),
    config: {
      endpoint: '/graphql',
      shadowCRUD: true,
      playgroundAlways: true,
      depthLimit: 7,
      amountLimit: 100,
      apolloServer: {
        tracing: false,
        introspection: true,
      },
    },
  },
});
