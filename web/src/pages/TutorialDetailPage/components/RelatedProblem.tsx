import { Badge } from '@/components/ui/badge';
import { Link } from 'react-router-dom';
import type { TutorialDetail } from '../types/TutorialDetail';

interface RelatedProblemProps {
  problem: NonNullable<TutorialDetail['relatedProblem']>;
}

const RelatedProblem = ({ problem }: RelatedProblemProps) => {
  const hasEnded = new Date(problem.event.end) < new Date();
  return (
    <Badge
      variant="outline"
      className="text-xs font-normal transition-colors hover:border-primary/50 hover:text-primary"
    >
      <Link
        to={`/compete/${problem.documentId}${hasEnded ? '?mode=training' : ''}`}
        className="focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
      >
        Related problem: {problem.title ?? 'Open'}
      </Link>
    </Badge>
  );
};

export default RelatedProblem;
