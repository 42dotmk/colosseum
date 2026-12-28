import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronRight, Circle, Trophy } from 'lucide-react';
import { PageBand, PageContainer } from '@/components/PageBand';
import { REST_URL } from '@/config';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { readJson, unwrapList } from '@/lib/http';

interface SubmissionStats {
  score: number;
  maxScore: number;
}

interface EventItem {
  documentId: string;
  title: string;
  end: string;
  eventId: string;
  eventTitle: string;
  difficulty?: string;
  points: number;
  bestSubmission?: SubmissionStats | null;
}

interface SubmissionExecution {
  processed: boolean;
  passed?: boolean;
  stdout?: string;
  testCase?: {
    output?: string;
    hidden?: boolean;
    locked?: boolean;
  };
}

interface TrainingSubmission {
  documentId: string;
  createdAt: string;
  metadata?: {
    mode?: string;
  };
  problem?: {
    documentId: string;
  };
  executions?: SubmissionExecution[];
}

type ProblemStatus = 'not_tried' | 'zero' | 'partial' | 'full';

export default function TrainingPage() {
  const navigate = useNavigate();
  const [problems, setProblems] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [problemStatusById, setProblemStatusById] = useState<Record<string, ProblemStatus>>({});

  const isExecutionPassed = (execution: SubmissionExecution) => {
    if (!execution?.processed) {
      return false;
    }

    if (typeof execution.passed === 'boolean') {
      return execution.passed;
    }

    return (execution.stdout || '').trim() === (execution.testCase?.output || '').trim();
  };

  const getProblemStatusClass = (status: ProblemStatus | undefined) => {
    switch (status) {
      case 'zero':
        return 'text-destructive fill-current';
      case 'partial':
        return 'text-warning fill-current';
      case 'full':
        return 'text-success fill-current';
      default:
        return 'text-muted-foreground/30 fill-transparent';
    }
  };

  useEffect(() => {
    const fetchTrainingProblems = async () => {
      try {
        const token = localStorage.getItem('jwt');
        const response = await fetch(`${REST_URL}/training`, {
          headers: {
            Authorization: token ? `Bearer ${token}` : '',
          },
        });

        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }

        const data = await readJson<{ data?: EventItem[] } | EventItem[]>(response);
        setProblems(unwrapList(data));
      } catch (err) {
        console.error('Failed to load training problems:', err);
        setError('Failed to load training problems');
      } finally {
        setLoading(false);
      }
    };

    fetchTrainingProblems();
  }, []);

  useEffect(() => {
    const fetchStatuses = async () => {
      const uniqueProblemIds = problems.map((problem) => problem.documentId);
      if (uniqueProblemIds.length === 0) {
        setProblemStatusById({});
        return;
      }

      try {
        const token = localStorage.getItem('jwt');
        const params = new URLSearchParams();

        uniqueProblemIds.forEach((id, index) => {
          params.append(`filters[problem][documentId][$in][${index}]`, id);
        });

        params.append('populate[problem][fields][0]', 'documentId');
        params.append('populate[executions][fields][0]', 'processed');
        params.append('populate[executions][fields][1]', 'passed');
        params.append('populate[executions][fields][2]', 'stdout');
        params.append('populate[executions][populate][testCase][fields][0]', 'output');
        params.append('populate[executions][populate][testCase][fields][1]', 'hidden');
        params.append('populate[executions][populate][testCase][fields][2]', 'locked');
        params.append('sort', 'createdAt:desc');
        params.append('pagination[pageSize]', '100');

        const response = await fetch(`${REST_URL}/submissions?${params.toString()}`, {
          headers: {
            Authorization: token ? `Bearer ${token}` : '',
          },
        });

        if (!response.ok) {
          setProblemStatusById({});
          return;
        }

        const data = await readJson<{ data?: TrainingSubmission[] } | TrainingSubmission[]>(
          response,
        );
        const submissions = unwrapList(data);
        const practiceSubmissions = submissions.filter(
          (submission) => submission?.metadata?.mode === 'practice',
        );

        const latestByProblem = new Map<string, TrainingSubmission>();
        for (const submission of practiceSubmissions) {
          const problemId = submission.problem?.documentId;
          if (!problemId || latestByProblem.has(problemId)) {
            continue;
          }

          latestByProblem.set(problemId, submission);
        }

        const nextStatuses: Record<string, ProblemStatus> = {};
        uniqueProblemIds.forEach((problemId) => {
          const latest = latestByProblem.get(problemId);
          if (!latest) {
            nextStatuses[problemId] = 'not_tried';
            return;
          }

          const visibleExecutions = (latest.executions || []).filter(
            (execution) =>
              execution.testCase && !execution.testCase.hidden && !execution.testCase.locked,
          );

          const visibleCount = visibleExecutions.length;
          const passedCount = visibleExecutions.filter((execution) =>
            isExecutionPassed(execution),
          ).length;

          if (visibleCount <= 0 || passedCount <= 0) {
            nextStatuses[problemId] = 'zero';
          } else if (passedCount >= visibleCount) {
            nextStatuses[problemId] = 'full';
          } else {
            nextStatuses[problemId] = 'partial';
          }
        });

        setProblemStatusById(nextStatuses);
      } catch (err) {
        console.error('Failed to load training statuses:', err);
        setProblemStatusById({});
      }
    };

    fetchStatuses();
  }, [problems]);

  if (loading) {
    return (
      <PageContainer>
        <div className="flex items-center justify-center py-20">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        </div>
      </PageContainer>
    );
  }

  if (error) {
    return (
      <PageContainer>
        <div className="py-20 text-center">
          <p className="text-sm text-destructive">{error}</p>
        </div>
      </PageContainer>
    );
  }

  return (
    <>
      <PageBand>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">Training</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Practice with problems from past events in training mode.
            </p>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link to="/training/leaderboard">
              <Trophy className="mr-2 h-3.5 w-3.5 text-muted-foreground" />
              Training leaderboard
            </Link>
          </Button>
        </div>
      </PageBand>

      <PageContainer>
        {problems.length === 0 ? (
          <div className="rounded-md border border-dashed border-border bg-card px-6 py-12 text-center">
            <p className="text-sm font-medium text-foreground">
              No training problems available yet
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Problems from past events appear here automatically once a contest ends.
            </p>
            <div className="mt-5 flex justify-center">
              <Button asChild variant="outline" size="sm">
                <Link to="/">View contests</Link>
              </Button>
            </div>
          </div>
        ) : (
          <div className="overflow-hidden rounded-md border border-border bg-card">
            <Table>
              <TableHeader className="bg-band">
                <TableRow className="border-border hover:bg-transparent">
                  <TableHead>Problem</TableHead>
                  <TableHead>Event</TableHead>
                  <TableHead className="w-32 text-center">Score</TableHead>
                  <TableHead className="w-32">Difficulty</TableHead>
                  <TableHead className="w-20 text-center">Status</TableHead>
                  <TableHead className="w-12" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {problems.map((item) => {
                  return (
                    <TableRow
                      key={`${item.eventId}-${item.documentId}`}
                      className="group cursor-pointer border-border transition-colors duration-140 hover:bg-elevated"
                      onClick={() => navigate(`/compete/${item.documentId}?mode=training`)}
                    >
                      <TableCell>
                        <span className="font-medium text-foreground transition-colors duration-140 group-hover:text-primary">
                          {item.title}
                        </span>
                      </TableCell>
                      <TableCell className="text-muted-foreground">{item.eventTitle}</TableCell>
                      <TableCell className="text-center font-mono tabular-nums">
                        {item.bestSubmission?.score ?? '-'} / {item.points ?? '—'}
                      </TableCell>
                      <TableCell>
                        {item.difficulty ? (
                          <Badge
                            variant="outline"
                            className="h-5 rounded px-1.5 text-[11px] font-normal"
                          >
                            {item.difficulty}
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-center">
                        <Circle
                          className={cn(
                            'mx-auto h-4 w-4',
                            getProblemStatusClass(problemStatusById[item.documentId]),
                          )}
                        />
                      </TableCell>
                      <TableCell>
                        <ChevronRight className="h-4 w-4 text-muted-foreground/60 transition-colors duration-140 group-hover:text-primary" />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </PageContainer>
    </>
  );
}
