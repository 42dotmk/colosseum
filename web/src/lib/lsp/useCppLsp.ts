import { useCallback, useEffect, useRef, useState } from 'react';
import type * as MonacoType from 'monaco-editor';
import { LSP_URL } from '../../config';
import { LspClient, type LspClientState } from './LspClient';
import {
  registerCompletion,
  registerHover,
  registerSignatureHelp,
  registerDiagnostics,
} from './monacoProviders';

const CPP_FILE_URI = 'file:///workspace/main.cpp';

export function useCppLsp(enabled: boolean) {
  const [lspState, setLspState] = useState<LspClientState | 'disabled'>('disabled');
  const clientRef = useRef<LspClient | null>(null);
  const disposablesRef = useRef<{ dispose(): void }[]>([]);
  const editorRef = useRef<MonacoType.editor.IStandaloneCodeEditor | null>(null);
  const monacoRef = useRef<typeof MonacoType | null>(null);
  const docVersionRef = useRef(1);
  const originalModelRef = useRef<MonacoType.editor.ITextModel | null>(null);
  const lspModelRef = useRef<MonacoType.editor.ITextModel | null>(null);

  const cleanup = useCallback(() => {
    for (const d of disposablesRef.current) {
      try {
        d.dispose();
      } catch {
        /* ignore */
      }
    }
    disposablesRef.current = [];

    const editor = editorRef.current;
    const monacoInstance = monacoRef.current;
    if (
      editor &&
      monacoInstance &&
      originalModelRef.current &&
      !originalModelRef.current.isDisposed()
    ) {
      const currentCode = editor.getValue();
      originalModelRef.current.setValue(currentCode);
      editor.setModel(originalModelRef.current);
    }
    originalModelRef.current = null;

    const client = clientRef.current;
    clientRef.current = null;
    if (client) {
      try {
        client.notify('exit');
      } catch {
        /* ignore */
      }
      client.dispose();
    }
  }, []);

  const teardown = useCallback(() => {
    cleanup();
    setLspState('disabled');
  }, [cleanup]);

  const connect = useCallback(
    async (editor: MonacoType.editor.IStandaloneCodeEditor, monacoInstance: typeof MonacoType) => {
      cleanup();

      editorRef.current = editor;
      monacoRef.current = monacoInstance;

      setLspState('connecting');
      const lsp = new LspClient(LSP_URL);
      clientRef.current = lsp;
      lsp.onStateChange((nextState) => {
        if (clientRef.current === lsp) {
          setLspState(nextState);
          // Closed while in use, for example after a long break: stop collecting changes for it
          if (nextState === 'closed' && disposablesRef.current.length > 0) {
            cleanup();
          }
        }
      });

      try {
        await lsp.waitForOpen();
        if (clientRef.current !== lsp) {
          return;
        }

        await lsp.request('initialize', {
          processId: null,
          rootUri: 'file:///workspace',
          capabilities: {
            textDocument: {
              synchronization: { dynamicRegistration: false, willSave: false, didSave: false },
              completion: {
                completionItem: {
                  snippetSupport: true,
                  documentationFormat: ['markdown', 'plaintext'],
                },
              },
              hover: { contentFormat: ['markdown', 'plaintext'] },
              signatureHelp: {},
              publishDiagnostics: { relatedInformation: true },
            },
          },
        });

        if (clientRef.current !== lsp) {
          return;
        }

        lsp.notify('initialized', {});
        lsp.markReady();

        const currentCode = editor.getValue();
        lsp.notify('textDocument/didOpen', {
          textDocument: {
            uri: CPP_FILE_URI,
            languageId: 'cpp',
            version: docVersionRef.current,
            text: currentCode,
          },
        });

        const changeDisposable = editor.onDidChangeModelContent(() => {
          docVersionRef.current++;
          lsp.notify('textDocument/didChange', {
            textDocument: { uri: CPP_FILE_URI, version: docVersionRef.current },
            contentChanges: [{ text: editor.getValue() }],
          });
        });
        disposablesRef.current.push(changeDisposable);

        const model = editor.getModel();
        if (model) {
          originalModelRef.current = model;

          const targetUri = monacoInstance.Uri.parse(CPP_FILE_URI);
          let lspModel = monacoInstance.editor.getModel(targetUri);
          if (!lspModel) {
            lspModel = monacoInstance.editor.createModel(model.getValue(), 'cpp', targetUri);
          } else {
            lspModel.setValue(model.getValue());
          }
          lspModelRef.current = lspModel;
          editor.setModel(lspModel);

          const activeModel = editor.getModel() ?? lspModel;

          const completionD = registerCompletion(monacoInstance, lsp, CPP_FILE_URI);
          const hoverD = registerHover(monacoInstance, lsp, CPP_FILE_URI);
          const sigD = registerSignatureHelp(monacoInstance, lsp, CPP_FILE_URI);
          const clearDiag = registerDiagnostics(monacoInstance, lsp, CPP_FILE_URI, activeModel);

          disposablesRef.current.push(completionD, hoverD, sigD, { dispose: clearDiag });
        }
      } catch (err) {
        console.error('[useCppLsp] Failed to initialize clangd:', err);
        if (clientRef.current === lsp) {
          cleanup();
          setLspState('error');
        }
      }
    },
    [cleanup],
  );

  const [prevEnabled, setPrevEnabled] = useState(enabled);
  if (prevEnabled !== enabled) {
    setPrevEnabled(enabled);
    if (!enabled) {
      setLspState('disabled');
    }
  }

  useEffect(() => {
    if (!enabled) {
      cleanup();
    }
  }, [enabled, cleanup]);

  useEffect(() => {
    return () => {
      cleanup();
    };
  }, [cleanup]);

  return {
    lspState,
    attachLsp: connect,
    detachLsp: teardown,
  };
}
