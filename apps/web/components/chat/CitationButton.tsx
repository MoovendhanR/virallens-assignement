'use client';

import type { Citation } from '@docchat/shared';
import { cn } from '@/lib/cn';
import { pageLabel } from '@/lib/format';

interface Props {
  n: number;
  source: Citation | null;
  active?: boolean;
  onClick?: () => void;
}

/** Inline numbered citation. Opens the source panel; plain text when the source is unknown. */
export function CitationButton({ n, source, active = false, onClick }: Props) {
  if (!source || !onClick) {
    return <span className="mx-px text-[0.75em] font-medium text-zinc-400 tabular-nums">[{n}]</span>;
  }
  const page = pageLabel(source);
  const label = `Source ${n}: ${source.documentTitle}${page ? `, ${page.toLowerCase()}` : ''}${source.stale ? ' (older version)' : ''}`;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      title={label}
      className={cn(
        'relative mx-px inline-flex h-[1.15rem] min-w-[1.15rem] -translate-y-[0.1em] cursor-pointer items-center justify-center rounded-[5px] px-1 align-middle text-[0.6875rem] leading-none font-semibold tabular-nums transition-colors',
        'outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/70 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-zinc-950',
        active
          ? 'bg-indigo-600 text-white dark:bg-indigo-500'
          : source.stale
            ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-200 ring-inset hover:bg-amber-100 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30 dark:hover:bg-amber-500/20'
            : 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 ring-inset hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-500/30 dark:hover:bg-indigo-500/25',
      )}
    >
      {n}
    </button>
  );
}
