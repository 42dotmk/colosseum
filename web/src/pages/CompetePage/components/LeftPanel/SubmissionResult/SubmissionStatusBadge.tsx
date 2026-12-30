import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { Loader2 } from 'lucide-react';

type SubmissionStatusBadgeProps = {
  executionsLength: number;
  passedCount: number;
  hasUnprocessed: boolean;
  hasQueueFailure: boolean;
};

export default function SubmissionStatusBadge({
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
      ) : hasQueueFailure ? (
        <Badge variant="destructive" className="text-xs">
          Queue unavailable
        </Badge>
      ) : (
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
