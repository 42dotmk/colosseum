import { TableCell } from '@/components/ui/table';
import { ProblemStatusIndicator, getProblemStatus } from '@/components/ProblemStatusIndicator';

type ProblemStats = {
  points: number | undefined;
  bestSubmission: { score: number } | null | undefined;
  solved: boolean | undefined;
};

export default function ProblemStats({ points, bestSubmission, solved }: ProblemStats) {
  return (
    <>
      <TableCell className="text-center font-mono tabular-nums">
        {bestSubmission?.score ?? '-'} / {points ?? 'N/A'}
      </TableCell>
      <TableCell className="text-center">
        <ProblemStatusIndicator status={getProblemStatus({ bestSubmission, solved })} />
      </TableCell>
    </>
  );
}
