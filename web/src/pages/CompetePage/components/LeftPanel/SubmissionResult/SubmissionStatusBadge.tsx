import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Loader2 } from 'lucide-react';

type SubmissionStatusBadgeProps = {
  judged: boolean;
  onRetry: (() => void) | undefined;
  executionsLength: number;
  passedCount: number;
  hasUnprocessed: boolean;
  hasQueueFailure: boolean;
};

export default function SubmissionStatusBadge({
  judged,
  onRetry,
  executionsLength,
  passedCount,
  hasUnprocessed,
  hasQueueFailure,
}: SubmissionStatusBadgeProps) {
  return (
    <>
      {hasUnprocessed ? (
        <Badge variant="secondary" className="gap-1 text-xs">
          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
          Running
        </Badge>
      ) : !judged || hasQueueFailure ? (
        <>
          {onRetry && (
            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={onRetry}>
              Retry
            </Button>
          )}
          <Badge variant="destructive" className="whitespace-nowrap text-xs">
            {judged ? 'Queue unavailable' : 'Not judged'}
          </Badge>
        </>
      ) : executionsLength === 0 ? null : (
        <Badge
          variant="outline"
          className={cn(
            'font-mono text-xs tabular-nums',
            passedCount === executionsLength
              ? 'border-success/50 text-success'
              : passedCount <= 0
                ? 'border-destructive/50 text-destructive'
                : 'border-warning/50 text-warning',
          )}
        >
          {passedCount}/{executionsLength}
        </Badge>
      )}
    </>
  );
}
