import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowLeft, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface PageSpinnerProps {
  label?: string;
  className?: string;
}

export function PageSpinner({ label = 'Loading…', className }: PageSpinnerProps) {
  return (
    <div
      role="status"
      aria-label={label}
      className={cn('flex items-center justify-center py-20', className)}
    >
      <div
        className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent"
        aria-hidden="true"
      />
      <span className="sr-only">{label}</span>
    </div>
  );
}

interface PageErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  backTo?: string;
  backLabel?: string;
}

export function PageErrorState({
  title = 'Unable to load content',
  message,
  onRetry,
  backTo,
  backLabel = 'Back',
}: PageErrorStateProps) {
  return (
    <div
      role="alert"
      className="rounded-md border border-destructive/30 bg-card px-6 py-10 text-center"
    >
      <AlertCircle className="mx-auto mb-3 h-7 w-7 text-destructive" aria-hidden="true" />
      <h2 className="text-base font-semibold text-foreground">{title}</h2>
      <p className="mx-auto mt-1 max-w-md text-sm text-destructive">{message}</p>
      {(onRetry ?? backTo) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          {onRetry && (
            <Button size="sm" onClick={onRetry}>
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Try again
            </Button>
          )}
          {backTo && (
            <Button asChild variant="outline" size="sm">
              <Link to={backTo}>
                <ArrowLeft className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                {backLabel}
              </Link>
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  actions?: ReactNode;
}

export function EmptyState({ icon, title, description, actions }: EmptyStateProps) {
  return (
    <div className="rounded-md border border-dashed border-border bg-card px-6 py-12 text-center">
      {icon}
      <p className="text-sm font-medium text-foreground">{title}</p>
      {description && (
        <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{description}</p>
      )}
      {actions && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">{actions}</div>
      )}
    </div>
  );
}

export function LedgerSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading list"
      className="divide-y divide-border overflow-hidden rounded-md border border-border bg-card"
    >
      <span className="sr-only">Loading…</span>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex items-center justify-between gap-4 px-5 py-4">
          <div className="min-w-0 flex-1 space-y-2.5">
            <div className="h-5 w-48 animate-pulse rounded bg-elevated" />
            <div className="flex gap-4">
              <div className="h-3.5 w-24 animate-pulse rounded bg-elevated" />
              <div className="h-3.5 w-16 animate-pulse rounded bg-elevated" />
              <div className="h-3.5 w-20 animate-pulse rounded bg-elevated" />
            </div>
          </div>
          <div className="h-8 w-20 animate-pulse rounded bg-elevated" />
        </div>
      ))}
    </div>
  );
}

export function TableSkeleton({ rows = 5, columns = 4 }: { rows?: number; columns?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading table"
      className="overflow-hidden rounded-md border border-border bg-card"
    >
      <span className="sr-only">Loading…</span>
      <div className="border-b border-border bg-band px-4 py-3">
        <div
          className="grid gap-4"
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: columns }, (_, index) => (
            <div key={index} className="h-3.5 w-20 animate-pulse rounded bg-elevated" />
          ))}
        </div>
      </div>
      <div className="divide-y divide-border">
        {Array.from({ length: rows }, (_, rowIndex) => (
          <div
            key={rowIndex}
            className="grid items-center gap-4 px-4 py-4"
            style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: columns }, (_, colIndex) => (
              <div
                key={colIndex}
                className={cn(
                  'h-4 animate-pulse rounded bg-elevated',
                  colIndex === 0 ? 'w-3/4' : 'w-1/2',
                )}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function CardListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading cards" className="grid gap-4">
      <span className="sr-only">Loading…</span>
      {Array.from({ length: rows }, (_, index) => (
        <div
          key={index}
          className="grid overflow-hidden rounded-md border border-border bg-card md:grid-cols-[220px_1fr]"
        >
          <div className="h-44 animate-pulse border-b border-border bg-inset md:h-full md:border-b-0 md:border-r" />
          <div className="space-y-3 p-6">
            <div className="h-6 w-2/3 animate-pulse rounded bg-elevated" />
            <div className="h-3.5 w-32 animate-pulse rounded bg-elevated" />
            <div className="space-y-2 pt-1">
              <div className="h-3.5 w-full animate-pulse rounded bg-elevated" />
              <div className="h-3.5 w-5/6 animate-pulse rounded bg-elevated" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
