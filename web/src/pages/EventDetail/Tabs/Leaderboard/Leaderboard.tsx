import { Table, TableBody } from '@/components/ui/table';
import { TabsContent } from '@/components/ui/tabs';
import { PageErrorState, TableSkeleton } from '@/components/PageState';
import LeaderboardHeader from './LeaderboardHeader';
import LeaderboardRow from './LeaderboardRow';
import { useCallback, useEffect, useState } from 'react';
import { LeaderboardResponse } from '../../types';
import { REST_URL } from '@/config';
import { Trophy } from 'lucide-react';
import { readJson } from '@/lib/http';

type LeaderboardProps = {
  activeTab: string;
  eventId: string | undefined;
};

export default function Leaderboard({ activeTab, eventId }: LeaderboardProps) {
  const [leaderboardLoading, setLeaderboardLoading] = useState(true);
  const [leaderboardError, setLeaderboardError] = useState<string | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardResponse | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const retryLeaderboard = useCallback(() => {
    setLeaderboardLoading(true);
    setLeaderboardError(null);
    setReloadKey((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (!eventId || activeTab !== 'leaderboard') {
      return;
    }

    let cancelled = false;
    const fetchLeaderboard = async () => {
      try {
        const token = localStorage.getItem('jwt');
        const response = await fetch(`${REST_URL}/events/${eventId}/leaderboard`, {
          headers: {
            Authorization: token ? `Bearer ${token}` : '',
          },
        });

        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }

        const data = await readJson<LeaderboardResponse>(response);
        if (!cancelled) {
          setLeaderboard(data);
          setLeaderboardError(null);
        }
      } catch (err) {
        console.error('Failed to load leaderboard:', err);
        if (!cancelled) {
          setLeaderboardError('Failed to load leaderboard');
        }
      } finally {
        if (!cancelled) {
          setLeaderboardLoading(false);
        }
      }
    };

    void fetchLeaderboard();
    return () => {
      cancelled = true;
    };
  }, [eventId, activeTab, reloadKey]);

  return (
    <TabsContent value="leaderboard" className="mt-0">
      {leaderboardLoading ? (
        <TableSkeleton rows={5} columns={5} />
      ) : leaderboardError ? (
        <PageErrorState message={leaderboardError} onRetry={retryLeaderboard} />
      ) : leaderboard?.leaderboardAvailable === false ? (
        <div className="rounded-md border border-border bg-card px-6 py-16 text-center">
          <Trophy className="mx-auto mb-3 h-10 w-10 text-muted-foreground/30" aria-hidden="true" />
          <h2 className="mb-1 font-medium">Leaderboard locked</h2>
          <p className="text-sm text-muted-foreground">
            Leaderboard will be available when the contest starts.
          </p>
        </div>
      ) : !leaderboard || leaderboard.leaderboard.length === 0 ? (
        <div className="rounded-md border border-border bg-card px-6 py-16 text-center">
          <Trophy className="mx-auto mb-3 h-10 w-10 text-muted-foreground/30" aria-hidden="true" />
          <h2 className="mb-1 font-medium">Leaderboard</h2>
          <p className="text-sm text-muted-foreground">
            Rankings will appear here once participants start solving problems
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-md border border-border bg-card">
          <Table>
            <LeaderboardHeader />
            <TableBody>
              {leaderboard.leaderboard.map((row) => (
                <LeaderboardRow key={row.user.documentId} row={row} />
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </TabsContent>
  );
}
