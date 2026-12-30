import { cn } from '@/lib/utils';
import { Execution } from '@/pages/CompetePage/types/Execution';
import CopyButton from '../../../CopyButton';

type ExecutionOutputProps = {
  isPassed: boolean;
  isFailed: boolean;
  execution: Execution;
};

export default function ExecutionOutput({ isPassed, isFailed, execution }: ExecutionOutputProps) {
  return (
    <>
      <div>
        <div className="flex items-center justify-between mb-1">
          <div className="text-xs text-muted-foreground">Output</div>
          <CopyButton value={execution.stdout ?? ''} label="output" />
        </div>
        <pre
          className={cn(
            'overflow-x-auto rounded p-2 font-mono text-xs',
            isPassed ? 'bg-success/10 text-success' : 'bg-destructive/10 text-destructive',
          )}
        >
          {execution.stdout || '(empty)'}
        </pre>
      </div>

      {execution.stderr && isFailed && (
        <div>
          <div className="flex items-center justify-between mb-1">
            <div className="text-xs text-destructive">Error</div>
            <CopyButton value={execution.stderr ?? ''} label="error output" />
          </div>
          <pre className="text-xs bg-destructive/10 text-destructive p-2 rounded font-mono overflow-x-auto">
            {execution.stderr}
          </pre>
        </div>
      )}
    </>
  );
}
