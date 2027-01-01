import { Tabs } from '@/components/ui/tabs';
import TabsListComponent from './TabsListComponent';
import ProblemsTab from './ProblemsTab/ProblemsTab';
import Overview from './Overview/Overview';
import QnA from './QnA/QnA';
import Leaderboard from './Leaderboard/Leaderboard';
import { useEffect, useState } from 'react';
import { REST_URL } from '@/config';
import { EventQuestion, Problem, RegistrationStatus, SupportedLanguage } from '../types';
import { authHeaders, readJson } from '@/lib/http';

/** How often an open Q&A tab looks for new answers. */
const QUESTIONS_INTERVAL_MS = 30_000;

type EventDetailTabsProps = {
  eventId: string | undefined;
  registrationStatus: RegistrationStatus | null;
  registrationError: string | null;
  onRetry: () => void;
  isViewOnlyEvent: boolean;
  supportedLanguages: SupportedLanguage[] | undefined;
  description: string | undefined;
  visibleProblems: Problem[];
  isUpcoming: boolean;
};

export default function EventDetailTabs({
  eventId,
  registrationStatus,
  registrationError,
  onRetry,
  isViewOnlyEvent,
  supportedLanguages,
  description,
  visibleProblems,
  isUpcoming,
}: EventDetailTabsProps) {
  const [activeTab, setActiveTab] = useState('problems');
  const [questionsLoading, setQuestionsLoading] = useState(true);
  const [questionsError, setQuestionsError] = useState<string | null>(null);
  const [questions, setQuestions] = useState<EventQuestion[]>([]);
  const isRegisteredForEvent = !!registrationStatus?.isRegistered;
  const isQnAOpen = activeTab === 'qa';

  useEffect(() => {
    if (!eventId) {
      return;
    }

    let cancelled = false;
    const fetchQuestions = async () => {
      try {
        const response = await fetch(`${REST_URL}/events/${eventId}/questions`, {
          headers: authHeaders(),
        });

        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }

        const data = await readJson<{ data?: EventQuestion[] }>(response);
        if (!cancelled) {
          setQuestions(Array.isArray(data.data) ? data.data : []);
          setQuestionsError(null);
        }
      } catch (err) {
        console.error('Failed to load event questions:', err);
        if (!cancelled) setQuestionsError('Failed to load Q&A');
      } finally {
        if (!cancelled) setQuestionsLoading(false);
      }
    };

    void fetchQuestions();
    const timer = isQnAOpen
      ? window.setInterval(() => void fetchQuestions(), QUESTIONS_INTERVAL_MS)
      : undefined;
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [eventId, isQnAOpen]);

  return (
    <Tabs value={activeTab} onValueChange={setActiveTab}>
      <TabsListComponent questionsLength={questions.length} />
      <ProblemsTab
        visibleProblems={visibleProblems}
        registrationStatus={registrationStatus}
        registrationError={registrationError}
        onRetry={onRetry}
        isViewOnlyEvent={isViewOnlyEvent}
        isUpcoming={isUpcoming}
      />
      <Overview supportedLanguages={supportedLanguages} description={description} />
      <QnA
        eventId={eventId}
        isRegisteredForEvent={isRegisteredForEvent}
        questionsLoading={questionsLoading}
        questionsError={questionsError}
        questions={questions}
      />
      <Leaderboard activeTab={activeTab} eventId={eventId} />
    </Tabs>
  );
}
