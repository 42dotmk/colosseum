/** The name Monaco and highlight.js use for a language of the judge. */
export function getEditorLanguage(codeName: string | undefined): string {
  if (!codeName) return 'plaintext';

  const languageMap: Record<string, string> = {
    python: 'python',
    javascript: 'javascript',
    nodejs: 'javascript',
    typescript: 'typescript',
    java: 'java',
    cpp: 'cpp',
    c: 'c',
    csharp: 'csharp',
    go: 'go',
    golang: 'go',
    rust: 'rust',
    sql: 'sql',
  };

  return languageMap[codeName] ?? 'plaintext';
}
