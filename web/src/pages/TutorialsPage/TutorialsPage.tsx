import { PageBand, PageContainer } from '@/components/PageBand';
import useTutorials from './hooks/useTutorials';
import Title from './components/Title';
import TutorialList from './components/TutorialList';

export default function TutorialsPage() {
  const [tutorials, loading, error] = useTutorials();

  return (
    <>
      <PageBand>
        <Title />
      </PageBand>

      <PageContainer>
        <TutorialList tutorials={tutorials} loading={loading} error={error} />
      </PageContainer>
    </>
  );
}
