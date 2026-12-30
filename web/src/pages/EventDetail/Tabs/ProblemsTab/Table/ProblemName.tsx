import { Badge } from '@/components/ui/badge';
import { TableCell } from '@/components/ui/table';
import { Link } from 'react-router-dom';

type ProblemNameProps = {
  isViewOnlyEvent: boolean;
  problemDocumentId: string;
  problemTitle: string;
  isInteractive: boolean | undefined;
  testCasesCount: number | undefined;
};

export default function ProblemName({
  isViewOnlyEvent,
  problemDocumentId,
  problemTitle,
  isInteractive,
  testCasesCount,
}: ProblemNameProps) {
  return (
    <TableCell>
      <Link
        to={
          isViewOnlyEvent
            ? `/compete/${problemDocumentId}?mode=view`
            : `/compete/${problemDocumentId}`
        }
        className="font-medium transition-colors group-hover:text-primary focus-visible:text-primary focus-visible:underline focus-visible:outline-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {problemTitle}
      </Link>
      {isInteractive && (
        <Badge variant="secondary" className="ml-2 h-5 text-[10px]">
          Interactive
        </Badge>
      )}
      {testCasesCount !== undefined && testCasesCount > 0 && (
        <span className="ml-2 font-mono text-xs tabular-nums text-muted-foreground">
          {testCasesCount} tests
        </span>
      )}
    </TableCell>
  );
}
