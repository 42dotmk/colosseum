import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { formatCountdown, getCountdownUrgency, type CountdownUrgency } from '@/lib/time';
import { cn } from '@/lib/utils';

const URGENCY_STYLES: Record<CountdownUrgency, { box: string; value: string; icon: string }> = {
  normal: {
    box: 'border-border bg-inset',
    value: 'text-foreground',
    icon: 'text-primary',
  },
  soon: {
    box: 'border-warning/40 bg-warning/10',
    value: 'text-warning',
    icon: 'text-warning',
  },
  critical: {
    box: 'border-destructive/40 bg-destructive/10',
    value: 'text-destructive',
    icon: 'text-destructive',
  },
  ended: {
    box: 'border-border bg-muted/60',
    value: 'text-muted-foreground',
    icon: 'text-muted-foreground',
  },
};

export default function TimeRemaining({
  endDate,
  variant,
}: {
  endDate: Date;
  variant: 'event-detail' | 'compete';
}) {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const interval = setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const label = formatCountdown({ target: endDate, now, includeSeconds: true });
  const urgency = getCountdownUrgency(endDate, now);
  const styles = URGENCY_STYLES[urgency];

  if (variant === 'compete') {
    return (
      <div
        title="Time remaining"
        className={cn(
          'inline-flex shrink-0 items-center gap-1.5 rounded border px-2.5 py-1 font-mono text-xs font-medium tabular-nums',
          styles.box,
          styles.value,
        )}
      >
        <Clock className={cn('h-3.5 w-3.5 shrink-0', styles.icon)} aria-hidden="true" />
        <span>{label}</span>
      </div>
    );
  }

  return (
    <div className={cn('shrink-0 rounded-md border px-4 py-2.5 text-right', styles.box)}>
      <div className="inline-flex items-center justify-end gap-1.5 text-xs text-muted-foreground">
        <Clock className={cn('h-3.5 w-3.5 shrink-0', styles.icon)} aria-hidden="true" />
        <span>Time remaining</span>
      </div>
      <div className={cn('mt-0.5 font-mono text-lg font-semibold tabular-nums', styles.value)}>
        {label}
      </div>
    </div>
  );
}
