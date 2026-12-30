import { formatMemoryLimit, formatTimeLimit, type Limits } from './utils';

export default function ProblemLimits({ limits }: { limits: Limits }) {
  return (
    <div className="mr-1 hidden items-center gap-3 font-mono text-xs tabular-nums text-muted-foreground md:flex">
      <span>Time limit: {formatTimeLimit(limits.maxCpuTime)}</span>
      <span>Memory limit: {formatMemoryLimit(limits.maxMemory)}</span>
    </div>
  );
}
