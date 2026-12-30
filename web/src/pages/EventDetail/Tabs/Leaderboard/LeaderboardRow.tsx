import { TableCell, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';

type LeaderboardRowProps = {
  row: {
    rank: number;
    user: {
      displayName: string;
    };
    solvedCount: number;
    totalScore: number;
    totalTime: number;
  };
};

export default function LeaderboardRow({ row }: LeaderboardRowProps) {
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
        {row.totalTime.toFixed(2)}
      </TableCell>
    </TableRow>
  );
}
