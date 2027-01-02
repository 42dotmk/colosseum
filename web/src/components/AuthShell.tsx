import type { ReactNode } from 'react';
import { Moon, Sun } from 'lucide-react';
import AmbientBackdrop from '@/components/AmbientBackdrop';
import { Button } from '@/components/ui/button';
import { useTheme } from '@/contexts/ThemeContext';

interface AuthShellProps {
  children: ReactNode;
  headline?: string;
  description?: string;
}

const PLATFORM_STATS = [
  { value: 'Sandboxed', label: 'Isolated Docker judge' },
  { value: 'Code help', label: 'Errors and suggestions as you type' },
  { value: 'Real-time', label: 'Per-case verdicts' },
] as const;

export default function AuthShell({
  children,
  headline = 'Write, compile, and judge under real contest constraints.',
  description = 'Timed rounds, deterministic sandboxed execution, and live standings built for focused problem solving.',
}: AuthShellProps) {
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="grid min-h-dvh bg-background text-foreground lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <aside className="relative hidden flex-col justify-between overflow-hidden border-r border-border bg-band px-12 py-10 lg:flex">
        <AmbientBackdrop className="absolute inset-0" />

        <div className="relative z-10 flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded border border-primary/40 bg-primary/10 font-mono text-xs font-semibold tracking-tighter text-primary">
            &gt;_
          </span>
          <span className="text-lg font-semibold tracking-tight text-foreground">Colosseum</span>
        </div>

        <div className="relative z-10 max-w-md space-y-4">
          <h1 className="text-balance text-3xl font-semibold leading-tight tracking-tight text-foreground">
            {headline}
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>
        </div>

        <dl className="relative z-10 grid grid-cols-3 gap-5 border-t border-border/80 pt-6">
          {PLATFORM_STATS.map((stat) => (
            <div key={stat.value} className="space-y-1">
              <dt className="font-mono text-sm font-semibold text-foreground">{stat.value}</dt>
              <dd className="text-xs text-muted-foreground">{stat.label}</dd>
            </div>
          ))}
        </dl>
      </aside>

      <main
        id="main-content"
        className="relative flex min-h-dvh flex-col items-center justify-center px-4 py-10 sm:px-6 lg:px-12"
      >
        <div className="absolute right-4 top-4 sm:right-6">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={toggleTheme}
            className="h-9 w-9 text-foreground transition-colors duration-140 hover:bg-accent hover:text-foreground"
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>
        </div>

        <h1 className="sr-only lg:hidden">{headline}</h1>

        <div className="mb-8 flex items-center gap-2.5 lg:hidden">
          <span className="flex h-8 w-8 items-center justify-center rounded border border-primary/40 bg-primary/10 font-mono text-xs font-semibold tracking-tighter text-primary">
            &gt;_
          </span>
          <span className="text-lg font-semibold tracking-tight text-foreground">Colosseum</span>
        </div>

        <div className="colosseum-page-enter w-full max-w-md">{children}</div>
      </main>
    </div>
  );
}
