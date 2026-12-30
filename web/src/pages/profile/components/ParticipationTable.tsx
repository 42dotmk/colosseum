import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ParticipationEvent, ParticipationRecord } from '../types/Profile';

const getEventState = (
  event?: ParticipationEvent,
): 'Upcoming' | 'Live' | 'Finished' | 'Unknown' => {
  if (!event?.start || !event.end) {
    return 'Unknown';
  }

  const now = Date.now();
  const start = new Date(event.start).getTime();
  const end = new Date(event.end).getTime();

  if (Number.isNaN(start) || Number.isNaN(end)) {
    return 'Unknown';
  }

  if (now < start) {
    return 'Upcoming';
  }

  if (now > end) {
    return 'Finished';
  }

  return 'Live';
};

function EventStateBadge({ state }: { state: ReturnType<typeof getEventState> }) {
  switch (state) {
    case 'Live':
      return (
        <Badge variant="outline" className="border-primary/40 bg-primary/10 text-primary">
          Live
        </Badge>
      );
    case 'Upcoming':
      return <Badge variant="secondary">Upcoming</Badge>;
    case 'Finished':
      return (
        <Badge variant="outline" className="text-muted-foreground">
          Finished
        </Badge>
      );
    default:
      return (
        <Badge variant="outline" className="text-muted-foreground">
          Unknown
        </Badge>
      );
  }
}

export default function ParticipationTable({ history }: { history: ParticipationRecord[] }) {
  return (
    <div className="overflow-hidden rounded-md border border-border bg-card">
      <Table>
        <TableHeader className="bg-band">
          <TableRow className="border-border hover:bg-transparent">
            <TableHead>Event</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Registered</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {history.map((entry) => (
            <TableRow
              key={entry.documentId}
              className="border-border transition-colors duration-140 hover:bg-elevated"
            >
              <TableCell>
                {entry.event?.documentId ? (
                  <Link
                    className="font-medium text-primary hover:underline focus-visible:underline focus-visible:outline-hidden"
                    to={`/event/${entry.event.documentId}`}
                  >
                    {entry.event.title ?? 'Untitled event'}
                  </Link>
                ) : (
                  <span>{entry.event?.title ?? 'Untitled event'}</span>
                )}
              </TableCell>
              <TableCell>
                <EventStateBadge state={getEventState(entry.event)} />
              </TableCell>
              <TableCell className="font-mono text-xs tabular-nums text-muted-foreground">
                {entry.registeredAt ? new Date(entry.registeredAt).toLocaleString() : 'N/A'}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
