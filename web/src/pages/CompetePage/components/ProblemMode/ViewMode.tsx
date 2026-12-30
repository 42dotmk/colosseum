import { Eye } from 'lucide-react';

export default function ViewMode({ isViewMode }: { isViewMode: boolean }) {
  return (
    <>
      {isViewMode && (
        <div className="mb-3 flex items-center gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning">
          <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            This problem is opened in view mode from a past event. Submissions are disabled.
          </span>
        </div>
      )}
    </>
  );
}
