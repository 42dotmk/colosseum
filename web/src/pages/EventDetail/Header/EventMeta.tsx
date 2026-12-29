type EventMetaProps = {
  startDate: Date;
  endDate: Date;
  visibleProblemsLength: number;
};

export default function EventMeta({ startDate, endDate, visibleProblemsLength }: EventMetaProps) {
  const isSameDay = startDate.toDateString() === endDate.toDateString();
  const isSameYear = startDate.getFullYear() === endDate.getFullYear();

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground tabular-nums">
      <span>
        {startDate.toLocaleDateString(undefined, {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
          ...(isSameYear ? {} : { year: 'numeric' }),
        })}
        {' · '}
        {startDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        {' – '}
        {!isSameDay &&
          endDate.toLocaleDateString(undefined, {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
            ...(isSameYear ? {} : { year: 'numeric' }),
          })}
        {' · '}
        {endDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
      </span>
      <span aria-hidden="true">·</span>
      <span>
        {visibleProblemsLength} {visibleProblemsLength === 1 ? 'problem' : 'problems'}
      </span>
    </div>
  );
}
