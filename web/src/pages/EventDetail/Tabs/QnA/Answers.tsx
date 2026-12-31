import { EventQuestion } from '../../types';

type AnswersProps = {
  questionsLoading: boolean;
  questionsError: string | null;
  questions: EventQuestion[];
};

export default function Answers({ questionsLoading, questionsError, questions }: AnswersProps) {
  return (
    <div className="rounded-md border border-border bg-card p-4">
      {questionsLoading ? (
        <div
          role="status"
          aria-label="Loading questions"
          className="flex items-center justify-center py-8"
        >
          <div
            className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent"
            aria-hidden="true"
          />
          <span className="sr-only">Loading questions…</span>
        </div>
      ) : questionsError && questions.length === 0 ? (
        <p role="alert" className="text-sm text-destructive">
          {questionsError}
        </p>
      ) : questions.length === 0 ? (
        <p className="text-sm text-muted-foreground">No answered questions yet.</p>
      ) : (
        <div className="space-y-4">
          {questions.map((item) => (
            <div
              key={item.documentId}
              className="space-y-3 rounded-md border border-border bg-band/50 p-4"
            >
              <div>
                <p className="mb-1 text-xs uppercase tracking-wide text-muted-foreground">
                  Question
                </p>
                <p className="text-sm">{item.question}</p>
              </div>
              <div>
                <p className="mb-1 text-xs uppercase tracking-wide text-muted-foreground">Answer</p>
                <p className="text-sm">{item.answer}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Answered by {item.answeredBy?.displayName ?? 'organizer'}
                  {item.answeredAt ? ` • ${new Date(item.answeredAt).toLocaleString()}` : ''}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
