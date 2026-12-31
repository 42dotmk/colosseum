# Senatus

The back-end of Colosseum, built with [Strapi 5](https://docs.strapi.io). It stores events, problems and submissions, sends
submissions to the queue for the [executioner](../executioner/README.md) and saves the results.

`npm run dev` in the root folder starts it together with everything it needs; see [SETUP.md](../SETUP.md).

| Folder           | Content                                                              |
| ---------------- | -------------------------------------------------------------------- |
| `src/api`        | Content types with their routes and controllers                      |
| `src/utils`      | Rules that several controllers share: access, limits, scoring, views |
| `src/extensions` | Changes to the login and registration of Strapi                      |
| `src/seed`       | Test data for development (`SEED_DEV_DATA=true`), taken from `seed`  |
| `tests`          | Unit tests (`npm test`); tests of the whole platform are in `../e2e` |

In development, http://localhost:1337/documentation describes the API and `/mcp` lets AI tools read the content types. Both are
turned off when `NODE_ENV` is `production`.
