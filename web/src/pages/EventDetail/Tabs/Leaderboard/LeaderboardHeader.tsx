import { TableHead, TableHeader, TableRow } from '@/components/ui/table';

export default function LeaderboardHeader() {
  return (
    <TableHeader className="bg-band">
      <TableRow className="border-border hover:bg-transparent">
        <TableHead className="sm:w-16 text-center">#</TableHead>
        <TableHead>Participant</TableHead>
        <TableHead className="sm:w-24 text-center">Solved</TableHead>
        <TableHead className="sm:w-28 text-center">Score</TableHead>
        <TableHead className="sm:w-36 text-center">Reached after</TableHead>
      </TableRow>
    </TableHeader>
  );
}
