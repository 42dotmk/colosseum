import { PageErrorState } from '@/components/PageState';
import { TabsContent } from '@/components/ui/tabs';
import { AlertCircle } from 'lucide-react';
import { Submission } from '../../types/Submission';
import SubmissionResult from './SubmissionResult/SubmissionResult';

type ProblemResultsTabProps = {
  submissions: Submission[];
  loadFailed: boolean;
  onReload: () => void;
  onRetry: ((submissionId: string) => void) | undefined;
  isInteractiveProblem: boolean;
};

export default function ProblemResultsTab({
  submissions,
  loadFailed,
  onReload,
  onRetry,
  isInteractiveProblem,
}: ProblemResultsTabProps) {
  return (
    <>
      <TabsContent value="results" className="mt-0 h-full">
        <div className="space-y-4">
          {loadFailed && (
            <PageErrorState message="Failed to load your submissions." onRetry={onReload} />
          )}
          {loadFailed && submissions.length === 0 ? null : submissions.length === 0 ? (
            <div className="text-center py-12">
              <AlertCircle className="h-8 w-8 text-muted-foreground/50 mx-auto mb-2" />
              <p className="text-sm text-muted-foreground">No submissions yet</p>
            </div>
          ) : (
            submissions.map((submission, subIndex) => (
              <SubmissionResult
                key={submission.documentId}
                submission={submission}
                onRetry={onRetry}
                subIndex={subIndex}
                submissionsLength={submissions.length}
                isInteractiveProblem={isInteractiveProblem}
              />
            ))
          )}
        </div>
      </TabsContent>
    </>
  );
}
