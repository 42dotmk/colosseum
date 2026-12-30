import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function BackToContests() {
  return (
    <Link
      to="/"
      className="mb-4 inline-flex items-center gap-1 rounded-sm text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      Back to contests
    </Link>
  );
}
