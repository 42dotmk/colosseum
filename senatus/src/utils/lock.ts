import type { StrapiInstance } from './types';

/**
 * Runs `work` in a transaction that no other request with the same key is in. For "check, then write" rules that
 * parallel requests could otherwise get around. Keep it short: waiting requests hold a database connection.
 */
export const withLock = <T>(strapi: StrapiInstance, key: string, work: () => Promise<T>) =>
  strapi.db.transaction(async ({ trx }) => {
    await trx.raw('select pg_advisory_xact_lock(hashtextextended(?, 0))', [key]);
    return work();
  }) as Promise<T>;
