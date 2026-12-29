import { Button } from '@/components/ui/button';
import { EventProblem } from '../../types/EventProblem';
import { useNavigate } from 'react-router-dom';

export default function TrainingNavigationButton({
  problem,
  text,
  symbol,
}: {
  problem: EventProblem;
  text: string;
  symbol: string;
}) {
  const navigate = useNavigate();

  return (
    <>
      {problem ? (
        <Button
          variant="outline"
          size="sm"
          className="w-full justify-start overflow-hidden sm:w-auto sm:max-w-[16rem]"
          onClick={() => void navigate(`/compete/${problem.documentId}?mode=training`)}
        >
          <span className="mr-2 shrink-0" aria-hidden="true">
            {symbol}
          </span>
          <span className="truncate">
            {text}: {problem.title}
          </span>
        </Button>
      ) : null}
    </>
  );
}
