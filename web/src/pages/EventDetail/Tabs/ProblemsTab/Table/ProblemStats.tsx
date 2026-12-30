import { TableCell } from '@/components/ui/table';
import { ProblemStatusIndicator, type ProblemStatus } from '@/components/ProblemStatusIndicator';
import { cn } from '@/lib/utils';
import { getDifficultyColor } from '@/pages/EventDetail/utils';

type ProblemStats = {
  difficulty: string | undefined;
  points: number | undefined;
  problemStatus: ProblemStatus | undefined;
  lastSubmission?: {
    score: number;
    maxScore: number;
  } | null;
};

export default function ProblemStats({
  difficulty,
  points,
  problemStatus,
  lastSubmission,
}: ProblemStats) {
  return (
    <>
      <TableCell className="text-center">
        <span className={cn('text-sm font-medium', getDifficultyColor(difficulty))}>
          {difficulty ?? '—'}
        </span>
      </TableCell>
      <TableCell className="text-center font-mono tabular-nums">
        {lastSubmission?.score ?? '-'} / {points ?? 'N/A'}
      </TableCell>
      <TableCell className="text-center">
        <ProblemStatusIndicator status={problemStatus} />
      </TableCell>
    </>
  );
}
