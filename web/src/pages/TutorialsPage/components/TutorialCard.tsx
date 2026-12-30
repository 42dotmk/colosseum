import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from 'react-router-dom';
import { BookOpenText, Clock3 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { resolveThumbnail } from '@/lib/media';
import type { TutorialListItem } from '../types/TutorialListItem';

export default function TutorialCard({ tutorial }: { tutorial: TutorialListItem }) {
  const thumbnail = resolveThumbnail(tutorial);

  return (
    <Card className="group overflow-hidden border-border bg-card transition-colors duration-140 hover:border-primary/45 hover:bg-elevated/40">
      <Link
        to={`/tutorials/${tutorial.documentId}`}
        className="block focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <div className="grid md:grid-cols-[220px_1fr]">
          <div className="border-b border-border bg-inset md:border-b-0 md:border-r">
            {thumbnail ? (
              <img
                src={thumbnail}
                alt={tutorial.title ?? ''}
                className="h-44 w-full object-cover md:h-full"
                loading="lazy"
              />
            ) : (
              <div className="flex h-44 items-center justify-center text-muted-foreground md:h-full">
                <BookOpenText className="h-6 w-6" aria-hidden="true" />
              </div>
            )}
          </div>
          <div>
            <CardHeader className="pb-3">
              <CardTitle className="text-xl transition-colors duration-140 group-hover:text-primary">
                {tutorial.title}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="font-mono tabular-nums">{tutorial.readTimeMinutes}</span>
                  <span>min read</span>
                </span>
                {tutorial.relatedProblem?.title && (
                  <Badge variant="outline" className="rounded px-1.5 py-0 text-[11px] font-normal">
                    Related: {tutorial.relatedProblem.title}
                  </Badge>
                )}
              </div>
              <p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground">
                {tutorial.summary ?? 'Open to read this tutorial.'}
              </p>
            </CardContent>
          </div>
        </div>
      </Link>
    </Card>
  );
}
