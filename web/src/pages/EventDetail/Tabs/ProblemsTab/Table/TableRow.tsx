import { useNavigate } from 'react-router-dom';
import { TableCell, TableRow } from '@/components/ui/table';
import type { ProblemStatus } from '@/components/ProblemStatusIndicator';
import { Problem } from '@/pages/EventDetail/types';
import { ChevronRight } from 'lucide-react';
import ProblemName from './ProblemName';
import ProblemStats from './ProblemStats';

type TableRowProps = {
  problem: Problem;
  index: number;
  isRegisteredForEvent: boolean;
  isViewOnlyEvent: boolean;
  problemStatus: ProblemStatus | undefined;
};

export default function TableRowComponent({
  problem,
  index,
  isRegisteredForEvent,
  isViewOnlyEvent,
  problemStatus,
}: TableRowProps) {
  const navigate = useNavigate();

  function handleRowClick() {
    if (!isRegisteredForEvent && !isViewOnlyEvent) {
      return;
    }
    const target = isViewOnlyEvent
      ? `/compete/${problem.documentId}?mode=view`
      : `/compete/${problem.documentId}`;
    void navigate(target);
  }

  return (
    <TableRow
      key={problem.documentId}
      className="group cursor-pointer border-border transition-colors duration-140 hover:bg-elevated focus-within:bg-elevated"
      onClick={handleRowClick}
    >
      <TableCell className="text-center font-mono tabular-nums text-muted-foreground">
        {index + 1}
      </TableCell>

      <ProblemName
        isViewOnlyEvent={isViewOnlyEvent}
        isInteractive={problem.isInteractive}
        problemDocumentId={problem.documentId}
        problemTitle={problem.title}
        testCasesCount={problem.testCases?.length}
      />
      <ProblemStats
        points={problem.points}
        difficulty={problem.difficulty}
        problemStatus={problemStatus}
        lastSubmission={problem.lastSubmission}
      />
      <TableCell>
        <ChevronRight
          className="h-4 w-4 text-muted-foreground/50 transition-colors group-hover:text-primary"
          aria-hidden="true"
        />
      </TableCell>
    </TableRow>
  );
}
