import { TestCase } from '../../types/TestCase';
import CopyButton from '../CopyButton';

type PublicTestCaseProps = {
  tc: TestCase;
  index: number;
  isInteractiveProblem: boolean;
};

export default function PublicTestCase({ tc, index, isInteractiveProblem }: PublicTestCaseProps) {
  return (
    <div className="space-y-2 rounded-md border border-border bg-band/40 p-3">
      <div className="font-mono text-xs font-medium tabular-nums text-muted-foreground">
        Test {index + 1}
        {tc.group && ` · Group ${tc.group}`}
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between">
          <div className="text-xs text-muted-foreground">Input</div>
          <CopyButton value={tc.input} label="test input" />
        </div>
        <pre className="overflow-x-auto rounded bg-inset p-2 font-mono text-xs">{tc.input}</pre>
      </div>

      {!isInteractiveProblem && (
        <div>
          <div className="mb-1 flex items-center justify-between">
            <div className="text-xs text-muted-foreground">Expected</div>
            <CopyButton value={tc.output} label="expected output" />
          </div>
          <pre className="overflow-x-auto rounded bg-inset p-2 font-mono text-xs">{tc.output}</pre>
        </div>
      )}
    </div>
  );
}
