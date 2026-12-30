import { useCallback, useEffect, useState } from 'react';
import { REST_URL } from '@/config';
import { TutorialDetail } from '../types/TutorialDetail';
import { readJson, unwrapList } from '@/lib/http';

const useTutorialDetail = (tutorialId?: string) => {
  const [tutorial, setTutorial] = useState<TutorialDetail | null>(null);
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
    const fetchTutorial = async () => {
      if (!tutorialId) {
        if (!cancelled) {
          setError('Tutorial not found');
          setLoading(false);
        }
        return;
      }

      try {
        const token = localStorage.getItem('jwt');
        const params = new URLSearchParams();
        params.append('filters[documentId][$eq]', tutorialId);
        params.append('fields[0]', 'documentId');
        params.append('fields[1]', 'title');
        params.append('fields[2]', 'summary');
        params.append('fields[3]', 'content');
        params.append('fields[4]', 'readTimeMinutes');
        params.append('fields[5]', 'thumbnailUrl');
        params.append('populate[thumbnail][fields][0]', 'url');
        params.append('populate[relatedProblem][fields][0]', 'documentId');
        params.append('populate[relatedProblem][fields][1]', 'title');

        const response = await fetch(`${REST_URL}/tutorials?${params.toString()}`, {
          headers: {
            Authorization: token ? `Bearer ${token}` : '',
          },
        });

        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }

        const payload = await readJson<{ data?: TutorialDetail[] } | TutorialDetail[]>(response);
        const first = unwrapList(payload)[0];

        if (!first) {
          if (!cancelled) {
            setError('Tutorial not found');
          }
          return;
        }

        if (!cancelled) {
          setTutorial(first);
        }
      } catch (err) {
        console.error('Failed to load tutorial:', err);
        if (!cancelled) {
          setError('Failed to load tutorial');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void fetchTutorial();
    return () => {
      cancelled = true;
    };
  }, [tutorialId, reloadKey]);

  return { tutorial, loading, error, retry };
};

export default useTutorialDetail;
