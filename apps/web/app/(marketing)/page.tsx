import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import { BookOpenText, FileUp, History, Lock, MessageSquareQuote, ScanSearch, ShieldCheck, Table2, Trash2 } from 'lucide-react';
import { HeroAuthActions, NavAuthActions } from '@/components/marketing/AuthCta';
import { ProductPreview } from '@/components/marketing/ProductPreview';
import { Logo } from '@/components/ui/Logo';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

interface Feature {
  icon: LucideIcon;
  title: string;
  body: string;
  quote: string;
}

const FEATURES: Feature[] = [
  {
    icon: MessageSquareQuote,
    title: 'Every answer shows where it came from',
    body: 'Numbered citations open the exact passage, page and version. If the answer is not in your documents, DocChat says so instead of guessing, and flags any answer without a source.',
    quote: 'A wrong answer is worse than no answer, and I need to see where each answer came from.',
  },
  {
    icon: Lock,
    title: 'Private to your account',
    body: 'Documents, chats and files belong to one account. Search never crosses accounts, and files are only served to you.',
    quote: 'My documents are private. Nobody else should ever see them.',
  },
  {
    icon: History,
    title: 'Always the latest version',
    body: 'Upload a new version and the old text leaves the search index the moment the new one is ready. Past answers that used it are labelled "Older version".',
    quote: "I often upload a newer version of a document. I can't have answers coming from the old one.",
  },
  {
    icon: Table2,
    title: 'Long PDFs and tables, understood',
    body: 'Tables are kept row by row with their headers, so a row from page 40 still knows its columns. Pages without readable text are flagged, never silently skipped.',
    quote: 'My files are long PDFs full of tables.',
  },
  {
    icon: BookOpenText,
    title: 'Get up to speed on documents you did not write',
    body: 'Every upload gets a plain-language summary, its key topics and suggested questions you can ask with one click.',
    quote: "Half my documents were written by other people. I don't always know what's in them.",
  },
  {
    icon: Trash2,
    title: 'Deleted means deleted',
    body: 'Deleting a document removes the file, its extracted text, its search index and the past answers that used it. Deleting your account erases everything.',
    quote: 'When I delete something, I expect it to be gone.',
  },
];

const STEPS = [
  {
    icon: FileUp,
    title: 'Upload',
    body: 'Drop in PDFs, Word files, Markdown or text, up to 25 MB each. Each one is read, summarised and indexed in the background.',
  },
  {
    icon: ScanSearch,
    title: 'Ask',
    body: 'Ask in plain language across all your documents, or pick the ones that matter for this question.',
  },
  {
    icon: ShieldCheck,
    title: 'Verify',
    body: 'Click any citation to read the passage it came from, then open the original file at that page.',
  },
];

export default function LandingPage() {
  return (
    <div className="relative min-h-dvh overflow-x-clip">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[38rem] bg-[radial-gradient(60%_50%_at_50%_0%,rgba(99,102,241,0.12),transparent)] dark:bg-[radial-gradient(60%_50%_at_50%_0%,rgba(99,102,241,0.18),transparent)]"
      />

      <header className="sticky top-0 z-40 border-b border-transparent bg-white/70 backdrop-blur-md supports-[backdrop-filter]:bg-white/60 dark:bg-zinc-950/60">
        <nav aria-label="Main" className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" className="rounded-md focus-visible:ring-2 focus-visible:ring-indigo-500/70 focus-visible:outline-none">
            <Logo />
          </Link>
          <div className="hidden items-center gap-6 text-sm text-zinc-600 md:flex dark:text-zinc-400">
            <a href="#features" className="transition-colors hover:text-zinc-900 dark:hover:text-zinc-100">
              Features
            </a>
            <a href="#how-it-works" className="transition-colors hover:text-zinc-900 dark:hover:text-zinc-100">
              How it works
            </a>
          </div>
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <NavAuthActions />
          </div>
        </nav>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-4 pt-16 pb-20 sm:px-6 sm:pt-24">
          <div className="mx-auto max-w-3xl text-center">
            <p className="inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white/80 px-3 py-1 text-xs font-medium text-zinc-600 shadow-xs dark:border-zinc-800 dark:bg-zinc-900/80 dark:text-zinc-400">
              <span className="size-1.5 rounded-full bg-indigo-500" />
              Cited answers from your own files
            </p>
            <h1 className="mt-6 text-4xl font-semibold tracking-tight text-balance text-zinc-950 sm:text-6xl dark:text-white">
              Answers you can trust, from documents only you can see.
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-base leading-7 text-pretty text-zinc-600 sm:text-lg sm:leading-8 dark:text-zinc-400">
              Upload your PDFs, Word files and notes, then ask in plain language. Every answer points to the page it came from, and when
              the answer is not in your documents, DocChat tells you instead of guessing.
            </p>
            <HeroAuthActions className="mt-9 justify-center" />
            <p className="mt-5 text-xs text-zinc-500 dark:text-zinc-500">
              Private to your account · Answers use only the latest version · Delete means delete
            </p>
          </div>
          <div className="mt-16 sm:mt-20">
            <ProductPreview />
          </div>
        </section>

        <section id="features" className="scroll-mt-20 border-t border-zinc-100 bg-zinc-50/60 py-20 sm:py-28 dark:border-zinc-900 dark:bg-zinc-900/20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="text-sm font-semibold text-indigo-600 dark:text-indigo-400">Built around what people told us</p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight text-zinc-950 sm:text-4xl dark:text-white">
                Designed for documents that matter
              </h2>
              <p className="mt-4 text-base leading-7 text-zinc-600 dark:text-zinc-400">
                Each feature answers something real users said about working with their own documents.
              </p>
            </div>
            <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(({ icon: Icon, title, body, quote }) => (
                <li
                  key={title}
                  className="group flex flex-col rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs transition-[border-color,box-shadow] hover:border-zinc-300 hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-700"
                >
                  <span className="inline-flex size-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100 dark:bg-indigo-500/10 dark:text-indigo-400 dark:ring-indigo-500/20">
                    <Icon className="size-[1.125rem]" />
                  </span>
                  <h3 className="mt-5 text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">{title}</h3>
                  <p className="mt-2 flex-1 text-sm leading-6 text-zinc-600 dark:text-zinc-400">{body}</p>
                  <blockquote className="mt-5 border-l-2 border-indigo-200 pl-3 text-[0.8125rem] leading-5 text-zinc-500 italic dark:border-indigo-500/40 dark:text-zinc-400">
                    &ldquo;{quote}&rdquo;
                  </blockquote>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="how-it-works" className="scroll-mt-20 py-20 sm:py-28">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-sm font-semibold text-indigo-600 dark:text-indigo-400">How it works</p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight text-zinc-950 sm:text-4xl dark:text-white">Three steps to a verified answer</h2>
            </div>
            <ol className="mt-14 grid gap-8 md:grid-cols-3 md:gap-6">
              {STEPS.map(({ icon: Icon, title, body }, index) => (
                <li key={title} className="relative">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex size-10 items-center justify-center rounded-full bg-zinc-900 text-sm font-semibold text-white dark:bg-white dark:text-zinc-900">
                      {index + 1}
                    </span>
                    <span className="hidden h-px flex-1 bg-linear-to-r from-zinc-200 to-transparent md:block dark:from-zinc-800" />
                  </div>
                  <h3 className="mt-5 flex items-center gap-2 text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                    <Icon className="size-[1.125rem] text-indigo-500" />
                    {title}
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-zinc-600 dark:text-zinc-400">{body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="px-4 pb-20 sm:px-6 sm:pb-28">
          <div className="relative mx-auto max-w-5xl overflow-hidden rounded-3xl bg-zinc-950 px-6 py-14 text-center sm:px-12 sm:py-20 dark:bg-zinc-900 dark:ring-1 dark:ring-zinc-800">
            <div
              aria-hidden
              className="absolute inset-0 bg-[radial-gradient(50%_80%_at_50%_0%,rgba(99,102,241,0.35),transparent)]"
            />
            <div className="relative">
              <h2 className="text-3xl font-semibold tracking-tight text-balance text-white sm:text-4xl">
                Stop searching. Start asking, and see the source.
              </h2>
              <p className="mx-auto mt-4 max-w-xl text-base leading-7 text-zinc-400">
                Your first answer is a few minutes away. No setup, no sharing, nothing leaves your account.
              </p>
              <div className="mt-8 flex justify-center [&_a]:ring-offset-zinc-950">
                <HeroAuthActions className="justify-center" />
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-zinc-100 py-8 dark:border-zinc-900">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 text-sm text-zinc-500 sm:flex-row sm:px-6">
          <Logo className="opacity-80" />
          <p>Your documents stay yours. Built with retrieval-augmented generation and citations.</p>
        </div>
      </footer>
    </div>
  );
}
