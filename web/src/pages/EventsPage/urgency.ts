import type { CountdownUrgency } from '@/lib/time';

export const ENDS_IN_URGENCY_CLASS: Record<CountdownUrgency, string> = {
  normal: 'text-foreground',
  soon: 'text-warning',
  critical: 'text-destructive',
  ended: 'text-muted-foreground',
};
