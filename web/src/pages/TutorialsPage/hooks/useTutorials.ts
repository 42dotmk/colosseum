import { useCallback, useEffect, useState } from 'react';
import type { TutorialListItem } from '../types/TutorialListItem';
import { REST_URL } from '@/config';
import { authHeaders, fetchAllPages } from '@/lib/http';

export default function useTutorials() {
  const [tutorials, setTutorials] = useState<TutorialListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const retry = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadKey((prev) => prev + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const fetchTutorials = async () => {
      try {
        const params = new URLSearchParams();
        params.append('fields[0]', 'documentId');
        params.append('fields[1]', 'title');
        params.append('fields[2]', 'summary');
        params.append('fields[3]', 'readTimeMinutes');
        params.append('fields[4]', 'thumbnailUrl');
        params.append('populate[thumbnail][fields][0]', 'url');
        params.append('populate[relatedProblem][fields][0]', 'documentId');
        params.append('populate[relatedProblem][fields][1]', 'title');
        params.append('sort', 'publishedAt:desc');

        const loaded = await fetchAllPages<TutorialListItem>(
          `${REST_URL}/tutorials?${params.toString()}`,
          { headers: authHeaders() },
        );
        if (!cancelled) {
          setTutorials(loaded);
        }
      } catch (err) {
        console.error('Failed to load tutorials:', err);
        if (!cancelled) {
          setError('Failed to load tutorials');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void fetchTutorials();
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  return { tutorials, loading, error, retry };
}
