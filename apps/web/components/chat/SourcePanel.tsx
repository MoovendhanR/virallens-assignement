'use client';

import { useMemo } from 'react';
import { ArrowUpRight, ExternalLink, History, Info, X } from 'lucide-react';
import type { DocumentSummary } from '@docchat/shared';
import { Badge } from '@/components/ui/Badge';
import { IconButton } from '@/components/ui/Button';
import { FileIcon } from '@/components/workspace/DocumentStatus';
import { api } from '@/lib/api';
import { citingTerms } from '@/lib/citations';
import { fileKind, pageLabel } from '@/lib/format';
import type { OpenCitation } from './AssistantAnswer';
import { PlainMarkdown } from './Markdown';

interface Props {
  open: OpenCitation;
  documents: DocumentSummary[] | null;
  onClose: () => void;
  onOpenDocument: (documentId: string) => void;
}

const linkClass =
  'inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm font-medium text-zinc-800 shadow-xs transition-colors hover:border-zinc-300 hover:bg-zinc-50 focus-visible:ring-2 focus-visible:ring-indigo-500/70 focus-visible:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-zinc-700 dark:hover:bg-zinc-800';

/** Shows the passage an answer cited: document, version, page, heading and excerpt. */
export function SourcePanel({ open, documents, onClose, onOpenDocument }: Props) {
  const { citation, answer } = open;
  const terms = useMemo(() => citingTerms(answer, citation.n), [answer, citation.n]);
  const document = documents?.find((doc) => doc.id === citation.documentId) ?? null;
  const current = document?.currentVersion ?? null;
  const isCurrentVersion = current?.id === citation.versionId;
  const stale = citation.stale === true || (current !== null && !isCurrentVersion && current.versionNo > citation.versionNo);
  const page = pageLabel(citation);
  const isPdf = isCurrentVersion && current ? fileKind(current.mimeType) === 'pdf' || fileKind(current.filename) === 'pdf' : false;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-zinc-200 px-4 dark:border-zinc-800">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-50">
          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-indigo-600 px-1 text-[0.6875rem] font-semibold text-white tabular-nums dark:bg-indigo-500">
            {citation.n}
          </span>
          Source
        </h2>
        <IconButton label="Close source" size="sm" onClick={onClose}>
          <X className="size-4" />
        </IconButton>
      </div>

      <div className="scrollbar-thin min-h-0 flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <FileIcon filename={current?.filename ?? citation.documentTitle} />
          <div className="min-w-0 flex-1">
            {document ? (
              <button
                type="button"
                onClick={() => onOpenDocument(document.id)}
                className="group inline-flex max-w-full items-start gap-1 rounded text-left text-[0.9375rem] leading-6 font-semibold text-zinc-900 hover:text-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-500/70 focus-visible:outline-none dark:text-zinc-50 dark:hover:text-indigo-400"
              >
                <span className="break-words">{citation.documentTitle}</span>
                <ArrowUpRight className="mt-1 size-3.5 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" />
              </button>
            ) : (
              <p className="text-[0.9375rem] leading-6 font-semibold break-words text-zinc-900 dark:text-zinc-50">{citation.documentTitle}</p>
            )}
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <Badge tone="neutral">Version {citation.versionNo}</Badge>
              {page ? <Badge tone="neutral">{page}</Badge> : null}
              {stale ? (
                <Badge tone="warning">
                  <History className="size-3" /> Older version
                </Badge>
              ) : null}
            </div>
          </div>
        </div>

        {stale ? (
          <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[0.8125rem] leading-5 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <Info className="mt-0.5 size-4 shrink-0" />
            <span>
              This answer came from version {citation.versionNo}.
              {current ? ` The document is now on version ${current.versionNo}, ` : ' A newer version exists, '}
              so the passage may have changed. Ask again to get an answer from the latest version.
            </span>
          </p>
        ) : null}
        {!document && documents !== null ? (
          <p className="flex items-start gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-[0.8125rem] leading-5 text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
            <Info className="mt-0.5 size-4 shrink-0" />
            This document is no longer in your library.
          </p>
        ) : null}

        <section aria-label="Excerpt">
          {citation.heading ? (
            <p className="mb-2 text-xs font-semibold tracking-wide text-zinc-500 uppercase">{citation.heading.replace(/^#+\s*/, '')}</p>
          ) : null}
          <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
            <PlainMarkdown content={citation.excerpt} highlightTerms={terms} className="md-compact" />
          </div>
          <p className="mt-2 flex items-center gap-1.5 text-[0.6875rem] text-zinc-500">
            <span className="inline-block h-2.5 w-3 rounded-sm bg-amber-200/80 dark:bg-amber-400/30" aria-hidden />
            Highlighted: the parts most related to the answer
          </p>
        </section>

        {document && isCurrentVersion ? (
          <a
            href={api.fileUrl(document.id, citation.versionId, isPdf ? citation.pageStart : null)}
            target="_blank"
            rel="noopener noreferrer"
            className={linkClass}
          >
            <ExternalLink className="size-4" />
            {isPdf && citation.pageStart ? `Open original at page ${citation.pageStart}` : 'Open original file'}
          </a>
        ) : null}
      </div>
    </div>
  );
}
