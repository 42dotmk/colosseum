import type { LspClientState } from '@/lib/lsp/LspClient';
import { cn } from '@/lib/utils';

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

type ClangdBadgeProps = {
  enabled: boolean;
  state: LspClientState | 'disabled';
  onToggle: () => void;
};

export default function ClangdBadge({ enabled, state, onToggle }: ClangdBadgeProps) {
  const meta = LSP_BADGE_META[getLspBadgeStatus(enabled, state)];

  return (
    <div className="relative group">
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={enabled}
        aria-describedby="clangd-lsp-tooltip"
        className={cn(
          'flex items-center gap-1.5 rounded px-2 py-0.5 text-xs font-medium transition-colors duration-140 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
          meta.badgeClass,
        )}
      >
        <span className={cn('inline-block h-1.5 w-1.5 rounded-full', meta.dotClass)} />
        <span>{meta.label}</span>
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
                LSP_TONE_TEXT_CLASSES[meta.proxyTone],
              )}
            >
              <span
                className={cn(
                  'inline-block h-1.5 w-1.5 rounded-full',
                  LSP_TONE_DOT_CLASSES[meta.proxyTone],
                )}
              />
              {meta.proxyText}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground">clangd</span>
            <span
              className={cn(
                'inline-flex items-center gap-1.5 font-medium',
                LSP_TONE_TEXT_CLASSES[meta.clangdTone],
              )}
            >
              <span
                className={cn(
                  'inline-block h-1.5 w-1.5 rounded-full',
                  LSP_TONE_DOT_CLASSES[meta.clangdTone],
                )}
              />
              {meta.clangdText}
            </span>
          </div>
        </div>

        <div className="mt-2 border-t border-border pt-2 text-[11px] text-muted-foreground">
          {meta.hint}
        </div>
      </div>
    </div>
  );
}
