import { cn } from '@/lib/cn';

export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex size-7 items-center justify-center rounded-lg bg-linear-to-br from-indigo-500 to-violet-600 text-white shadow-sm shadow-indigo-600/30',
        className,
      )}
    >
      <svg viewBox="0 0 24 24" fill="none" className="size-4">
        <path d="M7 3.5h6.5L18 8v12.5H7z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M13 3.5V8.5h5" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M10 13h5M10 16.5h3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </span>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <LogoMark />
      <span className="text-[0.9375rem] font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">DocChat</span>
    </span>
  );
}
