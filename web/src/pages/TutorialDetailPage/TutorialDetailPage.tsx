import { useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { PageBand, PageContainer } from '@/components/PageBand';

import { resolveThumbnail } from './utils/resolveThumbnail';
import useTutorialDetail from './hooks/useTutorialDetail';

import BackToTutorialsButton from './components/BackToTutorialsButton';
import TutorialThumbnail from './components/TutorialThumbnail';
import TutorialContent from './components/TutorialContent';
import Loading from './components/Loading';
import ErrorState from './components/ErrorState';
import TutorialDetails from './components/TutorialDetails';

export default function TutorialDetailPage() {
  const { tutorialId } = useParams();
  const { tutorial, loading, error } = useTutorialDetail(tutorialId);

  const thumbnail = useMemo(() => resolveThumbnail(tutorial), [tutorial]);

  if (loading) {
    return (
      <PageContainer maxWidthClass="max-w-4xl">
        <Loading />
      </PageContainer>
    );
  }

  if (error || !tutorial) {
    return (
      <PageContainer maxWidthClass="max-w-4xl">
        <ErrorState error={error} />
      </PageContainer>
    );
  }

  return (
    <>
      <PageBand maxWidthClass="max-w-4xl" innerClassName="space-y-4">
        <BackToTutorialsButton />
        <TutorialDetails
          title={tutorial.title}
          readTimeMinutes={tutorial.readTimeMinutes}
          summary={tutorial.summary}
          relatedProblem={tutorial.relatedProblem}
        />
      </PageBand>

      <PageContainer maxWidthClass="max-w-4xl" className="space-y-6">
        <TutorialThumbnail
          src={thumbnail}
          alt={tutorial.title}
          className="h-64 w-full rounded-md border border-border object-cover"
        />
        <TutorialContent content={tutorial.content} className="prose-sm" />
      </PageContainer>
    </>
  );
}
