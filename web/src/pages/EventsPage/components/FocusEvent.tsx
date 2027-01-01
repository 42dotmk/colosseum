import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { formatCountdown, getCountdownUrgency } from '@/lib/time';
import { cn } from '@/lib/utils';
import type { ContestEvent } from '../types';
import { ENDS_IN_URGENCY_CLASS } from '../urgency';
import EventMeta from './EventMeta';

type FocusEventProps = {
  event: ContestEvent;
  isActive: boolean;
  now: Date;
};

/** The contest that matters most now: the running one that ends first, or the next one. */
export default function FocusEvent({ event, isActive, now }: FocusEventProps) {
  const start = new Date(event.start);
  const end = new Date(event.end);

  return (
    <div className="mt-5 rounded-md border border-border border-l-[3px] border-l-primary bg-card p-5">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2.5">
            {isActive ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
                <span
                  className="colosseum-live-dot inline-flex h-2 w-2 rounded-full bg-primary"
                  aria-hidden="true"
                />
                Live now
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full border border-border bg-elevated px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                Next scheduled
              </span>
            )}
          </div>

          <h2 className="mt-2 text-lg font-semibold tracking-tight text-foreground">
            {event.title}
          </h2>

          <EventMeta event={event} isUpcoming={!isActive} />
        </div>

        <div className="flex flex-wrap items-center gap-3 md:shrink-0">
          <div className="rounded border border-border bg-inset px-3.5 py-2 text-right">
            <div className="text-xs text-muted-foreground">
              {isActive ? 'Ends in' : 'Starts in'}
            </div>
            <div
              className={cn(
                'font-mono text-base font-semibold tabular-nums',
                isActive ? ENDS_IN_URGENCY_CLASS[getCountdownUrgency(end, now)] : 'text-primary',
              )}
            >
              {formatCountdown({
                target: isActive ? end : start,
                now,
                expiredLabel: isActive ? 'Ended' : 'Started',
              })}
            </div>
          </div>

          <Button asChild size="sm">
            <Link to={`/event/${event.documentId}`}>
              {isActive ? 'Enter contest' : 'View schedule'}
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
