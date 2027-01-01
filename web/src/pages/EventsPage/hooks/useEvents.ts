import { useCallback, useEffect, useState } from 'react';
import { REST_URL } from '@/config';
import { authHeaders, fetchAllPages } from '@/lib/http';
import type { ContestEvent } from '../types';

/** All contests, and the time, which moves on twice a minute. */
export const useEvents = () => {
  const [events, setEvents] = useState<ContestEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadedAt, setLoadedAt] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const [now, setNow] = useState<Date>(() => new Date());

  const retry = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadKey((prev) => prev + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const requestedAt = Date.now();
    const fetchEvents = async () => {
      try {
        const headers = authHeaders();
        const data = await fetchAllPages<ContestEvent>(`${REST_URL}/events?populate=*`, {
          headers,
        });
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

  return { events, now, loading, error, retry };
};
