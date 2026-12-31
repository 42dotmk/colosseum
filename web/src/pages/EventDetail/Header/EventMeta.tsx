import { formatDateRange } from '@/lib/time';

type EventMetaProps = {
  startDate: Date;
  endDate: Date;
  visibleProblemsLength: number;
};

export default function EventMeta({ startDate, endDate, visibleProblemsLength }: EventMetaProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground tabular-nums">
      <span>{formatDateRange(startDate, endDate, { withTime: true })}</span>
      <span aria-hidden="true">·</span>
      <span>
        {visibleProblemsLength} {visibleProblemsLength === 1 ? 'problem' : 'problems'}
      </span>
    </div>
  );
}
