import { Badge } from '@/components/ui/badge';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';

type ExecutionStatusIconProps = {
  isRunning: boolean;
  isPassed: boolean;
  isFailed: boolean;
};

export default function ExecutionStatusIcon({
  isRunning,
  isPassed,
  isFailed,
}: ExecutionStatusIconProps) {
  return (
    <>
      {isRunning && (
        <Badge variant="secondary" className="h-5 gap-1 text-xs">
          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
          <span className="sr-only">Running</span>
        </Badge>
      )}

      {isPassed && (
        <span className="inline-flex items-center" title="Passed">
          <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
          <span className="sr-only">Passed</span>
        </span>
      )}

      {isFailed && (
        <span className="inline-flex items-center" title="Failed">
          <XCircle className="h-4 w-4 text-destructive" aria-hidden="true" />
          <span className="sr-only">Failed</span>
        </span>
      )}
    </>
  );
}
