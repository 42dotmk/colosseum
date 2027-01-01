import type { Language } from '@/types';

export interface ContestEvent {
  documentId: string;
  title: string;
  description: string;
  start: string;
  end: string;
  slug: string;
  problems?: unknown[];
  supportedLanguages?: Language[];
  publishedAt: string;
}
