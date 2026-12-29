import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { toast } from '@/components/ui/use-toast';
import { REST_URL } from '@/config';
import { useState } from 'react';
import { readJsonOr } from '@/lib/http';

type AskFieldProps = {
  eventId: string | undefined;
  isRegisteredForEvent: boolean;
};

export default function AskField({ eventId, isRegisteredForEvent }: AskFieldProps) {
  const [isSubmittingQuestion, setIsSubmittingQuestion] = useState(false);
  const [questionDraft, setQuestionDraft] = useState('');

  const handleAskQuestion = async () => {
    if (!eventId || !questionDraft.trim() || !isRegisteredForEvent) {
      return;
    }

    setIsSubmittingQuestion(true);

    try {
      const token = localStorage.getItem('jwt');
      const response = await fetch(`${REST_URL}/events/${eventId}/questions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: token ? `Bearer ${token}` : '',
        },
        body: JSON.stringify({
          data: {
            question: questionDraft.trim(),
          },
        }),
      });

      if (!response.ok) {
        const payload = await readJsonOr<{ error?: { message?: string } }>(response, {});
        throw new Error(payload.error?.message ?? 'Failed to submit question');
      }

      setQuestionDraft('');
      toast({
        title: 'Question submitted',
        description: 'Your question was sent to organizers and will appear once answered.',
      });
    } catch (err) {
      toast({
        title: 'Failed to submit question',
        description: err instanceof Error ? err.message : 'Please try again',
        variant: 'destructive',
      });
    } finally {
      setIsSubmittingQuestion(false);
    }
  };

  return (
    <div className="space-y-3 rounded-md border border-border bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor="event-question">Ask organizers a question</Label>
        <span className="font-mono text-xs tabular-nums text-muted-foreground">
          {questionDraft.length} / 2000
        </span>
      </div>
      <textarea
        id="event-question"
        className="min-h-24 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
        value={questionDraft}
        onChange={(e) => setQuestionDraft(e.target.value)}
        placeholder={
          isRegisteredForEvent
            ? 'Write your question here...'
            : 'Register for this event to ask organizers a question.'
        }
        maxLength={2000}
        disabled={!isRegisteredForEvent || isSubmittingQuestion}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          {isRegisteredForEvent
            ? 'Only answered questions are shown publicly in this tab.'
            : 'Register for this event to ask organizers a question.'}
        </p>
        <Button
          onClick={() => void handleAskQuestion()}
          disabled={isSubmittingQuestion || !questionDraft.trim() || !isRegisteredForEvent}
          size="sm"
        >
          {isSubmittingQuestion ? 'Submitting...' : 'Submit question'}
        </Button>
      </div>
    </div>
  );
}
