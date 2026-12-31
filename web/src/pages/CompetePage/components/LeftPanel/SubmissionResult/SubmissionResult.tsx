import { Execution } from '@/pages/CompetePage/types/Execution';
import ExecutionResult from './ExecutionResult/ExecutionResult';
import SubmissionHeader from './SubmissionHeader';
import SubmissionStatusBadge from './SubmissionStatusBadge';
import { Submission } from '@/pages/CompetePage/types/Submission';
import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import SyntaxHighlighter from 'react-syntax-highlighter';
import { oneDark, oneLight } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { useTheme } from '@/contexts/ThemeContext';
import CopyButton from '../../CopyButton';

type SubmissionResultProps = {
  submission: Submission;
  subIndex: number;
  executionOverrides: Record<string, Execution[]>;
  isExecutionPassed: (exec: Execution) => boolean;
  submissionsLength: number;
  isInteractiveProblem: boolean;
};

export default function SubmissionResult({
  submission,
  subIndex,
  executionOverrides,
  isExecutionPassed,
  submissionsLength,
  isInteractiveProblem,
}: SubmissionResultProps) {
  const [showCode, setShowCode] = useState(true);
  const [showExecutionDetails, setShowExecutionDetails] = useState(subIndex === 0);
  const { theme } = useTheme();

  const visibleCode =
    (submission.metadata as { userCode?: string } | undefined)?.userCode ?? submission.code;

  const getSubmissionExecutions = (submission: Submission) =>
    executionOverrides[submission.documentId]?.length
      ? (executionOverrides[submission.documentId] ?? [])
      : (submission.executions ?? []);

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

  const executions = sortExecutionsForDisplay(getSubmissionExecutions(submission));

  const hasUnprocessed = executions.some((exec: Execution) => !exec.processed);
  const hasQueueFailure = executions.some(
    (exec: Execution) =>
      typeof exec.stderr === 'string' && exec.stderr.includes('Queue publish failed'),
  );

  const passedCount = executions.filter((exec: Execution) => isExecutionPassed(exec)).length;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between p-2.5 bg-secondary/50 rounded-lg">
        <SubmissionHeader
          submissionsLength={submissionsLength}
          subIndex={subIndex}
          submission={submission}
          score={submission.score}
          maxScore={submission.maxScore}
          hasUnprocessed={hasUnprocessed}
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
            executionsLength={executions.length}
            passedCount={passedCount}
            hasUnprocessed={hasUnprocessed}
            hasQueueFailure={hasQueueFailure}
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
              <SyntaxHighlighter
                language={submission.language?.name.toLowerCase()}
                style={theme === 'dark' ? oneDark : oneLight}
                customStyle={{
                  margin: 0,
                  padding: '1rem',
                  borderRadius: '0.5rem',
                  fontSize: '0.875rem',
                  background: 'hsl(var(--inset))',
                }}
                codeTagProps={{
                  style: {
                    background: 'transparent',
                  },
                }}
              >
                {visibleCode}
              </SyntaxHighlighter>
            )}
          </div>

          {executions.map((execution, index) => (
            <ExecutionResult
              key={execution.documentId}
              execution={execution}
              index={index}
              isInteractiveProblem={isInteractiveProblem}
              isExecutionPassed={isExecutionPassed}
            />
          ))}
        </div>
      )}
    </div>
  );
}
