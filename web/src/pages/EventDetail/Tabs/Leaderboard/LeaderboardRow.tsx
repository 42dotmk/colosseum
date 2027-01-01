import { TableCell, TableRow } from '@/components/ui/table';
import { formatElapsed } from '@/lib/time';
import { cn } from '@/lib/utils';

type LeaderboardRowProps = {
  row: {
    rank: number;
    user: {
      displayName: string;
    };
    solvedCount: number;
    totalScore: number;
    reachedAt: number | null;
  };
  eventStart: string | undefined;
};

export default function LeaderboardRow({ row, eventStart }: LeaderboardRowProps) {
  return (
    <TableRow className="border-border transition-colors duration-140 hover:bg-elevated">
      <TableCell
        className={cn(
          'text-center font-mono tabular-nums',
          row.rank === 1 ? 'font-semibold text-primary' : 'text-muted-foreground',
        )}
      >
        {row.rank}
      </TableCell>
      <TableCell className="font-medium">{row.user.displayName}</TableCell>
      <TableCell className="text-center font-mono tabular-nums">{row.solvedCount}</TableCell>
      <TableCell className="text-center font-mono tabular-nums">
        {row.totalScore.toFixed(2)}
      </TableCell>
      <TableCell className="text-center font-mono tabular-nums">
        {row.reachedAt !== null && eventStart
          ? formatElapsed(row.reachedAt - new Date(eventStart).getTime())
          : '–'}
      </TableCell>
    </TableRow>
  );
}
