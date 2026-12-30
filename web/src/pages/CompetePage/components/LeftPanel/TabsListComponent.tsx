import { TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Submission } from '../../types/Submission';

type TabsListComponentProps = {
  isViewMode: boolean;
  submissions: Submission[];
};

export default function TabsListComponent({ isViewMode, submissions }: TabsListComponentProps) {
  return (
    <>
      <div className="border-b border-border bg-band px-4 py-1.5">
        <TabsList className="h-8 border-b-0">
          <TabsTrigger value="description" title="Problem (Alt+1)" className="h-7 px-3 text-xs">
            Problem
          </TabsTrigger>

          <TabsTrigger value="testcases" title="Tests (Alt+2)" className="h-7 px-3 text-xs">
            Tests
          </TabsTrigger>

          {!isViewMode && (
            <TabsTrigger value="results" title="Results (Alt+3)" className="h-7 px-3 text-xs">
              Results
              {submissions.length > 0 && (
                <span className="ml-1.5 font-mono text-xs tabular-nums text-muted-foreground">
                  ({submissions.length})
                </span>
              )}
            </TabsTrigger>
          )}
        </TabsList>
      </div>
    </>
  );
}
