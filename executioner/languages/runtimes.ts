/**
 * The languages that can be judged and the runtime image (runtimes/languages/<image>) that runs each of them.
 * Every image runs programs through runtimes/shared: an unprivileged user with CPU, memory and output limits.
 *
 * Server env:
 *   LANGUAGES  comma separated languages this server takes jobs for, for example "cpp,python". Default: all of them
 *              ("all" says the same)
 */
const RUNTIMES = {
  c: 'gcc',
  cpp: 'gcc',
  csharp: 'csharp',
  go: 'golang',
  java: 'java',
  javascript: 'nodejs',
  python: 'python',
  rust: 'rust',
  typescript: 'nodejs',
  zig: 'zig',
} as const;

export type Language = keyof typeof RUNTIMES;

// Other names in use for the code name of a language in Senatus
const ALIASES: Record<string, Language> = {
  'c++': 'cpp',
  cxx: 'cpp',
  gcc: 'cpp',
  'c#': 'csharp',
  golang: 'go',
  nodejs: 'javascript',
};

export const findLanguage = (codeName: string | undefined | null): Language | undefined => {
  const name = (codeName ?? '').trim().toLowerCase();
  if (Object.hasOwn(RUNTIMES, name)) return name as Language;
  return Object.hasOwn(ALIASES, name) ? ALIASES[name] : undefined;
};

export const imageOf = (language: Language) => RUNTIMES[language];

export const enabledLanguages = (env: NodeJS.ProcessEnv = process.env): Set<Language> => {
  const names = (env.LANGUAGES ?? '')
    .split(',')
    .map((name) => name.trim().toLowerCase())
    .filter(Boolean);
  if (names.length === 0 || names.includes('all'))
    return new Set(Object.keys(RUNTIMES) as Language[]);
  return new Set(
    names.map((name) => {
      const language = findLanguage(name);
      if (!language) throw new Error(`LANGUAGES contains an unknown language: ${name}`);
      return language;
    }),
  );
};
