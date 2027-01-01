import { PageErrorState } from '@/components/PageState';

export default function ErrorComponent({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="py-12">
      <PageErrorState message={message} onRetry={onRetry} backTo="/" backLabel="Back to contests" />
    </div>
  );
}
