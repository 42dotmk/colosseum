import { Info } from 'lucide-react';

export default function TrainingMode({ isTrainingMode }: { isTrainingMode: boolean }) {
  return (
    <>
      {isTrainingMode && (
        <div className="mb-3 flex items-center gap-2 rounded-md border border-primary/30 bg-primary/10 px-3 py-2 text-xs text-primary">
          <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            Training mode: submissions are treated as practice and do not affect contest
            leaderboard.
          </span>
        </div>
      )}
    </>
  );
}
