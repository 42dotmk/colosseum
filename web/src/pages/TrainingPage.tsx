import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronRight, Search, Trophy, X } from 'lucide-react';
import { PageBand, PageContainer } from '@/components/PageBand';
import { PageErrorState, TableSkeleton } from '@/components/PageState';
import { ProblemStatusIndicator, type ProblemStatus } from '@/components/ProblemStatusIndicator';
import { REST_URL } from '@/config';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
  title?: string | null;
  end: string;
  eventId: string;
  eventTitle?: string | null;
  difficulty?: string;
  points: number;
  bestSubmission?: SubmissionStats | null;
}

type DifficultyFilter = 'all' | 'easy' | 'medium' | 'hard';
type StatusFilter = 'all' | 'unsolved' | 'solved';

const DIFFICULTY_BADGE_CLASSES: Record<string, string> = {
  easy: 'border-success/30 text-success',
  medium: 'border-warning/30 text-warning',
  hard: 'border-destructive/30 text-destructive',
};

function getProblemStatus({ bestSubmission }: EventItem): ProblemStatus {
  if (!bestSubmission) {
    return 'not_tried';
  }
  if (bestSubmission.score <= 0) {
    return 'zero';
  }
  return bestSubmission.score >= bestSubmission.maxScore ? 'full' : 'partial';
}

export default function TrainingPage() {
  const navigate = useNavigate();
  const [problems, setProblems] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [difficultyFilter, setDifficultyFilter] = useState<DifficultyFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [reloadKey, setReloadKey] = useState(0);

  const retryTrainingProblems = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadKey((prev) => prev + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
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
        if (!cancelled) {
          setProblems(unwrapList(data));
        }
      } catch (err) {
        console.error('Failed to load training problems:', err);
        if (!cancelled) {
          setError('Failed to load training problems');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void fetchTrainingProblems();
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const solvedCount = useMemo(
    () => problems.filter((item) => getProblemStatus(item) === 'full').length,
    [problems],
  );

  const filteredProblems = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    return problems.filter((item) => {
      if (normalizedQuery) {
        const matchesTitle = (item.title ?? '').toLowerCase().includes(normalizedQuery);
        const matchesEvent = (item.eventTitle ?? '').toLowerCase().includes(normalizedQuery);
        if (!matchesTitle && !matchesEvent) {
          return false;
        }
      }

      if (difficultyFilter !== 'all') {
        if ((item.difficulty ?? '').toLowerCase() !== difficultyFilter) {
          return false;
        }
      }

      if (statusFilter !== 'all') {
        const status = getProblemStatus(item);
        if (statusFilter === 'solved' && status !== 'full') {
          return false;
        }
        if (statusFilter === 'unsolved' && status === 'full') {
          return false;
        }
      }

      return true;
    });
  }, [problems, searchQuery, difficultyFilter, statusFilter]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 || difficultyFilter !== 'all' || statusFilter !== 'all';

  const clearFilters = () => {
    setSearchQuery('');
    setDifficultyFilter('all');
    setStatusFilter('all');
  };

  if (loading) {
    return (
      <>
        <PageBand>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-balance text-2xl font-semibold tracking-tight text-foreground">
                Training
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Practice with problems from past events in training mode.
              </p>
            </div>
          </div>
        </PageBand>
        <PageContainer>
          <TableSkeleton rows={6} columns={5} />
        </PageContainer>
      </>
    );
  }

  if (error) {
    return (
      <PageContainer>
        <PageErrorState message={error} onRetry={retryTrainingProblems} />
      </PageContainer>
    );
  }

  const hasDifficulties = problems.some((item) => item.difficulty);
  const progressPercent =
    problems.length > 0 ? Math.min(100, Math.round((solvedCount / problems.length) * 100)) : 0;

  return (
    <>
      <PageBand>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-balance text-2xl font-semibold tracking-tight text-foreground">
              Training
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Practice with problems from past events in training mode.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {problems.length > 0 && (
              <div className="flex items-center gap-3 rounded-md border border-border bg-card px-3 py-1.5">
                <div className="text-xs text-muted-foreground">Solved</div>
                <div className="font-mono text-xs font-semibold tabular-nums text-foreground">
                  {solvedCount} / {problems.length}
                </div>
                <div
                  className="h-1.5 w-16 overflow-hidden rounded-full bg-inset"
                  aria-hidden="true"
                >
                  <div
                    className="h-full rounded-full bg-primary transition-all duration-140"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              </div>
            )}
            <Button asChild variant="outline" size="sm">
              <Link to="/training/leaderboard">
                <Trophy className="mr-2 h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                Training leaderboard
              </Link>
            </Button>
          </div>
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
          <div className="space-y-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative w-full lg:max-w-xs">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search problems or events…"
                  aria-label="Search training problems"
                  className="h-9 pl-9 pr-8"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {hasDifficulties && (
                  <div className="flex flex-wrap items-center gap-1 rounded-md border border-border bg-card p-1">
                    {(['all', 'easy', 'medium', 'hard'] as const).map((level) => (
                      <button
                        key={level}
                        type="button"
                        aria-pressed={difficultyFilter === level}
                        onClick={() => setDifficultyFilter(level)}
                        className={cn(
                          'rounded px-2.5 py-1 text-xs font-medium capitalize transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
                          difficultyFilter === level
                            ? 'bg-primary text-primary-foreground'
                            : 'text-muted-foreground hover:bg-elevated hover:text-foreground',
                        )}
                      >
                        {level === 'all' ? 'All levels' : level}
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-1 rounded-md border border-border bg-card p-1">
                  {(['all', 'unsolved', 'solved'] as const).map((state) => (
                    <button
                      key={state}
                      type="button"
                      aria-pressed={statusFilter === state}
                      onClick={() => setStatusFilter(state)}
                      className={cn(
                        'rounded px-2.5 py-1 text-xs font-medium capitalize transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
                        statusFilter === state
                          ? 'bg-primary text-primary-foreground'
                          : 'text-muted-foreground hover:bg-elevated hover:text-foreground',
                      )}
                    >
                      {state === 'all' ? 'All status' : state}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {filteredProblems.length === 0 ? (
              <div className="rounded-md border border-dashed border-border bg-card px-6 py-12 text-center">
                <p className="text-sm font-medium text-foreground">
                  No problems match your filters
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Try adjusting your search query or clearing the active filters.
                </p>
                {hasActiveFilters && (
                  <div className="mt-4 flex justify-center">
                    <Button variant="outline" size="sm" onClick={clearFilters}>
                      Clear filters
                    </Button>
                  </div>
                )}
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
                    {filteredProblems.map((item) => {
                      const difficultyKey = (item.difficulty ?? '').toLowerCase();
                      const difficultyClass = DIFFICULTY_BADGE_CLASSES[difficultyKey] ?? '';

                      return (
                        <TableRow
                          key={`${item.eventId}-${item.documentId}`}
                          className="group cursor-pointer border-border transition-colors duration-140 hover:bg-elevated focus-within:bg-elevated"
                          onClick={() => void navigate(`/compete/${item.documentId}?mode=training`)}
                        >
                          <TableCell>
                            <Link
                              to={`/compete/${item.documentId}?mode=training`}
                              onClick={(e) => e.stopPropagation()}
                              className="font-medium text-foreground transition-colors duration-140 hover:text-primary group-hover:text-primary focus-visible:text-primary focus-visible:underline focus-visible:outline-hidden"
                            >
                              {item.title ?? 'Untitled problem'}
                            </Link>
                          </TableCell>
                          <TableCell className="text-muted-foreground">{item.eventTitle}</TableCell>
                          <TableCell className="text-center font-mono tabular-nums">
                            {item.bestSubmission?.score ?? '-'} / {item.points ?? '—'}
                          </TableCell>
                          <TableCell>
                            {item.difficulty ? (
                              <Badge
                                variant="outline"
                                className={cn(
                                  'h-5 rounded px-1.5 text-[11px] font-medium capitalize',
                                  difficultyClass,
                                )}
                              >
                                {item.difficulty}
                              </Badge>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </TableCell>
                          <TableCell className="text-center">
                            <ProblemStatusIndicator status={getProblemStatus(item)} />
                          </TableCell>
                          <TableCell>
                            <ChevronRight
                              className="h-4 w-4 text-muted-foreground/60 transition-colors duration-140 group-hover:text-primary"
                              aria-hidden="true"
                            />
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        )}
      </PageContainer>
    </>
  );
}
