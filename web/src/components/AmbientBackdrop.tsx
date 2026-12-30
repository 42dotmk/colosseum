import { cn } from '@/lib/utils';

interface AmbientBackdropProps {
  quiet?: boolean;
  className?: string;
}

export default function AmbientBackdrop({ quiet = false, className }: AmbientBackdropProps) {
  return (
    <div
      aria-hidden="true"
      className={cn('pointer-events-none fixed inset-0 z-0 overflow-hidden', className)}
    >
      <div
        className={cn(
          'absolute -left-24 -top-28 h-[420px] w-[620px] rounded-full blur-3xl',
          !quiet && 'colosseum-ambient-glow-a',
        )}
        style={{
          background: 'radial-gradient(circle, var(--glow-a) 0%, transparent 68%)',
        }}
      />
      <div
        className={cn(
          'absolute -right-24 -top-20 h-[380px] w-[540px] rounded-full blur-3xl',
          !quiet && 'colosseum-ambient-glow-b',
        )}
        style={{
          background: 'radial-gradient(circle, var(--glow-b) 0%, transparent 70%)',
        }}
      />

      <svg
        aria-hidden="true"
        viewBox="0 0 1200 320"
        preserveAspectRatio="xMidYMin slice"
        className="absolute inset-x-0 top-0 h-[300px] w-full sm:h-[340px]"
        style={{
          maskImage: 'linear-gradient(to bottom, black 0%, black 52%, transparent 100%)',
          WebkitMaskImage: 'linear-gradient(to bottom, black 0%, black 52%, transparent 100%)',
        }}
      >
        <g stroke="var(--arch-stroke)" fill="none" strokeWidth="1">
          <line x1="0" y1="24" x2="1200" y2="24" />
          <line x1="0" y1="36" x2="1200" y2="36" />

          {/* Left arch */}
          <path d="M 150 320 V 184 A 120 120 0 0 1 390 184 V 320" />
          <path d="M 168 320 V 184 A 102 102 0 0 1 372 184 V 320" />
          <line x1="138" y1="184" x2="178" y2="184" />
          <line x1="362" y1="184" x2="402" y2="184" />
          <line x1="270" y1="54" x2="270" y2="74" />

          {/* Center arch */}
          <path d="M 470 320 V 176 A 130 130 0 0 1 730 176 V 320" />
          <path d="M 488 320 V 176 A 112 112 0 0 1 712 176 V 320" />
          <line x1="458" y1="176" x2="498" y2="176" />
          <line x1="702" y1="176" x2="742" y2="176" />
          <line x1="600" y1="36" x2="600" y2="58" />

          {/* Right arch */}
          <path d="M 810 320 V 184 A 120 120 0 0 1 1050 184 V 320" />
          <path d="M 828 320 V 184 A 102 102 0 0 1 1032 184 V 320" />
          <line x1="798" y1="184" x2="838" y2="184" />
          <line x1="1022" y1="184" x2="1062" y2="184" />
          <line x1="930" y1="54" x2="930" y2="74" />

          {/* Inter-arch pier rules */}
          <line x1="430" y1="36" x2="430" y2="320" />
          <line x1="770" y1="36" x2="770" y2="320" />
        </g>
      </svg>
    </div>
  );
}
