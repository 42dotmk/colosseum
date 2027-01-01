import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface PageBandProps {
  children: ReactNode;
  className?: string;
  innerClassName?: string;
  maxWidthClass?: string;
}

export function PageBand({
  children,
  className,
  innerClassName,
  maxWidthClass = 'max-w-6xl',
}: PageBandProps) {
  return (
    <section className={cn('w-full border-b border-border bg-band/90', className)}>
      <div
        className={cn('mx-auto w-full px-4 py-6 sm:px-6 sm:py-7', maxWidthClass, innerClassName)}
      >
        {children}
      </div>
    </section>
  );
}

export function PageTitle({ title, description }: { title: string; description: string }) {
  return (
    <div>
      <h1 className="text-balance text-2xl font-semibold tracking-tight text-foreground">
        {title}
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">{description}</p>
    </div>
  );
}

interface PageContainerProps {
  children: ReactNode;
  className?: string;
  maxWidthClass?: string;
}

export function PageContainer({
  children,
  className,
  maxWidthClass = 'max-w-6xl',
}: PageContainerProps) {
  return (
    <div className={cn('mx-auto w-full px-4 py-6 sm:px-6 sm:py-7', maxWidthClass, className)}>
      {children}
    </div>
  );
}
