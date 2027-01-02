import { Card } from '@/components/ui/card';
import { ToastAction } from '@/components/ui/toast';
import { useToast } from '@/components/ui/use-toast';
import { Editor, loader } from '@monaco-editor/react';
import { RotateCcw } from 'lucide-react';
import { CODE_HELP_LANGUAGES } from '@/lib/lsp/codeHelp';
import { useCodeHelp } from '@/lib/lsp/useCodeHelp';
import { useTheme } from '@/contexts/ThemeContext';

import { getEditorLanguage } from '../../editorLanguage';
import type Language from '../../types/Language';
import type { Scaffold } from '../../starterTemplates';
import CodeHelpToggle from './CodeHelpToggle';
import * as Monaco from 'monaco-editor';
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import TypeScriptWorker from 'monaco-editor/language/typescript/ts.worker.js?worker';

import { useEffect, useRef, useState } from 'react';

self.MonacoEnvironment = {
  getWorker: (_, label) =>
    label === 'javascript' || label === 'typescript' ? new TypeScriptWorker() : new EditorWorker(),
};
loader.config({ monaco: Monaco });

// Tab indents in the editor. This shortcut of Monaco switches it to moving on, as everywhere else on the page
const LEAVE_EDITOR_KEYS = navigator.userAgent.includes('Mac') ? 'Ctrl+Shift+M' : 'Ctrl+M';

const CODE_HELP_KEY = 'code-help';

type RightPanelProps = {
  selectedLanguageObject: Language | undefined;
  code: string;
  setCode: React.Dispatch<React.SetStateAction<string>>;
  scaffold: Scaffold;
  handleSubmit: () => Promise<void>;
};

export default function RightPanel({
  selectedLanguageObject,
  code,
  setCode,
  scaffold,
  handleSubmit,
}: RightPanelProps) {
  const [editor, setEditor] = useState<Monaco.editor.IStandaloneCodeEditor | null>(null);
  // The editor registers its shortcut once, so it has to reach the current handler through a ref
  const handleSubmitRef = useRef(handleSubmit);
  const resetToastRef = useRef<{ dismiss: () => void } | null>(null);

  const languageId = selectedLanguageObject?.documentId;
  const defaultCode = scaffold.visible;
  const { theme } = useTheme();
  const { toast } = useToast();

  const codeHelpLanguage = CODE_HELP_LANGUAGES.find(
    (codeName) => codeName === selectedLanguageObject?.codeName,
  );
  const [codeHelpEnabled, setCodeHelpEnabled] = useState(
    () => localStorage.getItem(CODE_HELP_KEY) !== 'off',
  );
  const codeHelpState = useCodeHelp(
    editor,
    codeHelpEnabled ? codeHelpLanguage : undefined,
    scaffold.getHiddenCode,
  );
  const toggleCodeHelp = () => {
    localStorage.setItem(CODE_HELP_KEY, codeHelpEnabled ? 'off' : 'on');
    setCodeHelpEnabled(!codeHelpEnabled);
  };

  useEffect(() => {
    handleSubmitRef.current = handleSubmit;
  }, [handleSubmit]);

  // Undo must not write into another language or problem
  useEffect(() => {
    return () => {
      resetToastRef.current?.dismiss();
      resetToastRef.current = null;
    };
  }, [languageId]);

  const replaceCode = (nextCode: string) => {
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
      <div className="relative z-20 flex flex-wrap items-center gap-2 rounded-t-md border-b border-border bg-band px-4 py-2">
        <span className="text-xs font-medium text-muted-foreground">Editor</span>

        {codeHelpLanguage && (
          <CodeHelpToggle
            enabled={codeHelpEnabled}
            state={codeHelpState}
            onToggle={toggleCodeHelp}
          />
        )}

        <div className="ml-auto flex items-center gap-3">
          <span className="hidden font-mono text-[11px] text-muted-foreground sm:inline lg:hidden xl:inline">
            Ctrl+Enter to run
          </span>
          <span className="font-mono text-[11px] text-muted-foreground pointer-coarse:hidden">
            {LEAVE_EDITOR_KEYS}, Tab to leave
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
            ariaLabel: `Code editor. Press ${LEAVE_EDITOR_KEYS}, then Tab to leave it.`,
            minimap: { enabled: false },
            fontSize: 13,
            lineNumbers: 'on',
            roundedSelection: false,
            scrollBeyondLastLine: false,
            automaticLayout: true,
            tabSize: 2,
            padding: { top: 12 },
          }}
          onMount={(mounted, monaco) => {
            setEditor(mounted);
            mounted.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
              void handleSubmitRef.current();
            });
          }}
        />
      </div>
    </Card>
  );
}
