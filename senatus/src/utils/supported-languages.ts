type LanguageLike = { documentId: string; codeName?: string | null };

export const isSqlLanguage = (language: { codeName?: string | null }) =>
  language.codeName === 'sql';

/**
 * The languages a problem can be solved in.
 * A problem is either SQL-only or a standard problem (never both):
 * - Interactive problems are always standard (SQL cannot talk to an interactor).
 * - If the problem lists SQL, it is SQL-only.
 * - If the problem lists no languages and its contest lists only SQL, it is SQL-only.
 * - Otherwise it is a standard problem: its own non-SQL languages, else those of its contest.
 *   An empty list means all standard (non-SQL) languages.
 */
export const findSupportedLanguages = <T extends LanguageLike>(problem: {
  isInteractive?: boolean | null;
  supportedLanguages?: T[] | null;
  event?: { supportedLanguages?: T[] | null } | null;
}): T[] => {
  const own = problem.supportedLanguages ?? [];
  const contest = problem.event?.supportedLanguages ?? [];

  if (!problem.isInteractive) {
    const ownSql = own.filter(isSqlLanguage);
    if (ownSql.length > 0) return ownSql;

    if (own.length === 0 && contest.length > 0 && contest.every(isSqlLanguage)) {
      return contest;
    }
  }

  const ownStandard = own.filter((language) => !isSqlLanguage(language));
  if (ownStandard.length > 0) return ownStandard;

  return contest.filter((language) => !isSqlLanguage(language));
};
