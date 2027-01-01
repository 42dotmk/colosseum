import type Language from './Language';
import { TestCase } from './TestCase';

export interface StarterCode {
  code?: string;
  language?: { documentId?: string; codeName?: string; name?: string } | null;
}

export interface Problem {
  id: number;
  title: string;
  description: string;
  slug: string;
  points: number;
  /** seconds and MB for every test case; the defaults of the language apply when empty */
  maxCpuTime?: number | null;
  maxMemory?: number | null;
  isInteractive?: boolean;
  interactorSource?: string;
  checkerSource?: string;
  testCases?: TestCase[];
  starterCodes?: StarterCode[];
  /** All standard (non-SQL) languages when empty. */
  supportedLanguages?: Language[];
  event?: {
    documentId: string;
    title: string;
    end: string;
  } | null;
}
