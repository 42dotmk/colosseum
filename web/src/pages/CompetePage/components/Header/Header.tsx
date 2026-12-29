import { Link } from 'react-router-dom';
import Language from '../../types/Language';
import type { Problem } from '../../types/Problem';
import BackButton from './BackButton';
import Title from './Title';
import ProblemLimits from './ProblemLimits';
import LanguageSelect from './LanguageSelect';
import SubmitButton from './SubmitButton';
import TimeRemaining from '@/components/TimeRemaining';

type ProblemProps = {
  isTrainingMode: boolean;
  isViewMode: boolean;
  problemTitle: string;
  isInteractiveProblem: boolean;
};

type LanguageProps = {
  selectedLanguageObject: Language | undefined;
  currentLanguage: string;
  setCurrentLanguage: (languageId: string) => void;
  languages: Language[];
};

type HeaderProps = {
  problemProps: ProblemProps;
  languageProps: LanguageProps;
  event: Problem['event'];
  handleSubmit: () => Promise<void>;
  isSubmitting: boolean;
};

export default function Header({
  problemProps,
  languageProps,
  event,
  handleSubmit,
  isSubmitting,
}: HeaderProps) {
  const { isTrainingMode, isViewMode, problemTitle, isInteractiveProblem } = problemProps;
  const { selectedLanguageObject, currentLanguage, setCurrentLanguage, languages } = languageProps;

  const eventPath = event ? `/event/${event.documentId}` : '/';

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3 pb-3 border-b">
        <div className="flex items-center gap-3">
          <BackButton to={isTrainingMode ? '/training' : eventPath} />
          <div>
            {event && !isTrainingMode && (
              <Link
                to={eventPath}
                className="text-xs text-muted-foreground transition-colors hover:text-foreground"
              >
                {event.title}
              </Link>
            )}
            <div className="flex items-center gap-3">
              <Title problemTitle={problemTitle} isInteractiveProblem={isInteractiveProblem} />
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!isTrainingMode && !isViewMode && event && (
            <TimeRemaining endDate={new Date(event.end)} variant="compete" />
          )}
          <ProblemLimits selectedLanguageObject={selectedLanguageObject} />
          <LanguageSelect
            currentLanguage={currentLanguage}
            setCurrentLanguage={setCurrentLanguage}
            languages={languages}
          />
          <SubmitButton
            handleSubmit={handleSubmit}
            isSubmitting={isSubmitting}
            isViewMode={isViewMode}
          />
        </div>
      </div>
    </>
  );
}
