import { PageErrorState, TableSkeleton } from '@/components/PageState';
import { Table, TableBody } from '@/components/ui/table';
import { TabsContent } from '@/components/ui/tabs';
import NotRegistered from './NotRegistered';
import NoProblems from './NoProblems';
import TableHeaderComponent from './Table/TableHeader';
import TableRowComponent from './Table/TableRow';
import type { Problem, RegistrationStatus } from '../../types';

type ProblemsTabProps = {
  registrationStatus: RegistrationStatus | null;
  registrationError: string | null;
  onRetry: () => void;
  isViewOnlyEvent: boolean;
  visibleProblems: Problem[];
  isUpcoming: boolean;
};

export default function ProblemsTab({
  registrationStatus,
  registrationError,
  onRetry,
  isViewOnlyEvent,
  visibleProblems,
  isUpcoming,
}: ProblemsTabProps) {
  const isRegisteredForEvent = !!registrationStatus?.isRegistered;

  return (
    <TabsContent value="problems" className="mt-0">
      {!isViewOnlyEvent && !registrationStatus ? (
        registrationError ? (
          <PageErrorState message={registrationError} onRetry={onRetry} />
        ) : (
          <TableSkeleton rows={4} columns={4} />
        )
      ) : !isRegisteredForEvent && !isViewOnlyEvent ? (
        <NotRegistered />
      ) : visibleProblems.length === 0 ? (
        <NoProblems isUpcoming={isUpcoming} />
      ) : (
        <div className="overflow-hidden rounded-md border border-border bg-card">
          <Table>
            <TableHeaderComponent />
            <TableBody>
              {visibleProblems.map((problem, index) => (
                <TableRowComponent
                  key={problem.documentId}
                  problem={problem}
                  index={index}
                  isRegisteredForEvent={isRegisteredForEvent}
                  isViewOnlyEvent={isViewOnlyEvent}
                />
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </TabsContent>
  );
}
