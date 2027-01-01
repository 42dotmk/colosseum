import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { formatCountdown, getCountdownUrgency } from '@/lib/time';
import { cn } from '@/lib/utils';
import type { ContestEvent } from '../types';
import { ENDS_IN_URGENCY_CLASS } from '../urgency';
import EventMeta from './EventMeta';

function EventLedgerRow({ event, now }: { event: ContestEvent; now: Date }) {
  const startDate = new Date(event.start);
  const endDate = new Date(event.end);
  const isActive = now >= startDate && now <= endDate;
  const isUpcoming = startDate > now;

  return (
    <Link
      to={`/event/${event.documentId}`}
      className="group block px-5 py-4 transition-colors duration-140 hover:bg-elevated focus-visible:bg-elevated focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-base font-semibold text-foreground transition-colors duration-140 group-hover:text-primary">
              {event.title}
            </h2>
            {isActive && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                <span
                  className="colosseum-live-dot inline-flex h-1.5 w-1.5 rounded-full bg-primary"
                  aria-hidden="true"
                />
                Live
              </span>
            )}
          </div>

          <EventMeta event={event} isUpcoming={isUpcoming} />

          {event.supportedLanguages && event.supportedLanguages.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {event.supportedLanguages.slice(0, 5).map((lang) => (
                <Badge
                  key={lang.documentId}
                  variant="outline"
                  className="h-5 rounded px-1.5 py-0 text-[11px] font-normal text-muted-foreground"
                >
                  {lang.name}
                </Badge>
              ))}
              {event.supportedLanguages.length > 5 && (
                <span className="font-mono text-xs text-muted-foreground">
                  +{event.supportedLanguages.length - 5}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-4 self-center">
          {isUpcoming && (
            <div className="text-right">
              <div className="text-xs text-muted-foreground">Starts in</div>
              <div className="font-mono text-sm font-medium tabular-nums text-primary">
                {formatCountdown({ target: startDate, now, expiredLabel: 'Started' })}
              </div>
            </div>
          )}
          {isActive && (
            <div className="text-right">
              <div className="text-xs text-muted-foreground">Ends in</div>
              <div
                className={cn(
                  'font-mono text-sm font-medium tabular-nums',
                  ENDS_IN_URGENCY_CLASS[getCountdownUrgency(endDate, now)],
                )}
              >
                {formatCountdown({ target: endDate, now, expiredLabel: 'Ended' })}
              </div>
            </div>
          )}
          <ChevronRight
            className="h-4 w-4 text-muted-foreground transition-colors duration-140 group-hover:text-primary"
            aria-hidden="true"
          />
        </div>
      </div>
    </Link>
  );
}

export default function EventLedger({ events, now }: { events: ContestEvent[]; now: Date }) {
  return (
    <div className="divide-y divide-border overflow-hidden rounded-md border border-border bg-card">
      {events.map((event) => (
        <EventLedgerRow key={event.documentId} event={event} now={now} />
      ))}
    </div>
  );
}
