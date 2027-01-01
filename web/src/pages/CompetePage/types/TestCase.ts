export interface TestCase {
  documentId: string;
  input: string;
  output: string;
  hidden: boolean;
  locked: boolean;
  weight: number;
  /** Test cases with the same group only give points when all of them pass. */
  group?: string | null;
  explanation?: string;
}
