import type { StrapiInstance } from './types';

const MAX_LENGTH = 40;

// Names in these must use no other. Languages that need several, such as Japanese, use none of them
const ALPHABETS = ['Latin', 'Cyrillic', 'Greek'].map((script) => ({
  own: new RegExp(`\\p{Script=${script}}`, 'u'),
  other: new RegExp(
    `(?![\\p{Script=${script}}\\p{Script=Common}\\p{Script=Inherited}])\\p{L}`,
    'u',
  ),
}));

const isMixed = (username: string) =>
  ALPHABETS.some(({ own, other }) => own.test(username) && other.test(username));

/** Compatible characters, such as full-width letters, become the usual ones. */
export const normalizeUsername = (username: string) => username.normalize('NFKC').trim();

/** Why this name could be taken for another one on a leaderboard, or null. Expects a normalized name. */
export const getUsernameProblem = (username: string) => {
  if (username.length > MAX_LENGTH) {
    return `Username must be at most ${MAX_LENGTH} characters`;
  }
  if (
    !/^[\p{L}\p{M}\p{N}._ -]+$/u.test(username) ||
    /\p{Default_Ignorable_Code_Point}| {2}/u.test(username)
  ) {
    return 'Username can only contain letters, digits, single spaces and . _ -';
  }
  return isMixed(username) ? 'Username cannot mix letters of different alphabets' : null;
};

export const isUsernameTaken = async (
  strapi: StrapiInstance,
  username: string,
  exceptUserId?: number,
) =>
  (await strapi.db.query('plugin::users-permissions.user').count({
    where: {
      username: { $eqi: username },
      ...(exceptUserId === undefined ? {} : { id: { $ne: exceptUserId } }),
    },
  })) > 0;
