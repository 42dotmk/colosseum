import { cn } from '@/lib/utils';
import ExecutionInput from './ExecutionInput';
import ExecutionOutput from './ExecutionOutput';
import ExecutionStatusIcon from './ExecutionStatusIcon';
import ExecutionTime from './ExecutionTime';
import HiddenExecutionDetails from './HiddenExecutionDetails';
import InteractiveOutput from './InteractiveOutput';
import { Execution } from '@/pages/CompetePage/types/Execution';

type ExecutionResultProps = {
  execution: Execution;
  index: number;
  isInteractiveProblem: boolean;
};

export default function ExecutionResult({
  execution,
  index,
  isInteractiveProblem,
}: ExecutionResultProps) {
  const isPassed = execution.processed && !!execution.passed;
  const isFailed = execution.processed && !isPassed;
  const isRunning = !execution.processed;
  const detailsVisible = !execution.testCase?.hidden && !execution.testCase?.locked;

  return (
    <div
      className={cn(
        'space-y-2 rounded-md border p-3',
        isPassed && 'border-success/40',
        isFailed && 'border-destructive/40',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 wrap-anywhere font-mono text-xs font-medium tabular-nums">
          {execution.testCase?.hidden ? 'Hidden ' : ''}
          Test {index + 1}
          {execution.testCase?.group && ` · Group ${execution.testCase.group}`}
        </span>

        <span className="shrink-0">
          <ExecutionStatusIcon isRunning={isRunning} isFailed={isFailed} isPassed={isPassed} />
        </span>
      </div>

      {execution.processed && (
        <div className="space-y-2">
          {detailsVisible && (
            <ExecutionInput isInteractiveProblem={isInteractiveProblem} execution={execution} />
          )}

          {detailsVisible ? (
            <>
              {isInteractiveProblem ? (
                <InteractiveOutput
                  isFailed={isFailed}
                  isPassed={isPassed}
                  isInteractiveProblem={isInteractiveProblem}
                  execution={execution}
                />
              ) : (
                <ExecutionOutput isPassed={isPassed} isFailed={isFailed} execution={execution} />
              )}
            </>
          ) : (
            <HiddenExecutionDetails execution={execution} />
          )}

          <ExecutionTime execution={execution} />
        </div>
      )}
    </div>
  );
}
