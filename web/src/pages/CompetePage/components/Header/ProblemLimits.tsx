import Language from '../../types/Language';
import { formatMemoryLimit, formatTimeLimit } from './utils';

export default function ProblemLimits({
  selectedLanguageObject,
}: {
  selectedLanguageObject: Language | undefined;
}) {
  return (
    <div className="mr-1 hidden items-center gap-3 font-mono text-xs tabular-nums text-muted-foreground md:flex">
      <span>Time limit: {formatTimeLimit(selectedLanguageObject?.defaultMaxCpuTime)}</span>
      <span>Memory limit: {formatMemoryLimit(selectedLanguageObject?.defaultMaxMemory)}</span>
    </div>
  );
}
