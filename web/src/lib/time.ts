export type CountdownUrgency = 'normal' | 'soon' | 'critical' | 'ended';

const SECOND_MS = 1_000;
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

function pad2(value: number): string {
  return value.toString().padStart(2, '0');
}

export function getCountdownUrgency(target: Date, now: Date = new Date()): CountdownUrgency {
  const diffMs = target.getTime() - now.getTime();

  if (diffMs <= 0) {
    return 'ended';
  }
  if (diffMs < 15 * MINUTE_MS) {
    return 'critical';
  }
  if (diffMs < HOUR_MS) {
    return 'soon';
  }
  return 'normal';
}

const DATE_FORMAT = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const DATE_TIME_FORMAT = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

/** Leaves out the parts that start and end share, for example the date of a contest on one day. */
export function formatDateRange(
  start: Date,
  end: Date,
  { withTime = false }: { withTime?: boolean } = {},
): string {
  return (withTime ? DATE_TIME_FORMAT : DATE_FORMAT).formatRange(start, end);
}

export function formatDuration(start: Date, end: Date): string {
  const diffMs = Math.max(0, end.getTime() - start.getTime());
  const days = Math.floor(diffMs / DAY_MS);
  const hours = Math.floor((diffMs % DAY_MS) / HOUR_MS);
  const minutes = Math.floor((diffMs % HOUR_MS) / MINUTE_MS);

  if (days > 0) {
    return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  }
  if (hours > 0) {
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  }
  if (minutes > 0) {
    return `${minutes}m`;
  }
  return diffMs > 0 ? '<1m' : '0m';
}

/** To the second, so that two participants with the same score can be told apart: 1:05:09. */
export function formatElapsed(elapsedMs: number): string {
  const seconds = Math.max(0, Math.floor(elapsedMs / SECOND_MS));
  return `${Math.floor(seconds / 3600)}:${pad2(Math.floor((seconds % 3600) / 60))}:${pad2(seconds % 60)}`;
}

export interface FormatCountdownParams {
  target: Date;
  now?: Date;
  includeSeconds?: boolean;
  expiredLabel?: string;
}

export function formatCountdown({
  target,
  now = new Date(),
  includeSeconds = false,
  expiredLabel = 'Ended',
}: FormatCountdownParams): string {
  const diffMs = target.getTime() - now.getTime();

  if (diffMs <= 0) {
    return expiredLabel;
  }

  const days = Math.floor(diffMs / DAY_MS);
  const hours = Math.floor((diffMs % DAY_MS) / HOUR_MS);
  const minutes = Math.floor((diffMs % HOUR_MS) / MINUTE_MS);
  const seconds = Math.floor((diffMs % MINUTE_MS) / SECOND_MS);

  if (days > 0) {
    if (includeSeconds) {
      if (minutes > 0) {
        return `${days}d ${hours}h ${minutes}m`;
      }
      return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
    }
    return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  }

  if (hours > 0) {
    if (includeSeconds) {
      return `${hours}h ${pad2(minutes)}m ${pad2(seconds)}s`;
    }
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  }

  if (includeSeconds) {
    return `${minutes}m ${pad2(seconds)}s`;
  }
  return minutes > 0 ? `${minutes}m` : '<1m';
}
