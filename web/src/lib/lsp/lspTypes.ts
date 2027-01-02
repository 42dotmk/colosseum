// The parts of the Language Server Protocol the editor uses

export interface Position {
  line: number;
  character: number;
}

export interface Range {
  start: Position;
  end: Position;
}

export type Markup = string | { value: string; language?: string };

export interface TextEdit {
  newText: string;
  range?: Range;
  replace?: Range;
}

export interface CompletionItem {
  label: string;
  kind?: number;
  detail?: string;
  documentation?: Markup;
  insertText?: string;
  /** 2: a snippet with places to fill in */
  insertTextFormat?: number;
  filterText?: string;
  sortText?: string;
  textEdit?: TextEdit;
  additionalTextEdits?: (TextEdit & { range: Range })[];
}

export type CompletionResult =
  CompletionItem[] | { isIncomplete: boolean; items: CompletionItem[] };

export interface Hover {
  contents: Markup | Markup[];
  range?: Range;
}

export interface Diagnostic {
  range: Range;
  /** 1: error, 2: warning, 3: information, 4: hint */
  severity?: number;
  message: string;
}

export interface SignatureHelp {
  signatures: {
    label: string;
    documentation?: Markup;
    parameters?: { label: string | [number, number]; documentation?: Markup }[];
  }[];
  activeSignature?: number;
  activeParameter?: number;
}

/** What `lsp-proxy` sends once the language server has started */
export interface Ready {
  uri: string;
  completionTriggers?: string[];
  signatureTriggers?: string[];
}
