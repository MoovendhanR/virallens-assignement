import Link from 'next/link';
import type { ReactNode } from 'react';
import { Lock } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex min-h-dvh flex-col">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-96 bg-[radial-gradient(50%_60%_at_50%_0%,rgba(99,102,241,0.10),transparent)] dark:bg-[radial-gradient(50%_60%_at_50%_0%,rgba(99,102,241,0.16),transparent)]"
      />
      <header className="flex h-16 items-center justify-between px-4 sm:px-6">
        <Link href="/" className="rounded-md focus-visible:ring-2 focus-visible:ring-indigo-500/70 focus-visible:outline-none">
          <Logo />
        </Link>
        <ThemeToggle />
      </header>
      <main className="flex flex-1 items-start justify-center px-4 pt-8 pb-16 sm:items-center sm:pt-0">
        <div className="w-full max-w-sm">
          <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl shadow-zinc-950/5 sm:p-8 dark:border-zinc-800 dark:bg-zinc-900 dark:shadow-black/30">
            {children}
          </div>
          <p className="mt-6 flex items-center justify-center gap-1.5 text-xs text-zinc-500">
            <Lock className="size-3" />
            Your documents are only ever visible to your account.
          </p>
        </div>
      </main>
    </div>
  );
}
