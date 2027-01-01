import Markdown from '@/components/Markdown';
import { Separator } from '@/components/ui/separator';
import { TabsContent } from '@/components/ui/tabs';
import { formatMemoryLimit, formatTimeLimit, type Limits } from '../Header/utils';

type ProblemTabProps = {
  problemDescription: string | undefined;
  limits: Limits;
  testCasesLength: number;
  publicTestCasesLength: number;
  hasGroups: boolean;
};

export default function ProblemTab({
  problemDescription,
  limits,
  testCasesLength,
  publicTestCasesLength,
  hasGroups,
}: ProblemTabProps) {
  return (
    <>
      <TabsContent value="description" className="mt-0 h-full">
        <div className="space-y-4">
          {/* problem description - colors come from Markdown (light prose, dark:prose-invert) */}
          <Markdown content={problemDescription ?? ''} className="prose-sm" />

          <Separator />

          {/* Test cases & mobile limits */}
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs tabular-nums text-muted-foreground">
            <span>
              {testCasesLength} test cases ({publicTestCasesLength} visible)
            </span>
            <span className="md:hidden">
              Time: {formatTimeLimit(limits.maxCpuTime)} · Mem:{' '}
              {formatMemoryLimit(limits.maxMemory)}
            </span>
          </div>
          {hasGroups && (
            <p className="text-xs text-muted-foreground">
              Test cases of the same group only give points if all of them pass. During the contest,
              hidden ones may not count yet.
            </p>
          )}
        </div>
      </TabsContent>
    </>
  );
}
