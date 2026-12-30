import BackToContests from './BackToContests';
import TimeRemaining from '../../../components/TimeRemaining';
import EventMeta from './EventMeta';
import EventRegistration from './EventRegistration';
import Title from './Title';

type HeaderProps = {
  registrationLoading: boolean;
  registrationStatus: {
    isRegistered: boolean;
    registrationOpen: boolean;
    registrationMode: 'open' | 'invite_only';
    isEligible: boolean;
    canRegister: boolean;
  } | null;
  handleRegister: () => Promise<void>;
  registrationError: string | null;
  isRegistering: boolean;
  startDate: Date;
  endDate: Date;
  visibleProblemsLength: number;
  isActive: boolean;
  isEnded: boolean;
  isUpcoming: boolean;
  title: string;
};

export default function EventDetailHeader({
  registrationLoading,
  registrationStatus,
  handleRegister,
  registrationError,
  isRegistering,
  isActive,
  isEnded,
  isUpcoming,
  title,
  startDate,
  endDate,
  visibleProblemsLength,
}: HeaderProps) {
  return (
    <div>
      <BackToContests />

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
        <div className="min-w-0 sm:flex-1">
          <Title title={title} isActive={isActive} isEnded={isEnded} isUpcoming={isUpcoming} />

          <EventMeta
            startDate={startDate}
            endDate={endDate}
            visibleProblemsLength={visibleProblemsLength}
          />
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-4">
          {isActive && <TimeRemaining endDate={endDate} variant="event-detail" />}

          <EventRegistration
            registrationLoading={registrationLoading}
            registrationError={registrationError}
            registrationStatus={registrationStatus}
            isRegistering={isRegistering}
            handleRegister={handleRegister}
          />
        </div>
      </div>
    </div>
  );
}
