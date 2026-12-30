import { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { PageBand, PageContainer } from '@/components/PageBand';
import { Input } from '@/components/ui/input';
import useTutorials from './hooks/useTutorials';
import Title from './components/Title';
import TutorialList from './components/TutorialList';

export default function TutorialsPage() {
  const { tutorials, loading, error, retry } = useTutorials();
  const [searchQuery, setSearchQuery] = useState('');

  const filteredTutorials = useMemo(() => {
    const normalized = searchQuery.trim().toLowerCase();
    if (!normalized) {
      return tutorials;
    }
    return tutorials.filter((tutorial) => {
      const matchesTitle = (tutorial.title ?? '').toLowerCase().includes(normalized);
      const matchesSummary = (tutorial.summary ?? '').toLowerCase().includes(normalized);
      const matchesProblem = (tutorial.relatedProblem?.title ?? '')
        .toLowerCase()
        .includes(normalized);
      return matchesTitle || matchesSummary || matchesProblem;
    });
  }, [tutorials, searchQuery]);

  return (
    <>
      <PageBand>
        <Title />
      </PageBand>

      <PageContainer className="space-y-4">
        {!loading && !error && tutorials.length > 0 && (
          <div className="relative max-w-xs">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tutorials…"
              aria-label="Search tutorials"
              className="h-9 pl-9 pr-8"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        <TutorialList
          tutorials={filteredTutorials}
          loading={loading}
          error={error}
          onRetry={retry}
          hasSearch={searchQuery.trim().length > 0}
          onClearSearch={() => setSearchQuery('')}
        />
      </PageContainer>
    </>
  );
}
