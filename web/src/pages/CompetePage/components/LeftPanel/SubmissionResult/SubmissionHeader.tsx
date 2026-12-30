import { Submission } from '@/pages/CompetePage/types/Submission';
import { cn } from '@/lib/utils';

type SubmissionHeaderProps = {
  submission: Submission;
  subIndex: number;
  submissionsLength: number;
  score: number;
  maxScore: number;
  hasUnprocessed: boolean;
};

export default function SubmissionHeader({
  submission,
  subIndex,
  submissionsLength,
  score,
  maxScore,
  hasUnprocessed,
}: SubmissionHeaderProps) {
  return (
    <div>
      <p className="font-mono text-sm font-medium tabular-nums">#{submissionsLength - subIndex}</p>
      <p className="text-xs tabular-nums text-muted-foreground">
        {new Date(submission.createdAt).toLocaleTimeString()} • {submission.language?.name}
      </p>
      {hasUnprocessed ? (
        <div className="flex items-center gap-2">
          <span className="text-muted-foreground">Evaluating</span>

          <div className="relative -bottom-1 flex items-center gap-1" aria-hidden="true">
            <div className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground" />
            <div
              className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground"
              style={{ animationDelay: '0.1s' }}
            />
            <div
              className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground"
              style={{ animationDelay: '0.2s' }}
            />
          </div>
        </div>
      ) : (
        <p
          className={cn(
            'text-base font-semibold tabular-nums',
            maxScore === 0
              ? 'text-muted-foreground'
              : score === maxScore
                ? 'text-success'
                : score <= 0
                  ? 'text-destructive'
                  : 'text-warning',
          )}
        >
          Score: {score} / {maxScore} pts
        </p>
      )}
    </div>
  );
}
