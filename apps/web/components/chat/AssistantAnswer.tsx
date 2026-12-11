'use client';

import { useCallback, useMemo, useState } from 'react';
import { AlertTriangle, Check, Copy, FileX2, SearchX } from 'lucide-react';
import type { AnswerStatus, Citation, Source } from '@docchat/shared';
import { Spinner } from '@/components/ui/Spinner';
import { stripCitations } from '@/lib/citations';
import { cn } from '@/lib/cn';
import { plural, shortPageLabel } from '@/lib/format';
import { AnswerMarkdown } from './Markdown';

export interface OpenCitation {
  messageId: string;
  citation: Citation;
  /** The answer text, used to highlight the relevant part of the excerpt */
  answer: string;
}

interface Props {
  messageId: string;
  content: string;
  /** null while streaming */
  status: AnswerStatus | null;
  citations: Citation[];
  streaming?: boolean;
  activeCitation: OpenCitation | null;
  onOpenCitation: (open: OpenCitation) => void;
}

function SourcesRow({
  citations,
  activeN,
  onOpen,
}: {
  citations: Citation[];
  activeN: number | null;
  onOpen: (citation: Citation) => void;
}) {
  if (citations.length === 0) return null;
  const sorted = [...citations].sort((a, b) => a.n - b.n);
  return (
    <div className="mt-4 flex flex-wrap items-center gap-1.5">
      <span className="mr-0.5 text-xs font-medium text-zinc-500">Sources</span>
      {sorted.map((citation) => {
        const page = shortPageLabel(citation);
        const active = activeN === citation.n;
        return (
          <button
            key={`${citation.n}-${citation.chunkId}`}
            type="button"
            onClick={() => onOpen(citation)}
            aria-pressed={active}
            className={cn(
              'group inline-flex max-w-full items-center gap-1.5 rounded-lg border py-1 pr-2 pl-1 text-xs transition-colors outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/70',
              active
                ? 'border-indigo-300 bg-indigo-50 dark:border-indigo-500/50 dark:bg-indigo-500/10'
                : 'border-zinc-200 bg-white hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-700 dark:hover:bg-zinc-800/70',
            )}
          >
            <span
              className={cn(
                'inline-flex h-4 min-w-4 items-center justify-center rounded px-1 text-[0.625rem] font-semibold tabular-nums',
                active ? 'bg-indigo-600 text-white dark:bg-indigo-500' : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300',
              )}
            >
              {citation.n}
            </span>
            <span className="max-w-[14rem] truncate font-medium text-zinc-700 dark:text-zinc-200">{citation.documentTitle}</span>
            {page ? <span className="shrink-0 text-zinc-500">{page}</span> : null}
            {citation.stale ? (
              <span className="shrink-0 rounded bg-amber-100 px-1 py-px text-[0.625rem] font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                Older version
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard?.writeText(stripCitations(text)).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
      className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-800 focus-visible:ring-2 focus-visible:ring-indigo-500/70 focus-visible:outline-none dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
    >
      {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}

/** Progress line shown before the first token arrives. */
export function AnswerProgress({ sources }: { sources: Source[] }) {
  const documents = new Set(sources.map((source) => source.documentId)).size;
  return (
    <div className="flex items-center gap-2.5 py-1 text-sm text-zinc-500 dark:text-zinc-400" role="status">
      <Spinner className="size-4 text-indigo-500" />
      {sources.length === 0
        ? 'Searching your documents...'
        : `Reading ${plural(sources.length, 'passage')} from ${plural(documents, 'document')}...`}
    </div>
  );
}

export function AssistantAnswer({ messageId, content, status, citations, streaming = false, activeCitation, onOpenCitation }: Props) {
  const sourceMap = useMemo(() => new Map(citations.map((citation) => [citation.n, citation])), [citations]);
  const activeN = activeCitation?.messageId === messageId ? activeCitation.citation.n : null;

  const openN = useCallback(
    (n: number) => {
      const citation = sourceMap.get(n);
      if (citation) onOpenCitation({ messageId, citation, answer: content });
    },
    [content, messageId, onOpenCitation, sourceMap],
  );

  if (status === 'removed') {
    return (
      <div className="flex items-start gap-2.5 rounded-xl border border-dashed border-zinc-200 px-4 py-3 text-sm text-zinc-400 dark:border-zinc-800 dark:text-zinc-500">
        <FileX2 className="mt-0.5 size-4 shrink-0" />
        <p className="italic">This answer was removed because a document it used was deleted.</p>
      </div>
    );
  }

  if (status === 'not_found') {
    return (
      <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
        <div className="flex items-start gap-3">
          <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-white text-zinc-500 ring-1 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-400 dark:ring-zinc-700">
            <SearchX className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">Not in your documents</p>
            {content.trim() ? (
              <AnswerMarkdown content={content} sources={sourceMap} activeN={activeN} onCite={openN} className="md-compact mt-1 text-zinc-600 dark:text-zinc-400" />
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      {status === 'unverified' ? (
        <div
          role="note"
          className="mb-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[0.8125rem] leading-5 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>
            <strong className="font-semibold">This answer has no source citations</strong> &mdash; verify before relying on it.
          </span>
        </div>
      ) : null}
      <AnswerMarkdown content={content} sources={sourceMap} activeN={activeN} onCite={openN} streaming={streaming} />
      {!streaming ? (
        <>
          <SourcesRow citations={citations} activeN={activeN} onOpen={(citation) => openN(citation.n)} />
          <div className="mt-2 -ml-1.5 flex items-center gap-1">
            <CopyButton text={content} />
          </div>
        </>
      ) : null}
    </div>
  );
}
