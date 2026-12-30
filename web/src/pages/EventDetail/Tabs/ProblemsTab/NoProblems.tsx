import { FileText } from 'lucide-react';

export default function NoProblems({ isUpcoming }: { isUpcoming: boolean }) {
  return (
    <div className="rounded-md border border-dashed border-border bg-card px-6 py-12 text-center">
      <FileText className="mx-auto mb-3 h-10 w-10 text-muted-foreground/30" aria-hidden="true" />
      <h2 className="mb-1 font-medium">No problems yet</h2>
      <p className="text-sm text-muted-foreground">
        {isUpcoming
          ? 'Problems will be revealed when the contest starts'
          : 'No problems have been added to this contest'}
      </p>
    </div>
  );
}
