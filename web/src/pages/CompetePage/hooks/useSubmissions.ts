import { useCallback, useEffect, useRef, useState } from 'react';
import { REST_URL } from '@/config';
import { authHeaders, fetchAllPages, readJson, unwrapData } from '@/lib/http';
import type { Submission } from '../types/Submission';

const POLL_INTERVAL_MS = 1000;

/**
 * The participant's submissions for a problem, newest first. While one is running, only that one is loaded again, and
 * never before the previous answer has arrived. `follow` does the same for one that was just sent to the judge, until it
 * is judged. `onFinished` must be stable.
 */
export function useSubmissions(
  problemId: string | undefined,
  isTrainingMode: boolean,
  onFinished: (submission: Submission) => void,
) {
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [followedIds, setFollowedIds] = useState<string[]>([]);

  const loadSubmissions = useCallback(async () => {
    try {
      const all = await fetchAllPages<Submission>(
        `${REST_URL}/submissions?filters[problem][documentId][$eq]=${problemId}&sort=createdAt:desc`,
        { headers: authHeaders() },
      );
      const loaded = all.filter(
        (submission) => (submission.metadata?.mode === 'practice') === isTrainingMode,
      );
      setSubmissions(loaded);
      setLoadFailed(false);
      return loaded;
    } catch (err) {
      console.error('Failed to load submissions:', err);
      setLoadFailed(true);
      return [];
    }
  }, [problemId, isTrainingMode]);

  /** Loads one submission, new or already in the list. */
  const refreshSubmission = useCallback(async (documentId: string) => {
    const response = await fetch(`${REST_URL}/submissions/${documentId}`, {
      headers: authHeaders(),
    });
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    const loaded = unwrapData(await readJson<{ data?: Submission } | Submission>(response));
    setSubmissions((current) =>
      current.some((submission) => submission.documentId === documentId)
        ? current.map((submission) => (submission.documentId === documentId ? loaded : submission))
        : [loaded, ...current],
    );
    return loaded;
  }, []);

  const follow = useCallback((documentId: string) => {
    setFollowedIds((current) => [...current, documentId]);
  }, []);

  const runningIds = submissions
    .filter((submission) => submission.running)
    .map((submission) => submission.documentId);
  const pollIds = [...new Set([...followedIds, ...runningIds])];
  const pollIdsRef = useRef(pollIds);
  useEffect(() => {
    pollIdsRef.current = pollIds;
  });

  const isPolling = pollIds.length > 0;
  useEffect(() => {
    if (!isPolling) return;

    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      for (const documentId of pollIdsRef.current) {
        try {
          const submission = await refreshSubmission(documentId);
          if (stopped) return;
          // Another request is still sending it to the judge
          if (!submission.judged) continue;
          setFollowedIds((current) => current.filter((id) => id !== documentId));
          if (!submission.running) onFinished(submission);
        } catch (err) {
          // Tried again with the next poll
          console.error('Failed to load a submission:', err);
        }
        if (stopped) return;
      }
      timer = setTimeout(poll, POLL_INTERVAL_MS);
    };
    void poll();

    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [isPolling, refreshSubmission, onFinished]);

  return { submissions, loadFailed, loadSubmissions, refreshSubmission, follow };
}
