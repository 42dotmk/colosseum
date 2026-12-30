import { Button } from '@/components/ui/button';
import { Loader2, Play } from 'lucide-react';

type SubmitButtonProps = {
  handleSubmit: () => Promise<void>;
  isSubmitting: boolean;
  isViewMode: boolean;
};

export default function SubmitButton({
  handleSubmit,
  isSubmitting,
  isViewMode,
}: SubmitButtonProps) {
  return (
    <Button
      onClick={() => void handleSubmit()}
      disabled={isSubmitting || isViewMode}
      size="sm"
      title={isViewMode ? 'View only' : 'Run code (Ctrl+Enter)'}
    >
      {isSubmitting ? (
        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" />
      ) : (
        <Play className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
      )}
      {isViewMode ? 'View only' : isSubmitting ? 'Running...' : 'Run'}
    </Button>
  );
}
