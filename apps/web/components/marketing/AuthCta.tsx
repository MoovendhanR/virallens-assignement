'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { focusRing } from '@/components/ui/Button';

type SessionState = 'unknown' | 'signed-in' | 'signed-out';

function useSessionState(): SessionState {
  const [state, setState] = useState<SessionState>('unknown');
  useEffect(() => {
    const controller = new AbortController();
    api
      .me(controller.signal)
      .then(() => setState('signed-in'))
      .catch(() => {
        if (!controller.signal.aborted) setState('signed-out');
      });
    return () => controller.abort();
  }, []);
  return state;
}

const primary = cn(
  'inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 font-medium text-white shadow-sm shadow-indigo-600/25 transition-colors hover:bg-indigo-500 dark:bg-indigo-500 dark:hover:bg-indigo-400',
  focusRing,
);
const secondary = cn(
  'inline-flex items-center justify-center gap-2 rounded-lg font-medium text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-50',
  focusRing,
);

/** Header actions: "Log in / Get started", or "Open app" when signed in. */
export function NavAuthActions() {
  const state = useSessionState();
  if (state === 'signed-in') {
    return (
      <Link href="/app" className={cn(primary, 'h-9 px-3.5 text-sm')}>
        Open app <ArrowRight className="size-4" />
      </Link>
    );
  }
  return (
    <div className={cn('flex items-center gap-1 transition-opacity', state === 'unknown' && 'opacity-0')}>
      <Link href="/login" className={cn(secondary, 'h-9 px-3 text-sm')}>
        Log in
      </Link>
      <Link href="/signup" className={cn(primary, 'h-9 px-3.5 text-sm')}>
        Get started
      </Link>
    </div>
  );
}

/** Large call-to-action buttons for the hero and closing section. */
export function HeroAuthActions({ className }: { className?: string }) {
  const state = useSessionState();
  return (
    <div className={cn('flex flex-col gap-3 sm:flex-row', className)}>
      {state === 'signed-in' ? (
        <Link href="/app" className={cn(primary, 'h-11 px-5 text-[0.9375rem]')}>
          Open app <ArrowRight className="size-4" />
        </Link>
      ) : (
        <>
          <Link href="/signup" className={cn(primary, 'h-11 px-5 text-[0.9375rem]')}>
            Create your free account <ArrowRight className="size-4" />
          </Link>
          <Link
            href="/login"
            className={cn(
              secondary,
              'h-11 border border-zinc-200 bg-white px-5 text-[0.9375rem] dark:border-zinc-800 dark:bg-zinc-900',
            )}
          >
            Log in
          </Link>
        </>
      )}
    </div>
  );
}
