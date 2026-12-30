import { useState, useEffect, useCallback, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, ChevronRight, Clock } from 'lucide-react';
import { PageBand, PageContainer } from '@/components/PageBand';
import { LedgerSkeleton, PageErrorState } from '@/components/PageState';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { REST_URL } from '@/config';
import { fetchAllPages } from '@/lib/http';
import {
  formatCountdown,
  formatDuration,
  getCountdownUrgency,
  type CountdownUrgency,
} from '@/lib/time';
import { cn } from '@/lib/utils';
import type { Language } from '@/types';

interface Event {
  documentId: string;
  title: string;
  description: string;
  start: string;
  end: string;
  slug: string;
  problems?: unknown[];
  supportedLanguages?: Language[];
  publishedAt: string;
}

const ENDS_IN_URGENCY_CLASS: Record<CountdownUrgency, string> = {
  normal: 'text-foreground',
  soon: 'text-warning',
  critical: 'text-destructive',
  ended: 'text-muted-foreground',
};

function formatEventDate(date: Date): string {
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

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

interface EmptyStateProps {
  title: string;
  description: string;
  actions: ReactNode;
}

function EmptyState({ title, description, actions }: EmptyStateProps) {
  return (
    <div className="rounded-md border border-dashed border-border bg-card px-6 py-12 text-center">
      <p className="text-sm font-medium text-foreground">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{description}</p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">{actions}</div>
    </div>
  );
}

function EventLedgerRow({ event, now }: { event: Event; now: Date }) {
  const startDate = new Date(event.start);
  const endDate = new Date(event.end);
  const isActive = now >= startDate && now <= endDate;
  const isUpcoming = startDate > now;
  const problemCount = event.problems?.length ?? 0;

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

          <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{formatEventDate(startDate)}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="font-mono tabular-nums">{formatDuration(startDate, endDate)}</span>
            </span>
            <ProblemCountMeta count={problemCount} isUpcoming={isUpcoming} />
          </div>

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

function EventLedger({ events, now }: { events: Event[]; now: Date }) {
  return (
    <div className="divide-y divide-border overflow-hidden rounded-md border border-border bg-card">
      {events.map((event) => (
        <EventLedgerRow key={event.documentId} event={event} now={now} />
      ))}
    </div>
  );
}

export default function EventsPage() {
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('active');
  const [loadedAt, setLoadedAt] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const [now, setNow] = useState<Date>(() => new Date());

  const retryEvents = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadKey((prev) => prev + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const requestedAt = Date.now();
    const fetchEvents = async () => {
      try {
        const token = localStorage.getItem('jwt');
        const headers = { Authorization: token ? `Bearer ${token}` : '' };
        const data = await fetchAllPages<Event>(`${REST_URL}/events?populate=*`, { headers });
        if (!cancelled) {
          setEvents(data);
          setLoadedAt(requestedAt);
        }
      } catch (err) {
        console.error('Failed to load events:', err);
        if (!cancelled) {
          setError('Failed to load events');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };
    void fetchEvents();
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const next = new Date();
      // The server only sends the problems of a contest once it has started
      const hasStarted = events.some(({ start }) => {
        const startsAt = new Date(start).getTime();
        return startsAt > loadedAt && startsAt <= next.getTime();
      });
      if (hasStarted) {
        setReloadKey((prev) => prev + 1);
      }
      setNow(next);
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [events, loadedAt]);

  if (loading) {
    return (
      <>
        <PageBand>
          <div>
            <h1 className="text-balance text-2xl font-semibold tracking-tight text-foreground">
              Contests
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Timed rounds, live standings, and archived competition sets.
            </p>
          </div>
        </PageBand>
        <PageContainer>
          <LedgerSkeleton rows={4} />
        </PageContainer>
      </>
    );
  }

  // A failed refresh in the background keeps the list that is already shown
  if (error && events.length === 0) {
    return (
      <PageContainer>
        <PageErrorState message={error} onRetry={retryEvents} />
      </PageContainer>
    );
  }
  const activeEvents = events
    .filter((e) => {
      const start = new Date(e.start);
      const end = new Date(e.end);
      return now >= start && now <= end;
    })
    .sort((a, b) => new Date(a.end).getTime() - new Date(b.end).getTime());

  const upcomingEvents = events
    .filter((e) => new Date(e.start) > now)
    .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());

  const pastEvents = events
    .filter((e) => new Date(e.end) < now)
    .sort((a, b) => new Date(b.end).getTime() - new Date(a.end).getTime());

  const focusEvent = activeEvents[0] ?? upcomingEvents[0] ?? null;
  const isFocusActive = activeEvents.length > 0;
  const focusStartDate = focusEvent ? new Date(focusEvent.start) : null;
  const focusEndDate = focusEvent ? new Date(focusEvent.end) : null;
  const focusProblemCount = focusEvent?.problems?.length ?? 0;

  return (
    <>
      <PageBand>
        <div>
          <h1 className="text-balance text-2xl font-semibold tracking-tight text-foreground">
            Contests
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Timed rounds, live standings, and archived competition sets.
          </p>
        </div>

        {focusEvent && focusStartDate && focusEndDate && (
          <div className="mt-5 rounded-md border border-border border-l-[3px] border-l-primary bg-card p-5">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  {isFocusActive ? (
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
                  {focusEvent.title}
                </h2>

                <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{formatEventDate(focusStartDate)}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="font-mono tabular-nums">
                      {formatDuration(focusStartDate, focusEndDate)}
                    </span>
                  </span>
                  <ProblemCountMeta count={focusProblemCount} isUpcoming={!isFocusActive} />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 md:shrink-0">
                <div className="rounded border border-border bg-inset px-3.5 py-2 text-right">
                  <div className="text-xs text-muted-foreground">
                    {isFocusActive ? 'Ends in' : 'Starts in'}
                  </div>
                  <div
                    className={cn(
                      'font-mono text-base font-semibold tabular-nums',
                      isFocusActive
                        ? ENDS_IN_URGENCY_CLASS[getCountdownUrgency(focusEndDate, now)]
                        : 'text-primary',
                    )}
                  >
                    {formatCountdown({
                      target: isFocusActive ? focusEndDate : focusStartDate,
                      now,
                      expiredLabel: isFocusActive ? 'Ended' : 'Started',
                    })}
                  </div>
                </div>

                <Button asChild size="sm">
                  <Link to={`/event/${focusEvent.documentId}`}>
                    {isFocusActive ? 'Enter contest' : 'View schedule'}
                  </Link>
                </Button>
              </div>
            </div>
          </div>
        )}
      </PageBand>

      <PageContainer>
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="mb-6">
            <TabsTrigger value="active" className="gap-2">
              Active
              <span className="rounded bg-elevated px-1.5 py-0.5 font-mono text-xs tabular-nums text-muted-foreground">
                {activeEvents.length}
              </span>
            </TabsTrigger>
            <TabsTrigger value="upcoming" className="gap-2">
              Upcoming
              <span className="rounded bg-elevated px-1.5 py-0.5 font-mono text-xs tabular-nums text-muted-foreground">
                {upcomingEvents.length}
              </span>
            </TabsTrigger>
            <TabsTrigger value="past" className="gap-2">
              Past
              <span className="rounded bg-elevated px-1.5 py-0.5 font-mono text-xs tabular-nums text-muted-foreground">
                {pastEvents.length}
              </span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="active" className="mt-0">
            {activeEvents.length === 0 ? (
              <EmptyState
                title="No live contest is running right now"
                description="Review the upcoming schedule or practice archived contest problems in training mode."
                actions={
                  <>
                    {upcomingEvents.length > 0 && (
                      <Button size="sm" onClick={() => setActiveTab('upcoming')}>
                        View {upcomingEvents.length} upcoming
                      </Button>
                    )}
                    <Button
                      asChild
                      variant={upcomingEvents.length > 0 ? 'outline' : 'default'}
                      size="sm"
                    >
                      <Link to="/training">Open Training</Link>
                    </Button>
                  </>
                }
              />
            ) : (
              <EventLedger events={activeEvents} now={now} />
            )}
          </TabsContent>

          <TabsContent value="upcoming" className="mt-0">
            {upcomingEvents.length === 0 ? (
              <EmptyState
                title="No upcoming contests scheduled"
                description="Practice on archived contest problems while new rounds are being scheduled."
                actions={
                  <>
                    {activeEvents.length > 0 && (
                      <Button variant="outline" size="sm" onClick={() => setActiveTab('active')}>
                        View Active
                      </Button>
                    )}
                    <Button asChild size="sm">
                      <Link to="/training">Open Training</Link>
                    </Button>
                  </>
                }
              />
            ) : (
              <EventLedger events={upcomingEvents} now={now} />
            )}
          </TabsContent>

          <TabsContent value="past" className="mt-0">
            {pastEvents.length === 0 ? (
              <EmptyState
                title="No past contests yet"
                description="Completed contests and their archived problems will appear here."
                actions={
                  <>
                    {activeEvents.length > 0 && (
                      <Button variant="outline" size="sm" onClick={() => setActiveTab('active')}>
                        View Active
                      </Button>
                    )}
                    {activeEvents.length === 0 && upcomingEvents.length > 0 && (
                      <Button variant="outline" size="sm" onClick={() => setActiveTab('upcoming')}>
                        View {upcomingEvents.length} upcoming
                      </Button>
                    )}
                    <Button asChild size="sm">
                      <Link to="/training">Open Training</Link>
                    </Button>
                  </>
                }
              />
            ) : (
              <EventLedger events={pastEvents} now={now} />
            )}
          </TabsContent>
        </Tabs>
      </PageContainer>
    </>
  );
}
