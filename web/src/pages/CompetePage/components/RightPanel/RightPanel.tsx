import { Card } from '@/components/ui/card';
import { ToastAction } from '@/components/ui/toast';
import { useToast } from '@/components/ui/use-toast';
import { cn } from '@/lib/utils';
import { Editor, loader } from '@monaco-editor/react';
import { RotateCcw } from 'lucide-react';
import { useCppLsp } from '@/lib/lsp/useCppLsp';
import type { LspClientState } from '@/lib/lsp/LspClient';
import { useTheme } from '@/contexts/ThemeContext';

import type Language from '../../types/Language';
import * as Monaco from 'monaco-editor';
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import TypeScriptWorker from 'monaco-editor/language/typescript/ts.worker.js?worker';

import { useEffect, useRef, useState } from 'react';

self.MonacoEnvironment = {
  getWorker: (_, label) =>
    label === 'javascript' || label === 'typescript' ? new TypeScriptWorker() : new EditorWorker(),
};
loader.config({ monaco: Monaco });

type RightPanelProps = {
  selectedLanguageObject: Language | undefined;
  code: string;
  setCode: React.Dispatch<React.SetStateAction<string>>;
  defaultCode: string;
  handleSubmit: () => Promise<void>;
};

type LspBadgeStatus = 'off' | 'connecting' | 'initializing' | 'ready' | 'error';
type LspServiceTone = 'ready' | 'pending' | 'off' | 'error';

interface LspBadgeMeta {
  label: string;
  badgeClass: string;
  dotClass: string;
  proxyText: string;
  proxyTone: LspServiceTone;
  clangdText: string;
  clangdTone: LspServiceTone;
  hint: string;
}

const LSP_BADGE_META: Record<LspBadgeStatus, LspBadgeMeta> = {
  off: {
    label: 'clangd off',
    badgeClass: 'bg-muted text-muted-foreground hover:bg-elevated',
    dotClass: 'bg-muted-foreground',
    proxyText: 'Off',
    proxyTone: 'off',
    clangdText: 'Off',
    clangdTone: 'off',
    hint: 'Click to enable',
  },
  connecting: {
    label: 'clangd…',
    badgeClass: 'bg-warning/10 text-warning hover:bg-warning/15',
    dotClass: 'bg-warning animate-pulse',
    proxyText: 'Connecting…',
    proxyTone: 'pending',
    clangdText: 'Waiting',
    clangdTone: 'off',
    hint: 'Connecting to LSP proxy…',
  },
  initializing: {
    label: 'clangd…',
    badgeClass: 'bg-warning/10 text-warning hover:bg-warning/15',
    dotClass: 'bg-warning animate-pulse',
    proxyText: 'Connected',
    proxyTone: 'ready',
    clangdText: 'Initializing…',
    clangdTone: 'pending',
    hint: 'LSP proxy ready — initializing clangd…',
  },
  ready: {
    label: 'clangd',
    badgeClass: 'bg-primary/10 text-primary hover:bg-primary/15',
    dotClass: 'bg-primary',
    proxyText: 'Connected',
    proxyTone: 'ready',
    clangdText: 'Ready',
    clangdTone: 'ready',
    hint: 'clangd & LSP ready — click to disable',
  },
  error: {
    label: 'clangd error',
    badgeClass: 'bg-destructive/10 text-destructive hover:bg-destructive/15',
    dotClass: 'bg-destructive',
    proxyText: 'Unavailable',
    proxyTone: 'error',
    clangdText: 'Unavailable',
    clangdTone: 'error',
    hint: 'Click to turn off, click again to retry',
  },
};

const LSP_TONE_DOT_CLASSES: Record<LspServiceTone, string> = {
  off: 'bg-muted-foreground',
  pending: 'bg-warning animate-pulse',
  ready: 'bg-primary',
  error: 'bg-destructive',
};

const LSP_TONE_TEXT_CLASSES: Record<LspServiceTone, string> = {
  off: 'text-muted-foreground',
  pending: 'text-warning',
  ready: 'text-primary',
  error: 'text-destructive',
};

function getLspBadgeStatus(enabled: boolean, state: LspClientState | 'disabled'): LspBadgeStatus {
  if (!enabled) {
    return 'off';
  }
  switch (state) {
    case 'ready':
      return 'ready';
    case 'proxy_connected':
      return 'initializing';
    case 'error':
    case 'closed':
      return 'error';
    case 'connecting':
    case 'disabled':
      return 'connecting';
  }
}

export default function RightPanel({
  selectedLanguageObject,
  code,
  setCode,
  defaultCode,
  handleSubmit,
}: RightPanelProps) {
  const editorRef = useRef<Monaco.editor.IStandaloneCodeEditor | null>(null);
  const monacoRef = useRef<typeof Monaco | null>(null);
  // The editor registers its shortcut once, so it has to reach the current handler through a ref
  const handleSubmitRef = useRef(handleSubmit);
  const resetToastRef = useRef<{ dismiss: () => void } | null>(null);

  const languageId = selectedLanguageObject?.documentId;
  const isCpp = selectedLanguageObject?.codeName === 'cpp';
  const { theme } = useTheme();
  const { toast } = useToast();
  const [lspEnabled, setLspEnabled] = useState(false);
  const { lspState, attachLsp, detachLsp } = useCppLsp(isCpp && lspEnabled);
  const lspStatus = getLspBadgeStatus(lspEnabled, lspState);
  const lspMeta = LSP_BADGE_META[lspStatus];

  useEffect(() => {
    handleSubmitRef.current = handleSubmit;
  }, [handleSubmit]);

  useEffect(() => {
    if (isCpp && lspEnabled && editorRef.current && monacoRef.current) {
      void attachLsp(editorRef.current, monacoRef.current);
    } else {
      detachLsp();
    }
  }, [isCpp, lspEnabled, attachLsp, detachLsp]);

  // Undo must not write into another language or problem
  useEffect(() => {
    return () => {
      resetToastRef.current?.dismiss();
      resetToastRef.current = null;
    };
  }, [languageId]);

  const replaceCode = (nextCode: string) => {
    const editor = editorRef.current;
    const model = editor?.getModel();

    if (!editor || !model) {
      setCode(nextCode);
      return;
    }

    editor.pushUndoStop();
    editor.executeEdits('replace-code', [
      { range: model.getFullModelRange(), text: nextCode, forceMoveMarkers: true },
    ]);
    editor.pushUndoStop();
  };

  const handleReset = () => {
    if (code === defaultCode) {
      return;
    }

    const previousCode = code;
    replaceCode(defaultCode);

    resetToastRef.current?.dismiss();
    const resetToast = toast({
      title: 'Code reset',
      description: 'Restored starter template.',
      action: (
        <ToastAction
          altText="Undo code reset"
          onClick={() => {
            // The button can still be clicked while a dismissed message fades out
            if (resetToastRef.current === resetToast) {
              replaceCode(previousCode);
            }
          }}
        >
          Undo
        </ToastAction>
      ),
    });
    resetToastRef.current = resetToast;
  };

  return (
    <Card className="flex flex-col min-h-0">
      <div className="relative z-20 flex items-center gap-2 rounded-t-md border-b border-border bg-band px-4 py-2">
        <span className="text-xs font-medium text-muted-foreground">Editor</span>

        {isCpp && (
          <div className="relative group">
            <button
              type="button"
              onClick={() => setLspEnabled((prev) => !prev)}
              aria-pressed={lspEnabled}
              aria-describedby="clangd-lsp-tooltip"
              className={cn(
                'flex items-center gap-1.5 rounded px-2 py-0.5 text-xs font-medium transition-colors duration-140 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
                lspMeta.badgeClass,
              )}
            >
              <span className={cn('inline-block h-1.5 w-1.5 rounded-full', lspMeta.dotClass)} />
              <span>{lspMeta.label}</span>
            </button>

            <div
              id="clangd-lsp-tooltip"
              role="tooltip"
              className="pointer-events-none absolute left-0 top-full mt-1.5 z-50 w-56 rounded-md border border-border bg-popover p-2.5 text-xs text-popover-foreground shadow-md opacity-0 invisible translate-y-0.5 transition-all duration-140 group-hover:opacity-100 group-hover:visible group-hover:translate-y-0 group-focus-within:opacity-100 group-focus-within:visible group-focus-within:translate-y-0"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">LSP proxy</span>
                  <span
                    className={cn(
                      'inline-flex items-center gap-1.5 font-medium',
                      LSP_TONE_TEXT_CLASSES[lspMeta.proxyTone],
                    )}
                  >
                    <span
                      className={cn(
                        'inline-block h-1.5 w-1.5 rounded-full',
                        LSP_TONE_DOT_CLASSES[lspMeta.proxyTone],
                      )}
                    />
                    {lspMeta.proxyText}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">clangd</span>
                  <span
                    className={cn(
                      'inline-flex items-center gap-1.5 font-medium',
                      LSP_TONE_TEXT_CLASSES[lspMeta.clangdTone],
                    )}
                  >
                    <span
                      className={cn(
                        'inline-block h-1.5 w-1.5 rounded-full',
                        LSP_TONE_DOT_CLASSES[lspMeta.clangdTone],
                      )}
                    />
                    {lspMeta.clangdText}
                  </span>
                </div>
              </div>

              <div className="mt-2 border-t border-border pt-2 text-[11px] text-muted-foreground">
                {lspMeta.hint}
              </div>
            </div>
          </div>
        )}

        <div className="ml-auto flex items-center gap-3">
          <span className="hidden font-mono text-[11px] text-muted-foreground sm:inline">
            Ctrl+Enter to run
          </span>
          <button
            type="button"
            onClick={handleReset}
            title="Reset to the default code"
            className="flex items-center gap-1.5 rounded px-2 py-0.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            Reset
          </button>
        </div>
      </div>

      <div className="relative z-0 flex-1 min-h-0 overflow-hidden rounded-b-md">
        <Editor
          height="100%"
          language={getEditorLanguage(selectedLanguageObject?.codeName)}
          value={code}
          onChange={(value) => setCode(value ?? '')}
          theme={theme === 'dark' ? 'vs-dark' : 'vs'}
          options={{
            minimap: { enabled: false },
            fontSize: 13,
            lineNumbers: 'on',
            roundedSelection: false,
            scrollBeyondLastLine: false,
            automaticLayout: true,
            tabSize: 2,
            padding: { top: 12 },
          }}
          onMount={(editor, monaco) => {
            editorRef.current = editor;
            monacoRef.current = monaco;

            editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
              void handleSubmitRef.current();
            });

            if (isCpp && lspEnabled) {
              void attachLsp(editor, monaco);
            }
          }}
        />
      </div>
    </Card>
  );
}

function getEditorLanguage(codeName: string | undefined): string {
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
  };

  return languageMap[codeName] ?? 'plaintext';
}
