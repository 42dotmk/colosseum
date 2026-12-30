import { Button } from '@/components/ui/button';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

const BackToTutorialsButton = () => {
  return (
    <Button asChild variant="ghost" size="sm">
      <Link to="/tutorials">
        <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
        Back to tutorials
      </Link>
    </Button>
  );
};

export default BackToTutorialsButton;
