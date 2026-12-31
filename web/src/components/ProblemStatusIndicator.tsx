import { CheckCircle2, Circle, CircleDot, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

export type ProblemStatus = 'not_tried' | 'zero' | 'partial' | 'full';

const STATUS_META: Record<
  ProblemStatus,
  { icon: typeof Circle; className: string; label: string }
> = {
  full: {
    icon: CheckCircle2,
    className: 'text-success',
    label: 'Solved',
  },
  partial: {
    icon: CircleDot,
    className: 'text-warning',
    label: 'Partial score',
  },
  zero: {
    icon: XCircle,
    className: 'text-destructive',
    label: 'No points',
  },
  not_tried: {
    icon: Circle,
    className: 'text-muted-foreground/40',
    label: 'Not attempted',
  },
};

export function getProblemStatus({
  bestSubmission,
  solved,
}: {
  bestSubmission?: { score: number } | null;
  solved?: boolean;
}): ProblemStatus {
  if (solved) return 'full';
  if (!bestSubmission) return 'not_tried';
  return bestSubmission.score > 0 ? 'partial' : 'zero';
}

export function ProblemStatusIndicator({ status }: { status: ProblemStatus }) {
  const meta = STATUS_META[status];
  const Icon = meta.icon;

  return (
    <span className="inline-flex items-center justify-center" title={meta.label}>
      <Icon className={cn('h-4 w-4', meta.className)} aria-hidden="true" />
      <span className="sr-only">{meta.label}</span>
    </span>
  );
}
