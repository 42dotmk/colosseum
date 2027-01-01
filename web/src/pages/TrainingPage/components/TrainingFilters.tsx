import { Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { StatusFilter } from '../types';

type TrainingFiltersProps = {
  searchQuery: string;
  onSearchChange: (query: string) => void;
  statusFilter: StatusFilter;
  onStatusChange: (status: StatusFilter) => void;
};

export default function TrainingFilters({
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusChange,
}: TrainingFiltersProps) {
  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <div className="relative w-full lg:max-w-xs">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          type="search"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search problems or events…"
          aria-label="Search training problems"
          className="h-9 pl-9 pr-8"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => onSearchChange('')}
            aria-label="Clear search"
            className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap items-center gap-1 rounded-md border border-border bg-card p-1">
          {(['all', 'unsolved', 'solved'] as const).map((state) => (
            <button
              key={state}
              type="button"
              aria-pressed={statusFilter === state}
              onClick={() => onStatusChange(state)}
              className={cn(
                'rounded px-2.5 py-1 text-xs font-medium capitalize transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
                statusFilter === state
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:bg-elevated hover:text-foreground',
              )}
            >
              {state === 'all' ? 'All status' : state}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
