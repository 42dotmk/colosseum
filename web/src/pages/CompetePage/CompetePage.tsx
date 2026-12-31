import { lazy, Suspense, useCallback, useState, useEffect, useRef, useMemo } from 'react';
import { useParams, useLocation, useNavigate } from 'react-router-dom';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { REST_URL } from '@/config';
import {
  authHeaders,
  fetchAllPages,
  readJson,
  readJsonOr,
  unwrapData,
  unwrapList,
} from '@/lib/http';

import type { Problem } from './types/Problem';
import type { Submission } from './types/Submission';
import type { EventItem } from './types/EventItem';
import type { EventProblem } from './types/EventProblem';
import type Language from './types/Language';

import Loading from './components/Loading';
import ErrorComponent from './components/ErrorComponent';
import Header from './components/Header/Header';
import { getLimits } from './components/Header/utils';
import ProblemMode from './components/ProblemMode/ProblemMode';
import LeftPanel from './components/LeftPanel/LeftPanel';
import { DEFAULT_CODE, getScaffold } from './starterTemplates';
import { useCodeDrafts } from './hooks/useCodeDrafts';
import { useSubmissions } from './hooks/useSubmissions';

const RightPanel = lazy(() => import('./components/RightPanel/RightPanel'));

type ApiResult<T> = T & { error?: { message?: string }; message?: string };

const COMPETE_SHELL_CLASS =
  'max-w-[1440px] mx-auto w-full px-4 sm:px-6 py-4 md:h-[calc(100dvh-3.5rem)] flex flex-col';

const LOAD_ERROR = 'Failed to load problem. Please try again later.';

export default function CompetePage() {
  const { problemId } = useParams();
  // Each problem starts fresh: nothing of the previous one (an error, its code, its results) may stay behind
  return <ProblemPage key={problemId} problemId={problemId} />;
}

function ProblemPage({ problemId }: { problemId: string | undefined }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user } = useAuth();

  const query = new URLSearchParams(location.search);
  const isViewMode = query.get('mode') === 'view';
  const isTrainingMode = query.get('mode') === 'training';

  const [code, setCode] = useState(DEFAULT_CODE);
  const [selectedLanguageId, setCurrentLanguage] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [languages, setLanguages] = useState<Language[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'description' | 'testcases' | 'results'>(
    'description',
  );
  const initialCodeLoadedRef = useRef(false);
  const starterAppliedRef = useRef(false);

  const [events, setEvents] = useState<EventItem[]>([]);

  // Falls back to the first available language until the user (or a draft) picks one
  const currentLanguage = selectedLanguageId || languages[0]?.documentId || '';

  const selectedLanguageObject = languages.find((l: Language) => l.documentId === currentLanguage);
  const limits = getLimits(problem, selectedLanguageObject);
  const isInteractiveProblem = !!problem?.isInteractive;

  const scaffold = useMemo(
    () => getScaffold(selectedLanguageObject?.codeName, problem),
    [selectedLanguageObject?.codeName, problem],
  );

  // Per-language buffers: storage, debounce and restore semantics live in the hook.
  const {
    storageKey: draftStorageKey,
    getDraft,
    getLastLanguage,
    rememberDraft,
    selectLanguage,
    flushDrafts,
  } = useCodeDrafts(user?.documentId, problemId);

  // A new storage key means a different user or problem: let the fresh session decide
  // again what belongs in the editor (restored draft vs. starter scaffold).
  useEffect(() => {
    starterAppliedRef.current = false;
    initialCodeLoadedRef.current = false;
  }, [draftStorageKey]);

  // Autosave the active buffer. `rememberDraft` drops empty and untouched-scaffold
  // buffers, so a restored draft always means the user actually typed something.
  useEffect(() => {
    if (!draftStorageKey || !selectedLanguageObject) {
      return;
    }

    if (!starterAppliedRef.current && !initialCodeLoadedRef.current) {
      return;
    }

    rememberDraft(selectedLanguageObject.codeName, code, scaffold.visible);
    flushDrafts();
  }, [
    code,
    draftStorageKey,
    selectedLanguageObject?.codeName,
    scaffold.visible,
    rememberDraft,
    flushDrafts,
  ]);

  const showFinished = useCallback(
    ({ executions, score, maxScore }: Submission) => {
      const passed = executions.filter((execution) => execution.passed).length;
      // Locked test cases are not in the list, so it can be empty
      const isListed = executions.length > 0;
      const isSolved = isListed ? passed === executions.length : score === maxScore;
      toast({
        title: 'Execution Complete',
        description: isListed
          ? `${passed}/${executions.length} test cases passed`
          : `Score: ${score} / ${maxScore} pts`,
        variant: isSolved ? 'default' : 'destructive',
      });
    },
    [toast],
  );
  const { submissions, loadFailed, loadSubmissions, refreshSubmission, follow } = useSubmissions(
    problemId,
    isTrainingMode,
    showFinished,
  );

  useEffect(() => {
    const fetchData = async () => {
      try {
        const headers = authHeaders();

        const [problemRes, languagesRes] = await Promise.all([
          fetch(`${REST_URL}/problems/${problemId}?populate=*`, { headers }),
          fetch(`${REST_URL}/languages`, { headers }),
        ]);

        if (!problemRes.ok || !languagesRes.ok) {
          // The server says why, for example that registration is required
          const body = await readJsonOr<ApiResult<object>>(problemRes, {});
          setError(body.error?.message ?? LOAD_ERROR);
          return;
        }

        const problemData = await readJson<{ data?: Problem } | Problem>(problemRes);
        const languagesData = await readJson<{ data?: Language[] } | Language[]>(languagesRes);
        const loadedProblem = unwrapData(problemData);
        const eventLanguages = loadedProblem.event?.supportedLanguages ?? [];
        const loadedLanguages = unwrapList(languagesData).filter(
          (language) =>
            eventLanguages.length === 0 ||
            eventLanguages.some(({ documentId }) => documentId === language.documentId),
        );

        setProblem(loadedProblem);
        setLanguages(loadedLanguages);

        const storedLanguage = getLastLanguage();
        const restoredLanguage = storedLanguage
          ? loadedLanguages.find((language) => language.codeName === storedLanguage)
          : undefined;

        if (restoredLanguage) {
          const restoredScaffold = getScaffold(restoredLanguage.codeName, loadedProblem);
          const restoredCode = getDraft(restoredLanguage.codeName);

          starterAppliedRef.current = true;
          initialCodeLoadedRef.current = true;
          setCurrentLanguage(restoredLanguage.documentId);
          setCode(restoredCode ?? restoredScaffold.visible);
        }

        const [latest] = await loadSubmissions();
        if (latest?.code && !initialCodeLoadedRef.current) {
          initialCodeLoadedRef.current = true;
          setCode(
            latest.metadata?.userCode ??
              getScaffold(latest.language?.codeName, loadedProblem).extract(latest.code),
          );
          if (latest.language?.documentId) {
            setCurrentLanguage(latest.language.documentId);
          }
        }
      } catch (err) {
        console.error('Failed to load problem:', err);
        setError(LOAD_ERROR);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [problemId, loadSubmissions, draftStorageKey, getLastLanguage, getDraft]);

  useEffect(() => {
    if (starterAppliedRef.current || initialCodeLoadedRef.current || !selectedLanguageObject) {
      return;
    }

    starterAppliedRef.current = true;
    setCode(scaffold.visible);
  }, [selectedLanguageObject, scaffold]);

  useEffect(() => {
    // Only training has previous and next problems
    if (!isTrainingMode) return;

    const fetchEvents = async () => {
      try {
        const headers = authHeaders();
        setEvents(await fetchAllPages<EventItem>(`${REST_URL}/events?sort=end:desc`, { headers }));
      } catch (err) {
        console.error('Failed to load problems:', err);
      }
    };

    fetchEvents();
  }, [isTrainingMode]);

  const [now] = useState(() => Date.now());

  const pastProblems = useMemo(() => {
    return (events || [])
      .filter((event) => {
        const endMs = new Date(event.end).getTime();
        return !Number.isNaN(endMs) && endMs < now;
      })
      .flatMap((event) =>
        (event.problems || []).map((problem) => ({
          ...problem,
          eventId: event.documentId,
          eventTitle: event.title,
          eventEnd: event.end,
        })),
      );
  }, [events, now]);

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

  const handleLanguageChange = (nextLanguageId: string) => {
    if (!nextLanguageId || nextLanguageId === currentLanguage) {
      return;
    }

    const nextLanguage = languages.find((l: Language) => l.documentId === nextLanguageId);

    if (!nextLanguage) {
      return;
    }

    if (selectedLanguageObject) {
      rememberDraft(selectedLanguageObject.codeName, code, scaffold.visible);
    }

    // Persist synchronously: the switch below replaces the editor buffer, and a debounced
    // write could otherwise be cancelled before the old language's text is on disk.
    selectLanguage(nextLanguage.codeName);

    const nextScaffold = getScaffold(nextLanguage.codeName, problem);
    setCode(getDraft(nextLanguage.codeName) ?? nextScaffold.visible);
    setCurrentLanguage(nextLanguageId);
  };

  const sendToJudge = async (submissionId: string) => {
    const response = await fetch(`${REST_URL}/submissions/submit?id=${submissionId}`, {
      method: 'POST',
      headers: authHeaders(),
    });
    if (!response.ok) {
      const body = await readJsonOr<ApiResult<object>>(response, {});
      throw new Error(body.error?.message ?? body.message ?? 'Failed to submit for execution');
    }

    follow(submissionId);
    setActiveTab('results');
    toast({
      title: 'Submitted!',
      description: 'Your code is being executed...',
    });
  };

  const showSubmitError = (err: unknown) =>
    toast({
      title: 'Submission failed',
      description: err instanceof Error ? err.message : 'Please try again',
      variant: 'destructive',
    });

  /** For a submission that was saved but could not be judged. */
  const handleRetry = async (submissionId: string) => {
    setIsSubmitting(true);
    try {
      await sendToJudge(submissionId);
    } catch (err) {
      showSubmitError(err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async () => {
    // The keyboard shortcut works while the button is disabled
    if (isSubmitting) {
      return;
    }

    if (isViewMode) {
      toast({
        title: 'View mode',
        description: 'Submissions are disabled for this problem view.',
      });
      return;
    }

    if (!currentLanguage) {
      toast({
        title: 'No language selected',
        description: 'Please select a programming language',
        variant: 'destructive',
      });
      return;
    }

    setIsSubmitting(true);
    let submissionId: string | undefined;

    try {
      const headers = {
        'Content-Type': 'application/json',
        ...authHeaders(),
      };

      const submissionRes = await fetch(`${REST_URL}/submissions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          data: {
            problem: problemId,
            language: currentLanguage,
            code: scaffold.compose(code),
            metadata: {
              mode: isTrainingMode ? 'practice' : 'competition',
              userCode: code,
            },
            mode: isTrainingMode ? 'practice' : 'competition',
          },
        }),
      });

      const submissionData = await readJsonOr<ApiResult<{ data?: { documentId?: string } }>>(
        submissionRes,
        {},
      );
      submissionId = submissionData.data?.documentId;

      if (!submissionRes.ok || !submissionId) {
        const message =
          submissionData.error?.message ?? submissionData.message ?? 'Failed to create submission';

        throw new Error(message);
      }

      await sendToJudge(submissionId);
    } catch (err) {
      if (submissionId) {
        await refreshSubmission(submissionId).catch(console.error);
        setActiveTab('results');
      }

      showSubmitError(err);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className={COMPETE_SHELL_CLASS}>
        <Loading />
      </div>
    );
  }

  if (error || !problem) {
    return (
      <div className={COMPETE_SHELL_CLASS}>
        <ErrorComponent message={error ?? LOAD_ERROR} onRetry={() => navigate(0)} />
      </div>
    );
  }

  return (
    <div className={COMPETE_SHELL_CLASS}>
      <Header
        languageProps={{
          currentLanguage,
          setCurrentLanguage: handleLanguageChange,
          languages,
        }}
        problemProps={{
          isTrainingMode,
          isViewMode,
          problemTitle: problem.title,
          isInteractiveProblem,
          limits,
        }}
        event={problem.event ?? undefined}
        handleSubmit={handleSubmit}
        isSubmitting={isSubmitting}
      />

      <ProblemMode isTrainingMode={isTrainingMode} isViewMode={isViewMode} />

      <div className="flex-1 grid grid-cols-1 auto-rows-[70vh] gap-3 min-h-0 md:grid-cols-2 md:auto-rows-auto">
        <LeftPanel
          problemDescription={problem.description}
          isInteractiveProblem={isInteractiveProblem}
          limits={limits}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          submissions={submissions}
          loadFailed={loadFailed}
          onReload={() => void loadSubmissions()}
          onRetry={isViewMode || isSubmitting ? undefined : (id) => void handleRetry(id)}
          isTrainingMode={isTrainingMode}
          previousProblem={previousProblem}
          nextProblem={nextProblem}
          testCases={problem.testCases || []}
        />

        <Suspense fallback={null}>
          <RightPanel
            selectedLanguageObject={selectedLanguageObject}
            code={code}
            setCode={setCode}
            defaultCode={scaffold.visible}
            handleSubmit={handleSubmit}
          />
        </Suspense>
      </div>
    </div>
  );
}
