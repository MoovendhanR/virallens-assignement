import { cn } from '@/lib/cn';

export function Spinner({ className, label }: { className?: string; label?: string }) {
  return (
    <svg
      className={cn('animate-spin', className ?? 'size-4')}
      viewBox="0 0 24 24"
      fill="none"
      role={label ? 'status' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2.5" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn('animate-pulse rounded-md bg-zinc-200/70 dark:bg-zinc-800/70', className)} />;
}

export function ProgressBar({ value, className, tone = 'accent' }: { value: number; className?: string; tone?: 'accent' | 'muted' }) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <span
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
      className={cn('block h-1 w-full overflow-hidden rounded-full bg-zinc-200/80 dark:bg-zinc-800', className)}
    >
      <span
        className={cn(
          'block h-full rounded-full transition-[width] duration-500 ease-out',
          tone === 'accent' ? 'bg-indigo-500' : 'bg-zinc-400 dark:bg-zinc-500',
        )}
        style={{ width: `${Math.max(clamped, 3)}%` }}
      />
    </span>
  );
}
