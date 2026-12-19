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
  isInteractive?: boolean;
  interactorSource?: string;
  checkerSource?: string;
  testCases?: TestCase[];
  starterCodes?: StarterCode[];
}
