import { Calendar, Clock } from 'lucide-react';
import { formatDateRange, formatDuration } from '@/lib/time';
import type { ContestEvent } from '../types';

function ProblemCountMeta({ count, isUpcoming }: { count: number; isUpcoming: boolean }) {
  if (isUpcoming && count === 0) {
    return <span>Problems unlock at start</span>;
  }

  return (
    <span className="inline-flex items-center gap-1">
      <span className="font-mono tabular-nums">{count}</span>
      <span>{count === 1 ? 'problem' : 'problems'}</span>
    </span>
  );
}

/** When a contest is, how long it takes and how many problems it has. */
export default function EventMeta({
  event,
  isUpcoming,
}: {
  event: ContestEvent;
  isUpcoming: boolean;
}) {
  const start = new Date(event.start);
  const end = new Date(event.end);

  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
      <span className="inline-flex items-center gap-1.5">
        <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{formatDateRange(start, end)}</span>
      </span>
      <span className="inline-flex items-center gap-1.5">
        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="font-mono tabular-nums">{formatDuration(start, end)}</span>
      </span>
      <ProblemCountMeta count={event.problems?.length ?? 0} isUpcoming={isUpcoming} />
    </div>
  );
}
