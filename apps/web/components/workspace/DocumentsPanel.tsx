'use client';

import { useRef, useState, type DragEvent } from 'react';
import { UploadCloud, X } from 'lucide-react';
import type { DocumentSummary } from '@docchat/shared';
import { LIMITS } from '@docchat/shared';
import { ProgressBar, Skeleton } from '@/components/ui/Spinner';
import { cn } from '@/lib/cn';
import { ACCEPT_ATTRIBUTE, formatBytes, isInProgress, plural } from '@/lib/format';
import type { UploadItem } from '@/lib/hooks';
import { FileIcon, NoTextWarning, VersionStatusBadge, displayVersion } from './DocumentStatus';

interface Props {
  documents: DocumentSummary[] | null;
  error: string | null;
  uploads: UploadItem[];
  onFiles: (files: File[]) => void;
  onCancelUpload: (id: string) => void;
  onOpenDocument: (documentId: string) => void;
  activeDocumentId: string | null;
}

export function UploadDropzone({ onFiles, compact = false }: { onFiles: (files: File[]) => void; compact?: boolean }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const onDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setDragging(false);
    const files = Array.from(event.dataTransfer.files);
    if (files.length) onFiles(files);
  };

  return (
    <label
      onDragOver={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={cn(
        'group flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed text-center transition-colors focus-within:ring-2 focus-within:ring-indigo-500/60',
        compact ? 'gap-1 px-3 py-3' : 'gap-1.5 px-4 py-5',
        dragging
          ? 'border-indigo-400 bg-indigo-50/70 dark:border-indigo-500/60 dark:bg-indigo-500/10'
          : 'border-zinc-300 bg-white hover:border-zinc-400 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900/40 dark:hover:border-zinc-600 dark:hover:bg-zinc-900',
      )}
    >
      <UploadCloud className={cn('size-5 transition-colors', dragging ? 'text-indigo-500' : 'text-zinc-400 group-hover:text-zinc-500')} />
      <span className="text-[0.8125rem] font-medium text-zinc-700 dark:text-zinc-200">
        Drop files or <span className="text-indigo-600 dark:text-indigo-400">browse</span>
      </span>
      <span className="text-[0.6875rem] text-zinc-500">PDF, DOCX, MD, TXT · up to {formatBytes(LIMITS.maxFileBytes)}</span>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPT_ATTRIBUTE}
        className="sr-only"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = '';
          if (files.length) onFiles(files);
        }}
      />
    </label>
  );
}

function UploadRow({ item, onCancel }: { item: UploadItem; onCancel: (id: string) => void }) {
  const label =
    item.state === 'uploading'
      ? `Uploading ${Math.round(item.progress * 100)}%`
      : item.state === 'conflict'
        ? 'Waiting for your choice'
        : item.documentId
          ? 'Queued as new version'
          : 'Queued';
  return (
    <li className="rounded-lg border border-zinc-200 bg-white px-2.5 py-2 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[0.8125rem] font-medium text-zinc-800 dark:text-zinc-200">{item.file.name}</p>
          <p className="text-[0.6875rem] text-zinc-500">
            {formatBytes(item.file.size)} · {label}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onCancel(item.id)}
          aria-label={`Cancel upload of ${item.file.name}`}
          className="rounded-md p-1 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700 focus-visible:ring-2 focus-visible:ring-indigo-500/70 focus-visible:outline-none dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
        >
          <X className="size-3.5" />
        </button>
      </div>
      {item.state === 'uploading' ? <ProgressBar value={item.progress * 100} className="mt-2" /> : null}
    </li>
  );
}

export function DocumentRow({ doc, active, onOpen }: { doc: DocumentSummary; active: boolean; onOpen: () => void }) {
  const version = displayVersion(doc);
  const pending = doc.currentVersion ? doc.pendingVersion : null;
  const busy = isInProgress(version);
  const meta: string[] = [];
  if (version) meta.push(`v${version.versionNo}`);
  if (version?.pageCount) meta.push(plural(version.pageCount, 'page'));

  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-current={active || undefined}
        className={cn(
          'flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/70',
          active ? 'bg-zinc-100 dark:bg-zinc-800/80' : 'hover:bg-zinc-100/70 dark:hover:bg-zinc-800/50',
        )}
      >
        <FileIcon filename={version?.filename ?? doc.title} className="mt-0.5 size-7" />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-[0.8125rem] font-medium text-zinc-800 dark:text-zinc-100">{doc.title}</span>
            {version ? <VersionStatusBadge version={version} /> : null}
          </span>
          {meta.length ? <span className="mt-0.5 block text-[0.6875rem] text-zinc-500">{meta.join(' · ')}</span> : null}
          {busy && version ? <ProgressBar value={version.progress} className="mt-1.5" /> : null}
          {version?.status === 'failed' && version.error ? (
            <span className="mt-1 line-clamp-2 block text-[0.6875rem] leading-4 text-red-600 dark:text-red-400">{version.error}</span>
          ) : null}
          {version?.status === 'ready' && version.pagesWithoutText.length ? (
            <span className="mt-1 block">
              <NoTextWarning pages={version.pagesWithoutText} compact />
            </span>
          ) : null}
          {pending ? (
            <span className="mt-1.5 block rounded-md bg-zinc-50 px-2 py-1.5 text-[0.6875rem] leading-4 text-zinc-600 ring-1 ring-zinc-200/80 ring-inset dark:bg-zinc-900 dark:text-zinc-400 dark:ring-zinc-800">
              {pending.status === 'failed' ? (
                <span className="text-red-600 dark:text-red-400">
                  v{pending.versionNo} failed{pending.error ? `: ${pending.error}` : ''}. Answers still use v{doc.currentVersion?.versionNo}.
                </span>
              ) : (
                <>
                  v{pending.versionNo} {pending.status === 'queued' ? 'queued' : `processing ${Math.round(pending.progress)}%`}. Answers use v
                  {doc.currentVersion?.versionNo} until it is ready.
                  {isInProgress(pending) ? <ProgressBar value={pending.progress} className="mt-1.5" /> : null}
                </>
              )}
            </span>
          ) : null}
        </span>
      </button>
    </li>
  );
}

export function DocumentsPanel({ documents, error, uploads, onFiles, onCancelUpload, onOpenDocument, activeDocumentId }: Props) {
  return (
    <div className="space-y-3">
      <UploadDropzone onFiles={onFiles} compact={(documents?.length ?? 0) > 0} />

      {uploads.length ? (
        <ul aria-label="Uploads" className="space-y-1.5">
          {uploads.map((item) => (
            <UploadRow key={item.id} item={item} onCancel={onCancelUpload} />
          ))}
        </ul>
      ) : null}

      {documents === null ? (
        error ? (
          <p className="px-2 text-xs text-red-600 dark:text-red-400">{error}</p>
        ) : (
          <div className="space-y-2 px-2" aria-busy="true" aria-label="Loading documents">
            {[0, 1, 2].map((index) => (
              <div key={index} className="flex items-center gap-2.5 py-1">
                <Skeleton className="size-7 rounded-lg" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-3 w-3/4" />
                  <Skeleton className="h-2.5 w-1/3" />
                </div>
              </div>
            ))}
          </div>
        )
      ) : documents.length === 0 ? (
        <p className="px-2 text-xs leading-5 text-zinc-500">No documents yet. Upload one to start asking questions.</p>
      ) : (
        <ul aria-label="Documents" className="space-y-0.5">
          {documents.map((doc) => (
            <DocumentRow key={doc.id} doc={doc} active={doc.id === activeDocumentId} onOpen={() => onOpenDocument(doc.id)} />
          ))}
        </ul>
      )}
    </div>
  );
}
