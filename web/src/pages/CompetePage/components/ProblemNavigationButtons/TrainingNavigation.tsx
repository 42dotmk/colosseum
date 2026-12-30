import { EventProblem } from '../../types/EventProblem';
import TrainingNavigationButton from './TrainingNavigationButton';

export default function TrainingNavigation({
  previousProblem,
  nextProblem,
}: {
  previousProblem: EventProblem | null;
  nextProblem: EventProblem | null;
}) {
  return (
    <div className="border-t border-border px-4 py-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex justify-start">
          {previousProblem && (
            <TrainingNavigationButton text="Previous" problem={previousProblem} symbol="←" />
          )}
        </div>

        <div className="flex justify-end">
          {nextProblem && <TrainingNavigationButton text="Next" problem={nextProblem} symbol="→" />}
        </div>
      </div>
    </div>
  );
}
