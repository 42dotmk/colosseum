import { PageErrorState } from '@/components/PageState';

export default function ErrorComponent({ onRetry }: { onRetry?: () => void }) {
  return (
    <div className="py-12">
      <PageErrorState
        message="Failed to load problem. Please try again later."
        onRetry={onRetry}
        backTo="/"
        backLabel="Back to contests"
      />
    </div>
  );
}
