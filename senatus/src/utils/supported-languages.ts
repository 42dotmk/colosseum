type LanguageLike = { documentId: string };

/** The languages a problem can be solved in: its own, otherwise those of its contest. None means all of them. */
export const findSupportedLanguages = (problem: {
  supportedLanguages?: LanguageLike[] | null;
  event?: { supportedLanguages?: LanguageLike[] | null } | null;
}): LanguageLike[] =>
  problem.supportedLanguages?.length
    ? problem.supportedLanguages
    : (problem.event?.supportedLanguages ?? []);
