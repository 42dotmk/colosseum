import type { CodeHelpState } from '@/lib/lsp/useCodeHelp';
import { cn } from '@/lib/utils';

const DETAILS: Record<CodeHelpState | 'off', { label: string; hint: string; dot: string }> = {
  off: {
    label: 'Code help off',
    hint: 'Click for suggestions and errors while you type',
    dot: 'bg-muted-foreground',
  },
  waiting: {
    label: 'Code help',
    hint: 'Starts when you click into the editor. Click here to turn it off',
    dot: 'bg-muted-foreground',
  },
  connecting: {
    label: 'Code help…',
    hint: 'Starting',
    dot: 'bg-warning animate-pulse',
  },
  ready: {
    label: 'Code help',
    hint: 'Suggestions and errors while you type. Click to turn it off',
    dot: 'bg-primary',
  },
  unavailable: {
    label: 'No code help',
    hint: 'Not available right now. Everything else works as usual',
    dot: 'bg-destructive',
  },
};

type CodeHelpToggleProps = {
  enabled: boolean;
  state: CodeHelpState;
  onToggle: () => void;
};

export default function CodeHelpToggle({ enabled, state, onToggle }: CodeHelpToggleProps) {
  const { label, hint, dot } = DETAILS[enabled ? state : 'off'];

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={enabled}
      title={hint}
      className="flex items-center gap-1.5 rounded px-2 py-0.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', dot)} />
      {label}
    </button>
  );
}
