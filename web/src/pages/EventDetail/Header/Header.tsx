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

      <div className="flex flex-wrap items-start justify-between gap-6">
        <div className="min-w-0 flex-1">
          <Title title={title} isActive={isActive} isEnded={isEnded} isUpcoming={isUpcoming} />

          <EventMeta
            startDate={startDate}
            endDate={endDate}
            visibleProblemsLength={visibleProblemsLength}
          />
        </div>

        <div className="flex shrink-0 items-center gap-4">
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
