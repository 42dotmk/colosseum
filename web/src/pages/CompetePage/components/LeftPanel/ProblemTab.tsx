import Markdown from '@/components/Markdown';
import { Separator } from '@/components/ui/separator';
import { TabsContent } from '@/components/ui/tabs';
import type Language from '../../types/Language';
import { formatMemoryLimit, formatTimeLimit } from '../Header/utils';

type ProblemTabProps = {
  problemDescription: string | undefined;
  selectedLanguageObject: Language | undefined;
  testCasesLength: number;
  publicTestCasesLength: number;
};

export default function ProblemTab({
  problemDescription,
  selectedLanguageObject,
  testCasesLength,
  publicTestCasesLength,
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
              Time: {formatTimeLimit(selectedLanguageObject?.defaultMaxCpuTime)} · Mem:{' '}
              {formatMemoryLimit(selectedLanguageObject?.defaultMaxMemory)}
            </span>
          </div>
        </div>
      </TabsContent>
    </>
  );
}
