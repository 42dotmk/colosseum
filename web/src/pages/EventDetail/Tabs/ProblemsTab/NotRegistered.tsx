import { FileText } from 'lucide-react';

export default function NotRegistered() {
  return (
    <div className="rounded-md border border-dashed border-border bg-card px-6 py-12 text-center">
      <FileText className="mx-auto mb-3 h-10 w-10 text-muted-foreground/30" aria-hidden="true" />
      <h2 className="mb-1 font-medium">Registration required</h2>
      <p className="text-sm text-muted-foreground">
        Register for this event to access and solve problems.
      </p>
    </div>
  );
}
