import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { PageBand, PageContainer } from '@/components/PageBand';
import { PageErrorState, TableSkeleton } from '@/components/PageState';
import { REST_URL } from '@/config';
import { useToast } from '@/components/ui/use-toast';
import { Event, RegistrationStatus } from './types';
import EventDetailHeader from './Header/Header';
import EventDetailTabs from './Tabs/EventDetailTabs';
import { authHeaders, readJson, readJsonOr, unwrapData } from '@/lib/http';

/** How often the page checks whether the contest has started or ended. */
const CHECK_INTERVAL_MS = 10_000;

export default function EventDetailPage() {
  const { eventId } = useParams();
  const { toast } = useToast();
  const [event, setEvent] = useState<Event | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [isRegistering, setIsRegistering] = useState(false);

  const [registrationStatus, setRegistrationStatus] = useState<RegistrationStatus | null>(null);
  const [registrationError, setRegistrationError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [now, setNow] = useState(() => new Date());

  const retry = useCallback(() => {
    setLoading(true);
    setError(null);
    setRegistrationError(null);
    setReloadKey((prev) => prev + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const fetchEvent = async () => {
      try {
        const response = await fetch(`${REST_URL}/events/${eventId}?populate=*`, {
          headers: authHeaders(),
        });

        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }

        const data = await readJson<{ data?: Event } | Event>(response);
        if (!cancelled) {
          setEvent(unwrapData(data));
        }
      } catch (err) {
        console.error('Failed to load event:', err);
        if (!cancelled) {
          setError('Failed to load event');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };
    void fetchEvent();
    return () => {
      cancelled = true;
    };
  }, [eventId, reloadKey]);

  useEffect(() => {
    if (!eventId) {
      return;
    }

    let cancelled = false;
    const fetchRegistrationStatus = async () => {
      try {
        const response = await fetch(`${REST_URL}/events/${eventId}/registration-status`, {
          headers: authHeaders(),
        });

        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }

        const data = await readJson<RegistrationStatus>(response);
        if (!cancelled) {
          setRegistrationStatus(data);
          setRegistrationError(null);
        }
      } catch (err) {
        console.error('Failed to load registration status:', err);
        if (!cancelled) {
          setRegistrationError('Could not load registration status');
        }
      }
    };

    void fetchRegistrationStatus();
    return () => {
      cancelled = true;
    };
  }, [eventId, reloadKey]);

  useEffect(() => {
    if (!event) return;

    const start = new Date(event.start);
    const end = new Date(event.end);
    let previous = new Date();
    const timer = window.setInterval(() => {
      const next = new Date();
      const isReached = (date: Date) => date > previous && date <= next;
      // The server sends the problems once the contest has started by its own clock, which may be behind this one
      const isWaitingForProblems = start <= next && end > next && !event.problems?.length;
      if (isReached(start) || isReached(end) || isWaitingForProblems) {
        setReloadKey((prev) => prev + 1);
      }
      previous = next;
      setNow(next);
    }, CHECK_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [event]);

  const handleRegister = async () => {
    if (!eventId || !registrationStatus?.canRegister) {
      return;
    }

    setIsRegistering(true);

    try {
      const response = await fetch(`${REST_URL}/events/${eventId}/register`, {
        method: 'POST',
        headers: authHeaders(),
      });

      if (!response.ok) {
        const body = await readJsonOr<{ error?: { message?: string } }>(response, {});
        throw new Error(body.error?.message ?? 'Please try again.');
      }

      setRegistrationStatus((prev) =>
        prev
          ? {
              ...prev,
              isRegistered: true,
              canRegister: false,
            }
          : prev,
      );

      toast({
        title: 'Registered',
        description: 'You are now registered for this event.',
      });
    } catch (err) {
      console.error('Failed to register for event:', err);
      toast({
        title: 'Registration failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setIsRegistering(false);
    }
  };

  if (loading) {
    return (
      <PageContainer>
        <TableSkeleton rows={4} columns={4} />
      </PageContainer>
    );
  }

  // A failed refresh in the background keeps the page that is already shown
  if (!event) {
    return (
      <PageContainer>
        <PageErrorState
          message={error ?? 'Failed to load event.'}
          onRetry={retry}
          backTo="/"
          backLabel="Back to contests"
        />
      </PageContainer>
    );
  }

  const startDate = new Date(event.start);
  const endDate = new Date(event.end);
  const isActive = now >= startDate && now <= endDate;
  const isUpcoming = startDate > now;
  const isEnded = endDate < now;
  const problems = event.problems ?? [];
  const visibleProblems = isUpcoming ? [] : problems;
  const isViewOnlyEvent = isEnded;

  return (
    <>
      <PageBand>
        <EventDetailHeader
          registrationError={registrationError}
          registrationStatus={registrationStatus}
          handleRegister={handleRegister}
          isRegistering={isRegistering}
          startDate={startDate}
          endDate={endDate}
          visibleProblemsLength={visibleProblems.length}
          isActive={isActive}
          isEnded={isEnded}
          isUpcoming={isUpcoming}
          title={event.title}
        />
      </PageBand>

      <PageContainer>
        <EventDetailTabs
          eventId={eventId}
          registrationStatus={registrationStatus}
          registrationError={registrationError}
          onRetry={retry}
          supportedLanguages={event.supportedLanguages}
          description={event.description}
          visibleProblems={visibleProblems}
          isViewOnlyEvent={isViewOnlyEvent}
          isUpcoming={isUpcoming}
          isEnded={isEnded}
        />
      </PageContainer>
    </>
  );
}
