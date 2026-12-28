import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Trophy } from 'lucide-react';
import { PageBand, PageContainer } from '@/components/PageBand';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { REST_URL } from '@/config';
import { readJson } from '@/lib/http';
import { cn } from '@/lib/utils';

interface TrainingLeaderboardRow {
  rank: number;
  user: {
    documentId: string;
    displayName: string;
  };
  solvedCount: number;
  totalTime: number;
}

interface TrainingLeaderboardResponse {
  totals: {
    problems: number;
  };
  leaderboard: TrainingLeaderboardRow[];
}

export default function TrainingLeaderboardPage() {
  const [data, setData] = useState<TrainingLeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchLeaderboard = async () => {
      try {
        const token = localStorage.getItem('jwt');
        const response = await fetch(`${REST_URL}/events/training-leaderboard`, {
          headers: {
            Authorization: token ? `Bearer ${token}` : '',
          },
        });

        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }

        const payload = await readJson<TrainingLeaderboardResponse>(response);
        setData(payload);
      } catch (err) {
        console.error('Failed to load training leaderboard:', err);
        setError('Failed to load leaderboard');
      } finally {
        setLoading(false);
      }
    };

    void fetchLeaderboard();
  }, []);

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

  const totalProblems = data?.totals.problems ?? 0;

  return (
    <>
      <PageBand>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              Training leaderboard
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Ranked by solved training problems from past events.
            </p>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link to="/training">Open Training</Link>
          </Button>
        </div>
      </PageBand>

      <PageContainer>
        {!data || data.leaderboard.length === 0 ? (
          <div className="rounded-md border border-dashed border-border bg-card px-6 py-12 text-center">
            <Trophy className="mx-auto mb-3 h-9 w-9 text-muted-foreground/40" />
            <p className="text-sm font-medium text-foreground">No training solutions yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Solve archived contest problems in training mode to appear on the standings.
            </p>
            <div className="mt-5 flex justify-center">
              <Button asChild variant="outline" size="sm">
                <Link to="/training">Open Training</Link>
              </Button>
            </div>
          </div>
        ) : (
          <div className="overflow-hidden rounded-md border border-border bg-card">
            <Table>
              <TableHeader className="bg-band">
                <TableRow className="border-border hover:bg-transparent">
                  <TableHead className="w-16 text-center">#</TableHead>
                  <TableHead>Participant</TableHead>
                  <TableHead className="w-56 text-right">Solved</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.leaderboard.map((row) => {
                  const progressPercent =
                    totalProblems > 0
                      ? Math.min(100, Math.round((row.solvedCount / totalProblems) * 100))
                      : 0;

                  return (
                    <TableRow
                      key={row.user.documentId}
                      className="border-border transition-colors duration-140 hover:bg-elevated"
                    >
                      <TableCell
                        className={cn(
                          'text-center font-mono tabular-nums',
                          row.rank === 1 ? 'font-semibold text-primary' : 'text-muted-foreground',
                        )}
                      >
                        {row.rank}
                      </TableCell>
                      <TableCell className="font-medium text-foreground">
                        {row.user.displayName}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end gap-3">
                          {totalProblems > 0 && (
                            <div
                              className="h-1.5 w-24 overflow-hidden rounded-full bg-inset"
                              aria-hidden="true"
                            >
                              <div
                                className="h-full rounded-full bg-primary transition-all duration-140"
                                style={{ width: `${progressPercent}%` }}
                              />
                            </div>
                          )}
                          <span className="min-w-[4.5rem] text-right font-mono text-sm tabular-nums text-foreground">
                            {row.solvedCount} / {totalProblems}
                          </span>
                        </div>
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
