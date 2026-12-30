export interface TutorialListItem {
  documentId: string;
  title?: string | null;
  summary?: string;
  readTimeMinutes: number;
  thumbnailUrl?: string;
  thumbnail?: {
    url?: string;
  };
  relatedProblem?: {
    documentId: string;
    title?: string;
  };
}
