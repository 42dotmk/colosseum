import { TableHead, TableHeader, TableRow } from '@/components/ui/table';

export default function TableHeaderComponent() {
  return (
    <TableHeader className="bg-band">
      <TableRow className="border-border hover:bg-transparent">
        <TableHead className="w-12 text-center">#</TableHead>
        <TableHead>Problem</TableHead>
        <TableHead className="w-24 text-center">Difficulty</TableHead>
        <TableHead className="w-28 text-center">Score</TableHead>
        <TableHead className="w-20 text-center">Status</TableHead>
        <TableHead className="w-12"></TableHead>
      </TableRow>
    </TableHeader>
  );
}
