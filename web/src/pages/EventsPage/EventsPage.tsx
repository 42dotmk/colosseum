import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PageBand, PageContainer, PageTitle } from '@/components/PageBand';
import { EmptyState, LedgerSkeleton, PageErrorState } from '@/components/PageState';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import EventLedger from './components/EventLedger';
import FocusEvent from './components/FocusEvent';
import { useEvents } from './hooks/useEvents';

export default function EventsPage() {
  const { events, now, loading, error, retry } = useEvents();
  const [activeTab, setActiveTab] = useState('active');

  if (loading) {
    return (
      <>
        <PageBand>
          <PageTitle
            title="Contests"
            description="Timed rounds, live standings, and archived competition sets."
          />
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
        <PageErrorState message={error} onRetry={retry} />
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

  return (
    <>
      <PageBand>
        <PageTitle
          title="Contests"
          description="Timed rounds, live standings, and archived competition sets."
        />

        {focusEvent && (
          <FocusEvent event={focusEvent} isActive={activeEvents.length > 0} now={now} />
        )}
      </PageBand>

      <PageContainer>
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="mb-6">
            {[
              { value: 'active', label: 'Active', count: activeEvents.length },
              { value: 'upcoming', label: 'Upcoming', count: upcomingEvents.length },
              { value: 'past', label: 'Past', count: pastEvents.length },
            ].map(({ value, label, count }) => (
              <TabsTrigger key={value} value={value} className="gap-2">
                {label}
                <span className="rounded bg-elevated px-1.5 py-0.5 font-mono text-xs tabular-nums text-muted-foreground">
                  {count}
                </span>
              </TabsTrigger>
            ))}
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
