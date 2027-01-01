import { useMemo } from 'react';
import hljs from 'highlight.js/lib/common';
import 'highlight.js/styles/github-dark.css';

export default function HighlightedCode({ code, language }: { code: string; language: string }) {
  // highlight.js escapes the code, so the result only has its own <span> elements
  const html = useMemo(() => hljs.highlight(code, { language }).value, [code, language]);

  return (
    <pre className="overflow-x-auto rounded-b-lg text-sm">
      <code className="hljs" dangerouslySetInnerHTML={{ __html: html }} />
    </pre>
  );
}
