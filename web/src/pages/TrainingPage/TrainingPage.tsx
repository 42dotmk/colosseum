import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Trophy } from 'lucide-react';
import { PageBand, PageContainer, PageTitle } from '@/components/PageBand';
import { EmptyState, PageErrorState, TableSkeleton } from '@/components/PageState';
import { getProblemStatus } from '@/components/ProblemStatusIndicator';
import { REST_URL } from '@/config';
import { Button } from '@/components/ui/button';
import { authHeaders, readJson, unwrapList } from '@/lib/http';
import TrainingFilters from './components/TrainingFilters';
import TrainingProblemTable from './components/TrainingProblemTable';
import type { StatusFilter, TrainingProblem } from './types';

export default function TrainingPage() {
  const [problems, setProblems] = useState<TrainingProblem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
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
        const response = await fetch(`${REST_URL}/training`, {
          headers: authHeaders(),
        });

        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }

        const data = await readJson<{ data?: TrainingProblem[] } | TrainingProblem[]>(response);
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
  }, [problems, searchQuery, statusFilter]);

  const clearFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
  };

  if (loading) {
    return (
      <>
        <PageBand>
          <PageTitle
            title="Training"
            description="Practice with problems from past events in training mode."
          />
        </PageBand>
        <PageContainer>
          <TableSkeleton rows={6} columns={4} />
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

  const progressPercent =
    problems.length > 0 ? Math.min(100, Math.round((solvedCount / problems.length) * 100)) : 0;

  return (
    <>
      <PageBand>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <PageTitle
            title="Training"
            description="Practice with problems from past events in training mode."
          />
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
          <EmptyState
            title="No training problems available yet"
            description="Problems from past events appear here automatically once a contest ends."
            actions={
              <Button asChild variant="outline" size="sm">
                <Link to="/">View contests</Link>
              </Button>
            }
          />
        ) : (
          <div className="space-y-4">
            <TrainingFilters
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              statusFilter={statusFilter}
              onStatusChange={setStatusFilter}
            />

            {filteredProblems.length === 0 ? (
              <EmptyState
                title="No problems match your filters"
                description="Try adjusting your search query or clearing the active filters."
                actions={
                  <Button variant="outline" size="sm" onClick={clearFilters}>
                    Clear filters
                  </Button>
                }
              />
            ) : (
              <TrainingProblemTable problems={filteredProblems} />
            )}
          </div>
        )}
      </PageContainer>
    </>
  );
}
