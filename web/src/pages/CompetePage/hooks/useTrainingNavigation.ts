import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { REST_URL } from '@/config';
import { authHeaders, readJson } from '@/lib/http';
import type { EventProblem } from '../types/EventProblem';

/** The neighbours of a problem in training. Ctrl+Left and Ctrl+Right open them. */
export const useTrainingNavigation = (problemId: string | undefined, isTrainingMode: boolean) => {
  const navigate = useNavigate();
  const [pastProblems, setPastProblems] = useState<EventProblem[]>([]);

  useEffect(() => {
    // Only training has previous and next problems
    if (!isTrainingMode) return;

    const fetchProblems = async () => {
      try {
        const response = await fetch(`${REST_URL}/training`, { headers: authHeaders() });
        if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
        setPastProblems(await readJson<EventProblem[]>(response));
      } catch (err) {
        console.error('Failed to load problems:', err);
      }
    };

    fetchProblems();
  }, [isTrainingMode]);

  const currentProblemIndex = useMemo(() => {
    return pastProblems.findIndex((p) => p.documentId === problemId);
  }, [pastProblems, problemId]);

  const previousProblem: EventProblem | null =
    currentProblemIndex > 0 ? (pastProblems[currentProblemIndex - 1] ?? null) : null;

  const nextProblem: EventProblem | null =
    currentProblemIndex >= 0 && currentProblemIndex + 1 < pastProblems.length
      ? (pastProblems[currentProblemIndex + 1] ?? null)
      : null;

  useEffect(() => {
    const handleTrainingNavigation = (e: KeyboardEvent) => {
      if (!isTrainingMode) return;
      if (!(e.ctrlKey || e.metaKey)) return;

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();

      if (tag === 'input' || tag === 'textarea') return;

      if (e.key === 'ArrowLeft' && previousProblem) {
        e.preventDefault();
        navigate(`/compete/${previousProblem.documentId}?mode=training`);
      }

      if (e.key === 'ArrowRight' && nextProblem) {
        e.preventDefault();
        navigate(`/compete/${nextProblem.documentId}?mode=training`);
      }
    };

    window.addEventListener('keydown', handleTrainingNavigation);
    return () => window.removeEventListener('keydown', handleTrainingNavigation);
  }, [isTrainingMode, previousProblem, nextProblem, navigate]);

  return { previousProblem, nextProblem };
};
