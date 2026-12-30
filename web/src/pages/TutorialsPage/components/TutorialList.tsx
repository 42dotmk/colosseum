import { CardListSkeleton, PageErrorState } from '@/components/PageState';
import { Button } from '@/components/ui/button';
import type { TutorialListItem } from '../types/TutorialListItem';
import TutorialCard from './TutorialCard';

export default function TutorialList({
  tutorials,
  loading,
  error,
  onRetry,
  hasSearch = false,
  onClearSearch,
}: {
  tutorials: TutorialListItem[];
  loading: boolean;
  error: string | null;
  onRetry?: () => void;
  hasSearch?: boolean;
  onClearSearch?: () => void;
}) {
  if (loading) {
    return <CardListSkeleton rows={3} />;
  }
  if (error) {
    return <PageErrorState message={error} onRetry={onRetry} />;
  }

  return (
    <>
      {tutorials.length === 0 ? (
        <div className="rounded-md border border-dashed border-border bg-card px-6 py-12 text-center">
          <p className="text-sm font-medium text-foreground">
            {hasSearch ? 'No tutorials match your search' : 'No tutorials published yet.'}
          </p>
          {hasSearch && onClearSearch && (
            <div className="mt-4 flex justify-center">
              <Button variant="outline" size="sm" onClick={onClearSearch}>
                Clear search
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid gap-4">
          {tutorials.map((tutorial) => {
            return <TutorialCard tutorial={tutorial} key={tutorial.documentId} />;
          })}
        </div>
      )}
    </>
  );
}
