import { useEffect, useState } from 'react';
import type { editor } from 'monaco-editor';
import { startCodeHelp, type GetHiddenCode } from './codeHelp';

/** waiting: starts when the participant uses the editor */
export type CodeHelpState = 'waiting' | 'connecting' | 'ready' | 'unavailable';

const RETRY_AFTER_MS = 30_000;

/** Suggestions, errors while typing and information on hover from a language server. */
export const useCodeHelp = (
  codeEditor: editor.IStandaloneCodeEditor | null,
  /** Undefined while there is nothing to help with */
  language: string | undefined,
  getHiddenCode: GetHiddenCode,
): CodeHelpState => {
  const [state, setState] = useState<CodeHelpState>('waiting');

  useEffect(() => {
    if (!codeEditor || !language) return;

    let stop: (() => void) | undefined;
    let lastStart = -Infinity;
    // A server takes a lot of memory, so it starts when it is needed. It also stops after a long break
    const start = () => {
      if (stop || !codeEditor.hasTextFocus() || Date.now() - lastStart < RETRY_AFTER_MS) return;
      lastStart = Date.now();
      setState('connecting');
      stop = startCodeHelp({
        editor: codeEditor,
        language,
        getHiddenCode,
        onReady: () => setState('ready'),
        onClose: () => {
          stop = undefined;
          // One that worked has stopped after a break or an update, and starts again when needed
          setState((previous) => (previous === 'ready' ? 'waiting' : 'unavailable'));
        },
      });
    };
    const listeners = [
      codeEditor.onDidFocusEditorText(start),
      codeEditor.onDidChangeModelContent(start),
    ];
    start();

    return () => {
      listeners.forEach((listener) => listener.dispose());
      stop?.();
      setState('waiting');
    };
  }, [codeEditor, language, getHiddenCode]);

  return state;
};
