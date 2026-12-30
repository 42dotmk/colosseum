type Limits = { maxCpuTime?: number | null; maxMemory?: number | null };
type LanguageDefaults = { defaultMaxCpuTime?: number | null; defaultMaxMemory?: number | null };

/**
 * The time (seconds) and memory (MB) every single test case may use: those of the problem, otherwise the defaults of
 * the language. Always concrete, so every executioner applies the same limits instead of its own defaults.
 */
export const executionLimits = (problem: Limits, language: LanguageDefaults) => ({
  maxCpuTime:
    problem.maxCpuTime ??
    language.defaultMaxCpuTime ??
    Number(process.env.DEFAULT_EXECUTION_TIME ?? 10),
  maxMemory:
    problem.maxMemory ??
    language.defaultMaxMemory ??
    Number(process.env.DEFAULT_EXECUTION_MEMORY ?? 256),
});
