import { Badge } from '@/components/ui/badge';
import { Link } from 'react-router-dom';

interface RelatedProblemProps {
  documentId?: string;
  title?: string;
}
const RelatedProblem = ({ documentId, title }: RelatedProblemProps) => {
  if (!documentId) return null;
  return (
    <Badge
      variant="outline"
      className="text-xs font-normal transition-colors hover:border-primary/50 hover:text-primary"
    >
      <Link
        to={`/compete/${documentId}`}
        className="focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
      >
        Related problem: {title ?? 'Open'}
      </Link>
    </Badge>
  );
};

export default RelatedProblem;
