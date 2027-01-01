import { Execution } from '@/pages/CompetePage/types/Execution';
import ExecutionResult from './ExecutionResult/ExecutionResult';
import SubmissionHeader from './SubmissionHeader';
import SubmissionStatusBadge from './SubmissionStatusBadge';
import { Submission } from '@/pages/CompetePage/types/Submission';
import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { getEditorLanguage } from '@/pages/CompetePage/editorLanguage';
import CopyButton from '../../CopyButton';
import HighlightedCode from './HighlightedCode';

type SubmissionResultProps = {
  submission: Submission;
  onRetry: ((submissionId: string) => void) | undefined;
  subIndex: number;
  submissionsLength: number;
  isInteractiveProblem: boolean;
};

export default function SubmissionResult({
  submission,
  onRetry,
  subIndex,
  submissionsLength,
  isInteractiveProblem,
}: SubmissionResultProps) {
  const [showCode, setShowCode] = useState(true);
  const [showExecutionDetails, setShowExecutionDetails] = useState(subIndex === 0);

  const visibleCode = submission.metadata?.userCode ?? submission.code;

  const sortExecutionsForDisplay = (executions: Execution[]) => {
    const rank = (execution: Execution) => {
      const hidden = !!execution.testCase?.hidden;
      const locked = !!execution.testCase?.locked;

      if (!hidden && !locked) return 0;
      if (!hidden && locked) return 1;
      if (hidden && !locked) return 2;
      return 3;
    };

    return [...executions].sort((left, right) => rank(left) - rank(right));
  };

  const executions = sortExecutionsForDisplay(submission.executions);

  const passedCount = executions.filter((exec: Execution) => exec.passed).length;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between p-2.5 bg-secondary/50 rounded-lg">
        <SubmissionHeader
          submissionsLength={submissionsLength}
          subIndex={subIndex}
          submission={submission}
          score={submission.score}
          maxScore={submission.maxScore}
          hasUnprocessed={submission.running}
        />

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowExecutionDetails((prev) => !prev)}
            aria-expanded={showExecutionDetails}
            aria-label={
              showExecutionDetails ? 'Hide submission details' : 'Show submission details'
            }
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-elevated hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          >
            {showExecutionDetails ? (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          <SubmissionStatusBadge
            judged={submission.judged}
            onRetry={onRetry && (() => onRetry(submission.documentId))}
            executionsLength={executions.length}
            passedCount={passedCount}
            hasUnprocessed={submission.running}
          />
        </div>
      </div>

      {showExecutionDetails && (
        <div className="space-y-2 ml-3 pl-3 border-l">
          <div className="rounded-lg border bg-muted/30">
            <div className="flex items-center justify-between px-3 py-2">
              <span className="text-sm font-medium">Code</span>

              <div className="flex items-center gap-1">
                <CopyButton value={visibleCode} label="code" />
                <button
                  type="button"
                  onClick={() => setShowCode((prev) => !prev)}
                  aria-expanded={showCode}
                  aria-label={showCode ? 'Hide submitted code' : 'Show submitted code'}
                  className="inline-flex h-7 w-7 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-elevated hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {showCode ? (
                    <ChevronUp className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {showCode && (
              <HighlightedCode
                code={visibleCode}
                language={getEditorLanguage(submission.language?.codeName)}
              />
            )}
          </div>

          {executions.map((execution, index) => (
            <ExecutionResult
              key={execution.documentId}
              execution={execution}
              index={index}
              isInteractiveProblem={isInteractiveProblem}
            />
          ))}
        </div>
      )}
    </div>
  );
}
