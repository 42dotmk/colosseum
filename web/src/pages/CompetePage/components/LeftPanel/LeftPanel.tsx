import { Card } from '@/components/ui/card';
import { Tabs } from '@/components/ui/tabs';
import TrainingNavigation from '../ProblemNavigationButtons/TrainingNavigation';

import type { Submission } from '../../types/Submission';
import type { TestCase } from '../../types/TestCase';
import type { EventProblem } from '../../types/EventProblem';
import type { Limits } from '../Header/utils';

import { useEffect } from 'react';
import TabsListComponent from './TabsListComponent';
import ProblemTab from './ProblemTab';
import TestCasesTab from './TestCasesTab';
import ProblemResultsTab from './ProblemResultsTab';

type LeftPanelProps = {
  problemDescription: string;
  isInteractiveProblem: boolean;
  limits: Limits;
  testCases: TestCase[];

  activeTab: 'description' | 'testcases' | 'results';
  setActiveTab: React.Dispatch<React.SetStateAction<'description' | 'testcases' | 'results'>>;

  submissions: Submission[];
  loadFailed: boolean;
  onReload: () => void;
  onRetry: ((submissionId: string) => void) | undefined;

  isTrainingMode: boolean;
  previousProblem: EventProblem | null;
  nextProblem: EventProblem | null;
};

export default function LeftPanel({
  problemDescription,
  isInteractiveProblem,
  limits,
  activeTab,
  setActiveTab,
  submissions,
  loadFailed,
  onReload,
  onRetry,
  isTrainingMode,
  previousProblem,
  nextProblem,
  testCases,
}: LeftPanelProps) {
  const publicTestCases = testCases.filter((tc: TestCase) => !tc.hidden && !tc.locked);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && ['1', '2', '3'].includes(e.key)) {
        e.preventDefault();

        const tabMap: Record<string, 'description' | 'testcases' | 'results'> = {
          '1': 'description',
          '2': 'testcases',
          '3': 'results',
        };

        const nextTab = tabMap[e.key];
        if (nextTab) {
          setActiveTab(nextTab);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setActiveTab]);

  return (
    <Card className="flex flex-col overflow-hidden">
      <Tabs
        value={activeTab}
        onValueChange={(value) => setActiveTab(value as 'description' | 'testcases' | 'results')}
        className="flex min-h-0 flex-1 flex-col"
      >
        <TabsListComponent submissions={submissions} />

        <div className="flex-1 overflow-auto p-4">
          <ProblemTab
            problemDescription={problemDescription}
            limits={limits}
            testCasesLength={testCases.length}
            publicTestCasesLength={publicTestCases.length}
            hasGroups={testCases.some((tc) => !!tc.group)}
          />

          <TestCasesTab
            publicTestCases={publicTestCases}
            isInteractiveProblem={isInteractiveProblem}
          />

          <ProblemResultsTab
            submissions={submissions}
            loadFailed={loadFailed}
            onReload={onReload}
            onRetry={onRetry}
            isInteractiveProblem={isInteractiveProblem}
          />
        </div>
      </Tabs>

      {isTrainingMode && (
        <TrainingNavigation previousProblem={previousProblem} nextProblem={nextProblem} />
      )}
    </Card>
  );
}
