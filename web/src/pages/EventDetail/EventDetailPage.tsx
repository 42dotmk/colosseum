import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { PageBand, PageContainer } from '@/components/PageBand';
import { PageErrorState, TableSkeleton } from '@/components/PageState';
import { REST_URL } from '@/config';
import { useToast } from '@/components/ui/use-toast';
import { Event, RegistrationStatus } from './types';
import EventDetailHeader from './Header/Header';
import EventDetailTabs from './Tabs/EventDetailTabs';
import { readJson, unwrapData } from '@/lib/http';

export default function EventDetailPage() {
  const { eventId } = useParams();
  const { toast } = useToast();
  const [event, setEvent] = useState<Event | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [isRegistering, setIsRegistering] = useState(false);

  const [registrationStatus, setRegistrationStatus] = useState<RegistrationStatus | null>(null);
  const [registrationLoading, setRegistrationLoading] = useState(false);
  const [registrationError, setRegistrationError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const retryEvent = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadKey((prev) => prev + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const fetchEvent = async () => {
      try {
        const token = localStorage.getItem('jwt');
        const response = await fetch(`${REST_URL}/events/${eventId}?populate=*`, {
          headers: {
            Authorization: token ? `Bearer ${token}` : '',
          },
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
      setRegistrationLoading(true);
      setRegistrationError(null);

      try {
        const token = localStorage.getItem('jwt');
        const response = await fetch(`${REST_URL}/events/${eventId}/registration-status`, {
          headers: {
            Authorization: token ? `Bearer ${token}` : '',
          },
        });

        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }

        const data = await readJson<RegistrationStatus>(response);
        if (!cancelled) {
          setRegistrationStatus(data);
        }
      } catch (err) {
        console.error('Failed to load registration status:', err);
        if (!cancelled) {
          setRegistrationError('Could not load registration status');
        }
      } finally {
        if (!cancelled) {
          setRegistrationLoading(false);
        }
      }
    };

    void fetchRegistrationStatus();
    return () => {
      cancelled = true;
    };
  }, [eventId, reloadKey]);

  const handleRegister = async () => {
    if (!eventId || !registrationStatus?.canRegister) {
      return;
    }

    setIsRegistering(true);

    try {
      const token = localStorage.getItem('jwt');
      const response = await fetch(`${REST_URL}/events/${eventId}/register`, {
        method: 'POST',
        headers: {
          Authorization: token ? `Bearer ${token}` : '',
        },
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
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
        description: 'Could not register for this event. Please try again.',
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

  if (error || !event) {
    return (
      <PageContainer>
        <PageErrorState
          message={error ?? 'Failed to load event.'}
          onRetry={retryEvent}
          backTo="/"
          backLabel="Back to contests"
        />
      </PageContainer>
    );
  }

  const startDate = new Date(event.start);
  const endDate = new Date(event.end);
  const now = new Date();
  const isActive = now >= startDate && now <= endDate;
  const isUpcoming = startDate > now;
  const isEnded = endDate < now;
  const problems = event.problems ?? [];
  const visibleProblems = isUpcoming ? [] : problems;
  const isViewOnlyEvent = isEnded;
  const isRegisteredForEvent = registrationStatus?.isRegistered ?? false;

  return (
    <>
      <PageBand>
        <EventDetailHeader
          registrationLoading={registrationLoading}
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
          isRegisteredForEvent={isRegisteredForEvent}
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
