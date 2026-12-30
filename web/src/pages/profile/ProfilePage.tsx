import { PageBand, PageContainer } from '@/components/PageBand';
import { useAuth } from '@/contexts/AuthContext';
import ProfileHeader from './components/ProfileHeader';
import AccountCard from './components/AccountCard';
import PasswordCard from './components/PasswordCard';
import ParticipationHistoryCard from './components/ParticipationHistoryCard';

export default function ProfilePage() {
  const { user } = useAuth();

  if (!user) {
    return (
      <PageContainer maxWidthClass="max-w-4xl">
        <p className="text-sm text-muted-foreground">You are not logged in.</p>
      </PageContainer>
    );
  }

  return (
    <>
      <PageBand maxWidthClass="max-w-4xl">
        <ProfileHeader />
      </PageBand>

      <PageContainer maxWidthClass="max-w-4xl" className="space-y-6">
        <AccountCard />
        <PasswordCard />
        <ParticipationHistoryCard />
      </PageContainer>
    </>
  );
}
