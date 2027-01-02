import * as Monaco from 'monaco-editor';
import { LSP_URL } from '@/config';
import { LspClient } from './LspClient';
import type {
  CompletionItem,
  CompletionResult,
  Diagnostic,
  Hover,
  Markup,
  Range,
  Ready,
  SignatureHelp,
} from './lspTypes';

/** JavaScript and TypeScript are not here: Monaco has their help built in. */
export const CODE_HELP_LANGUAGES = ['c', 'cpp', 'csharp', 'go', 'java', 'python', 'rust', 'zig'];

const MARKER_OWNER = 'code-help';

const { CompletionItemKind, CompletionItemInsertTextRule } = Monaco.languages;

// In the order of the protocol, which counts from 1
const COMPLETION_KINDS = [
  CompletionItemKind.Text,
  CompletionItemKind.Method,
  CompletionItemKind.Function,
  CompletionItemKind.Constructor,
  CompletionItemKind.Field,
  CompletionItemKind.Variable,
  CompletionItemKind.Class,
  CompletionItemKind.Interface,
  CompletionItemKind.Module,
  CompletionItemKind.Property,
  CompletionItemKind.Unit,
  CompletionItemKind.Value,
  CompletionItemKind.Enum,
  CompletionItemKind.Keyword,
  CompletionItemKind.Snippet,
  CompletionItemKind.Color,
  CompletionItemKind.File,
  CompletionItemKind.Reference,
  CompletionItemKind.Folder,
  CompletionItemKind.EnumMember,
  CompletionItemKind.Constant,
  CompletionItemKind.Struct,
  CompletionItemKind.Event,
  CompletionItemKind.Operator,
  CompletionItemKind.TypeParameter,
];

const SEVERITIES = [
  Monaco.MarkerSeverity.Error,
  Monaco.MarkerSeverity.Warning,
  Monaco.MarkerSeverity.Info,
  Monaco.MarkerSeverity.Hint,
];

const toMarkdown = (markup: Markup): Monaco.IMarkdownString => {
  if (typeof markup === 'string') return { value: markup };
  return {
    value: markup.language ? `\`\`\`${markup.language}\n${markup.value}\n\`\`\`` : markup.value,
  };
};

/** The code around the solution that participants do not see, but that is judged with it */
export type GetHiddenCode = (code: string) => { prefix: string; suffix: string };

type Options = {
  editor: Monaco.editor.IStandaloneCodeEditor;
  /** The code name of the language */
  language: string;
  getHiddenCode: GetHiddenCode;
  onReady: () => void;
  onClose: () => void;
};

/** Connects the editor to a language server of its own. Returns a function that disconnects it. */
export const startCodeHelp = (options: Options): (() => void) => {
  const { editor, language, getHiddenCode, onReady, onClose } = options;
  const model = editor.getModel();
  if (!model) return () => undefined;

  let hiddenLines = 0;
  const disposables: Monaco.IDisposable[] = [];
  let version = 1;

  const getText = () => {
    const code = model.getValue();
    const { prefix, suffix } = getHiddenCode(code);
    hiddenLines = prefix.split('\n').length - 1;
    return `${prefix}${code}\n${suffix}`;
  };
  const toPosition = ({ lineNumber, column }: Monaco.Position) => ({
    line: lineNumber - 1 + hiddenLines,
    character: column - 1,
  });
  const toRange = ({ start, end }: Range): Monaco.IRange => ({
    startLineNumber: start.line + 1 - hiddenLines,
    startColumn: start.character + 1,
    endLineNumber: end.line + 1 - hiddenLines,
    endColumn: end.character + 1,
  });
  /** Null when there is no answer, or when the lines have moved in the meantime. */
  const ask = async <T>(method: string, uri: string, position: Monaco.Position) => {
    const askedWith = hiddenLines;
    const answer = await client.request<T>(method, {
      textDocument: { uri },
      position: toPosition(position),
    });
    return hiddenLines === askedWith ? answer : null;
  };
  const isVisible = ({ startLineNumber, endLineNumber }: Monaco.IRange) =>
    startLineNumber >= 1 && endLineNumber <= model.getLineCount();

  const dispose = () => {
    disposables.forEach((disposable) => disposable.dispose());
    if (!model.isDisposed()) Monaco.editor.setModelMarkers(model, MARKER_OWNER, []);
  };

  const showDiagnostics = (diagnostics: Diagnostic[]) => {
    if (model.isDisposed()) return;
    const markers = diagnostics.map(({ range, severity = 1, message }) => ({
      ...toRange(range),
      severity: SEVERITIES[severity - 1] ?? Monaco.MarkerSeverity.Info,
      message,
    }));
    const visible = markers.filter(isVisible);
    // A missing bracket is often only noticed in the hidden code below
    const isError = ({ severity }: Monaco.editor.IMarkerData) =>
      severity === Monaco.MarkerSeverity.Error;
    const below = markers.find(
      (marker) => isError(marker) && marker.endLineNumber > model.getLineCount(),
    );
    if (below && !visible.some(isError)) {
      const lastLine = model.getLineCount();
      visible.push({
        ...below,
        startLineNumber: lastLine,
        startColumn: 1,
        endLineNumber: lastLine,
        endColumn: model.getLineMaxColumn(lastLine),
      });
    }
    Monaco.editor.setModelMarkers(model, MARKER_OWNER, visible);
  };

  const toSuggestion = (
    item: CompletionItem,
    wordRange: Monaco.IRange,
  ): Monaco.languages.CompletionItem => {
    const edit = item.textEdit;
    const range = edit?.range ?? edit?.replace;
    return {
      label: item.label,
      kind: COMPLETION_KINDS[(item.kind ?? 1) - 1] ?? CompletionItemKind.Text,
      detail: item.detail,
      documentation: item.documentation && toMarkdown(item.documentation),
      insertText: edit?.newText ?? item.insertText ?? item.label,
      insertTextRules:
        item.insertTextFormat === 2 ? CompletionItemInsertTextRule.InsertAsSnippet : undefined,
      range: range ? toRange(range) : wordRange,
      filterText: item.filterText,
      sortText: item.sortText,
      additionalTextEdits: item.additionalTextEdits?.map((additional) => ({
        range: toRange(additional.range),
        text: additional.newText,
      })),
    };
  };

  const register = ({ uri, completionTriggers = [], signatureTriggers = [] }: Ready) => {
    const languageId = model.getLanguageId();

    client.notify('textDocument/didOpen', {
      textDocument: { uri, languageId: language, version, text: getText() },
    });
    disposables.push(
      model.onDidChangeContent(() => {
        version++;
        client.notify('textDocument/didChange', {
          textDocument: { uri, version },
          contentChanges: [{ text: getText() }],
        });
      }),
      Monaco.languages.registerCompletionItemProvider(languageId, {
        // Some servers also ask for a space, which opens the list all the time
        triggerCharacters: completionTriggers.filter((character) => character.trim()),
        provideCompletionItems: async (target, position) => {
          if (target !== model) return null;
          const result = await ask<CompletionResult>('textDocument/completion', uri, position);
          if (!result) return null;
          const { startColumn } = model.getWordUntilPosition(position);
          const wordRange = Monaco.Range.fromPositions(position).setStartPosition(
            position.lineNumber,
            startColumn,
          );
          const items = Array.isArray(result) ? result : result.items;
          return {
            suggestions: items
              .map((item) => toSuggestion(item, wordRange))
              // Without an import that belongs in the hidden code it would not work
              .filter(({ additionalTextEdits = [] }) =>
                additionalTextEdits.every(({ range }) => isVisible(Monaco.Range.lift(range))),
              ),
            incomplete: !Array.isArray(result) && result.isIncomplete,
          };
        },
      }),
      Monaco.languages.registerHoverProvider(languageId, {
        provideHover: async (target, position) => {
          if (target !== model) return null;
          const result = await ask<Hover>('textDocument/hover', uri, position);
          return (
            result && {
              contents: [result.contents].flat().map(toMarkdown),
              range: result.range && toRange(result.range),
            }
          );
        },
      }),
      Monaco.languages.registerSignatureHelpProvider(languageId, {
        signatureHelpTriggerCharacters: signatureTriggers,
        provideSignatureHelp: async (target, position) => {
          if (target !== model) return null;
          const result = await ask<SignatureHelp>('textDocument/signatureHelp', uri, position);
          if (!result?.signatures.length) return null;
          const signatures = result.signatures.map(({ label, documentation, parameters = [] }) => ({
            label,
            documentation: documentation && toMarkdown(documentation),
            parameters: parameters.map((parameter) => ({
              label: parameter.label,
              documentation: parameter.documentation && toMarkdown(parameter.documentation),
            })),
          }));
          return {
            value: {
              signatures,
              activeSignature: result.activeSignature ?? 0,
              activeParameter: result.activeParameter ?? 0,
            },
            dispose: () => undefined,
          };
        },
      }),
    );
  };

  // A browser cannot send headers with a WebSocket, so the session goes along as a second protocol
  const client = new LspClient(
    `${LSP_URL}?language=${language}`,
    ['colosseum', localStorage.getItem('jwt') ?? ''].filter(Boolean),
    {
      onMessage: (method, params) => {
        if (method === 'ready') {
          register(params as Ready);
          onReady();
        } else if (method === 'textDocument/publishDiagnostics') {
          showDiagnostics((params as { diagnostics: Diagnostic[] }).diagnostics);
        }
      },
      onClose: () => {
        dispose();
        onClose();
      },
    },
  );

  return () => {
    client.close();
    dispose();
  };
};
