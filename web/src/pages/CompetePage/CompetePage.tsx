import { lazy, Suspense, useState, useEffect, useRef, useMemo } from 'react';
import { useParams, useLocation, useNavigate } from 'react-router-dom';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { REST_URL } from '@/config';
import { fetchAllPages, readJson, readJsonOr, unwrapData, unwrapList } from '@/lib/http';

import type { Problem } from './types/Problem';
import type { Submission } from './types/Submission';
import type { Execution } from './types/Execution';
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

const RightPanel = lazy(() => import('./components/RightPanel/RightPanel'));

interface RawTestCase {
  id?: string;
  documentId?: string;
  input?: string;
  output?: string;
  hidden?: boolean;
  locked?: boolean;
}

interface RawExecution {
  id?: string;
  documentId?: string;
  stdout?: string;
  stderr?: string;
  executionTime?: number;
  processed?: boolean;
  passed?: boolean;
  testCase?: RawTestCase;
}

type ApiResult<T> = T & { error?: { message?: string }; message?: string };

const COMPETE_SHELL_CLASS =
  'max-w-[1440px] mx-auto w-full px-4 sm:px-6 py-4 md:h-[calc(100dvh-3.5rem)] flex flex-col';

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
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [executionIdsBySubmission, setExecutionIdsBySubmission] = useState<
    Record<string, string[]>
  >({});
  const [executionOverrides, setExecutionOverrides] = useState<Record<string, Execution[]>>({});

  const initialCodeLoadedRef = useRef(false);
  const starterAppliedRef = useRef(false);
  const problemRef = useRef<Problem | null>(null);
  const pollingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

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

  const getSubmissionExecutions = (submission: Submission) =>
    executionOverrides[submission.documentId]?.length
      ? (executionOverrides[submission.documentId] ?? [])
      : (submission.executions ?? []);

  const isExecutionPassed = (exec: Execution) => {
    if (!exec.processed) return false;

    if (typeof exec.passed === 'boolean') {
      return exec.passed;
    }

    return exec.stdout?.trim() === exec.testCase?.output?.trim();
  };

  const fetchExecutionResults = async (ids: string[]): Promise<Execution[]> => {
    if (!ids.length) return [];

    try {
      const token = localStorage.getItem('jwt');
      const headers = {
        Authorization: token ? `Bearer ${token}` : '',
      };

      const response = await fetch(`${REST_URL}/submissions/executions?ids=${ids.join(',')}`, {
        headers,
      });

      if (!response.ok) {
        return [];
      }

      const data = await readJson<{ executions?: RawExecution[] }>(response);
      const executions = data.executions ?? [];

      return executions.map((exec) => ({
        id: exec.id,
        documentId: exec.id ?? '',
        stdout: exec.stdout ?? '',
        stderr: exec.stderr ?? '',
        executionTime: typeof exec.executionTime === 'number' ? exec.executionTime : -1,
        processed: !!exec.processed,
        passed: typeof exec.passed === 'boolean' ? exec.passed : undefined,
        testCase: exec.testCase
          ? {
              documentId: exec.testCase.id ?? '',
              input: exec.testCase.input ?? '',
              output: exec.testCase.output ?? '',
              hidden: !!exec.testCase.hidden,
              locked: !!exec.testCase.locked,
            }
          : undefined,
      }));
    } catch (err) {
      console.error('Failed to fetch execution results:', err);
      return [];
    }
  };

  const fetchExecutionsForSubmission = async (submissionId: string): Promise<Execution[]> => {
    if (!submissionId) return [];

    try {
      const token = localStorage.getItem('jwt');
      const headers = {
        Authorization: token ? `Bearer ${token}` : '',
      };

      const response = await fetch(
        `${REST_URL}/executions?filters[submission][documentId][$eq]=${submissionId}&populate[testCase]=true&sort=createdAt:asc`,
        { headers },
      );

      if (!response.ok) {
        return [];
      }

      const data = await readJson<{ data?: RawExecution[] } | RawExecution[]>(response);

      return unwrapList(data).map((exec) => ({
        id: exec.documentId,
        documentId: exec.documentId ?? '',
        stdout: exec.stdout ?? '',
        stderr: exec.stderr ?? '',
        executionTime: typeof exec.executionTime === 'number' ? exec.executionTime : -1,
        processed: !!exec.processed,
        passed: typeof exec.passed === 'boolean' ? exec.passed : undefined,
        testCase: exec.testCase
          ? {
              documentId: exec.testCase.documentId ?? '',
              input: exec.testCase.input ?? '',
              output: exec.testCase.output ?? '',
              hidden: !!exec.testCase.hidden,
              locked: !!exec.testCase.locked,
            }
          : undefined,
      }));
    } catch (err) {
      console.error('Failed to fetch executions for submission:', err);
      return [];
    }
  };

  const fetchSubmissions = async (loadCodeFromSubmission = false): Promise<Submission[]> => {
    try {
      const token = localStorage.getItem('jwt');
      const headers = {
        Authorization: token ? `Bearer ${token}` : '',
      };

      const submissionsRes = await fetch(
        `${REST_URL}/submissions?filters[problem][documentId][$eq]=${problemId}&populate[language]=*&populate[executions][populate][testCase][fields][0]=documentId&populate[executions][populate][testCase][fields][1]=input&populate[executions][populate][testCase][fields][2]=output&populate[executions][populate][testCase][fields][3]=hidden&populate[executions][populate][testCase][fields][4]=locked&sort=createdAt:desc&pagination[pageSize]=100`,
        { headers },
      );

      if (!submissionsRes.ok) {
        return [];
      }

      const submissionsData = await readJson<{ data?: Submission[] } | Submission[]>(
        submissionsRes,
      );
      const submissionsArray = unwrapList(submissionsData);

      const filteredSubmissions = submissionsArray.filter((submission) => {
        const mode = submission?.metadata?.mode;
        if (isTrainingMode) {
          return mode === 'practice';
        }
        return mode !== 'practice';
      });

      setSubmissions(filteredSubmissions);

      const submissionsWithoutExecutions = filteredSubmissions.filter(
        (submission: Submission) => !submission.executions || submission.executions.length === 0,
      );

      if (submissionsWithoutExecutions.length > 0) {
        const fallbackResults = await Promise.all(
          submissionsWithoutExecutions.map(async (submission: Submission) => {
            const executions = await fetchExecutionsForSubmission(submission.documentId);
            return { submissionId: submission.documentId, executions };
          }),
        );

        const nextOverrides: Record<string, Execution[]> = {};
        const nextExecutionIds: Record<string, string[]> = {};

        for (const result of fallbackResults) {
          if (!result.executions.length) continue;

          nextOverrides[result.submissionId] = result.executions;
          nextExecutionIds[result.submissionId] = result.executions
            .map((exec: Execution) => exec.documentId)
            .filter(Boolean);
        }

        if (Object.keys(nextOverrides).length > 0) {
          setExecutionOverrides((prev) => ({
            ...prev,
            ...nextOverrides,
          }));
        }

        if (Object.keys(nextExecutionIds).length > 0) {
          setExecutionIdsBySubmission((prev) => ({
            ...prev,
            ...nextExecutionIds,
          }));
        }
      }

      const latestSubmission = filteredSubmissions[0];
      if (loadCodeFromSubmission && latestSubmission?.code && !initialCodeLoadedRef.current) {
        const storedUserCode = (latestSubmission.metadata as { userCode?: string } | undefined)
          ?.userCode;
        const submissionScaffold = getScaffold(
          latestSubmission.language?.codeName,
          problemRef.current,
        );

        initialCodeLoadedRef.current = true;
        setCode(storedUserCode ?? submissionScaffold.extract(latestSubmission.code));

        if (latestSubmission.language?.documentId) {
          setCurrentLanguage(latestSubmission.language.documentId);
        }
      }

      return filteredSubmissions;
    } catch (err) {
      console.error('Failed to fetch submissions:', err);
      return [];
    }
  };

  useEffect(() => {
    const fetchData = async () => {
      try {
        const token = localStorage.getItem('jwt');
        const headers = {
          Authorization: token ? `Bearer ${token}` : '',
        };

        const [problemRes, languagesRes] = await Promise.all([
          fetch(`${REST_URL}/problems/${problemId}?populate=*`, { headers }),
          fetch(`${REST_URL}/languages`, { headers }),
        ]);

        if (!problemRes.ok || !languagesRes.ok) {
          throw new Error('HTTP error fetching data');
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

        problemRef.current = loadedProblem;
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

        if (!isViewMode) {
          await fetchSubmissions(true);
        }
      } catch (err) {
        console.error('Failed to load problem:', err);
        setError('Failed to load problem');
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [problemId, isViewMode, isTrainingMode, draftStorageKey, getLastLanguage, getDraft]);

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
        const token = localStorage.getItem('jwt');
        const headers = { Authorization: token ? `Bearer ${token}` : '' };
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

  useEffect(() => {
    if (isViewMode) {
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
        pollingIntervalRef.current = null;
      }
      return;
    }

    if (submissions.length === 0) {
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
        pollingIntervalRef.current = null;
      }
      return;
    }

    const hasUnprocessed = submissions.some((sub) =>
      getSubmissionExecutions(sub).some((exec) => !exec.processed),
    );

    if (!hasUnprocessed) {
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
        pollingIntervalRef.current = null;
      }
      return;
    }

    const pollSubmissions = async () => {
      const latestSubmissions = await fetchSubmissions();

      // State set here is only visible in the next render, so what was just loaded is kept at hand as well
      const freshOverrides: Record<string, Execution[]> = {};
      for (const [submissionId, ids] of Object.entries(executionIdsBySubmission)) {
        const results = await fetchExecutionResults(ids);
        if (results.length > 0) {
          freshOverrides[submissionId] = results;
        }
      }
      setExecutionOverrides((prev) => ({ ...prev, ...freshOverrides }));

      const getLatestExecutions = (submission: Submission) =>
        freshOverrides[submission.documentId] ?? getSubmissionExecutions(submission);
      const isFinished = latestSubmissions.every((submission) =>
        getLatestExecutions(submission).every((exec) => exec.processed),
      );

      const latestExecutions = latestSubmissions[0]
        ? getLatestExecutions(latestSubmissions[0])
        : [];
      if (isFinished && latestExecutions.length > 0) {
        const passed = latestExecutions.filter((exec: Execution) => isExecutionPassed(exec)).length;

        toast({
          title: 'Execution Complete',
          description: `${passed}/${latestExecutions.length} test cases passed`,
          variant: passed === latestExecutions.length ? 'default' : 'destructive',
        });
      }
    };

    pollingIntervalRef.current = setInterval(pollSubmissions, 2000);

    return () => {
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
        pollingIntervalRef.current = null;
      }
    };
  }, [submissions, executionIdsBySubmission, executionOverrides, toast, isViewMode]);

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

    try {
      const token = localStorage.getItem('jwt');
      const headers = {
        'Content-Type': 'application/json',
        Authorization: token ? `Bearer ${token}` : '',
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
      const submissionId = submissionData.data?.documentId;

      if (!submissionRes.ok || !submissionId) {
        const message =
          submissionData.error?.message ?? submissionData.message ?? 'Failed to create submission';

        throw new Error(message);
      }

      await fetchSubmissions();
      setActiveTab('results');

      const submitRes = await fetch(`${REST_URL}/submissions/submit?id=${submissionId}`, {
        headers,
      });

      const submitData = await readJsonOr<ApiResult<{ executions?: string[] }>>(submitRes, {});

      if (!submitRes.ok) {
        const message =
          submitData.error?.message ?? submitData.message ?? 'Failed to submit for execution';

        throw new Error(message);
      }

      const executionIds = submitData.executions ?? [];
      if (executionIds.length > 0) {
        setExecutionIdsBySubmission((prev) => ({
          ...prev,
          [submissionId]: executionIds,
        }));

        const immediateResults = await fetchExecutionResults(executionIds);

        if (immediateResults.length > 0) {
          setExecutionOverrides((prev) => ({
            ...prev,
            [submissionId]: immediateResults,
          }));
        }

        await fetchSubmissions();

        toast({
          title: 'Submitted!',
          description: 'Your code is being executed...',
        });
      } else {
        await fetchSubmissions();
        throw new Error('No executions were queued');
      }
    } catch (err) {
      await fetchSubmissions();
      setActiveTab('results');

      toast({
        title: 'Submission failed',
        description: err instanceof Error ? err.message : 'Please try again',
        variant: 'destructive',
      });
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
        <ErrorComponent onRetry={() => navigate(0)} />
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
          isViewMode={isViewMode}
          problemDescription={problem.description}
          isInteractiveProblem={isInteractiveProblem}
          limits={limits}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          submissions={submissions}
          executionOverrides={executionOverrides}
          isExecutionPassed={isExecutionPassed}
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
