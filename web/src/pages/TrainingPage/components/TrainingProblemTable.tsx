import { Link, useNavigate } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { getProblemStatus, ProblemStatusIndicator } from '@/components/ProblemStatusIndicator';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { TrainingProblem } from '../types';

export default function TrainingProblemTable({ problems }: { problems: TrainingProblem[] }) {
  const navigate = useNavigate();

  return (
    <div className="overflow-hidden rounded-md border border-border bg-card">
      <Table>
        <TableHeader className="bg-band">
          <TableRow className="border-border hover:bg-transparent">
            <TableHead>Problem</TableHead>
            <TableHead>Event</TableHead>
            <TableHead className="w-32 text-center">Score</TableHead>
            <TableHead className="w-20 text-center">Status</TableHead>
            <TableHead className="w-12" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {problems.map((item) => {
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
  );
}
