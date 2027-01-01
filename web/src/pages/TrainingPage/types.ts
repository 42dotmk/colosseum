interface SubmissionStats {
  score: number;
  maxScore: number;
}

export interface TrainingProblem {
  documentId: string;
  title?: string | null;
  end: string;
  eventId: string;
  eventTitle?: string | null;
  points: number;
  bestSubmission?: SubmissionStats | null;
  solved?: boolean;
}

export type StatusFilter = 'all' | 'unsolved' | 'solved';
