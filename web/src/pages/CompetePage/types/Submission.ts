import { Execution } from './Execution';

export interface Submission {
  documentId: string;
  code: string;
  createdAt: string;
  metadata?: {
    mode?: string;
    sourceEvent?: string;
    userCode?: string;
  };
  language: {
    documentId: string;
    name: string;
    codeName: string;
  };
  /** False when it was saved but never reached the judge. */
  judged: boolean;
  /** A result is still missing. It can be one that is not in `executions`: those of locked tests are not. */
  running: boolean;
  executions: Execution[];
  score: number;
  maxScore: number;
}
