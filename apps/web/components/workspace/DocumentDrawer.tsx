'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, ExternalLink, FileUp, MessageSquarePlus, Pencil, Sparkles, Trash2, X, CornerDownLeft } from 'lucide-react';
import type { DocumentDetail, DocumentSummary, DocumentVersion } from '@docchat/shared';
import { Badge } from '@/components/ui/Badge';
import { Button, IconButton } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Dialog } from '@/components/ui/Dialog';
import { inputClass } from '@/components/ui/Field';
import { ProgressBar, Skeleton } from '@/components/ui/Spinner';
import { api, errorMessage, isUnauthorized } from '@/lib/api';
import { cn } from '@/lib/cn';
import { ACCEPT_ATTRIBUTE, formatBytes, formatDateTime, isInProgress, plural } from '@/lib/format';
import { FileIcon, NoTextWarning, VersionStatusBadge, displayVersion } from './DocumentStatus';

interface Props {
  documentId: string | null;
  /** The list entry, so the drawer refreshes when polling sees a change */
  summary: DocumentSummary | null;
  hasActiveConversation: boolean;
  onClose: () => void;
  onRenamed: (document: DocumentSummary) => void;
  onDeleted: (documentId: string) => Promise<void>;
  onUploadVersion: (documentId: string, file: File) => void;
  onAsk: (question: string, documentId: string, newChat: boolean) => void;
  onUnauthorized: () => void;
}

function changeKey(doc: DocumentSummary | null): string {
  if (!doc) return '';
  const v = (version: DocumentVersion | null) => (version ? `${version.id}:${version.status}:${Math.round(version.progress)}` : '-');
  return [doc.title, doc.updatedAt, v(doc.currentVersion), v(doc.pendingVersion), doc.overview ? 'o' : '-'].join('|');
}

function SectionTitle({ children }: { children: ReactNode }) {
  return <h3 className="text-[0.6875rem] font-semibold tracking-wide text-zinc-500 uppercase">{children}</h3>;
}

function VersionItem({ version, documentId, isCurrent }: { version: DocumentVersion; documentId: string; isCurrent: boolean }) {
  const superseded = version.status === 'superseded';
  return (
    <li className="flex items-start gap-3 py-3">
      <span
        className={cn(
          'mt-0.5 inline-flex h-6 min-w-8 items-center justify-center rounded-md px-1.5 text-xs font-semibold tabular-nums',
          isCurrent ? 'bg-indigo-600 text-white dark:bg-indigo-500' : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300',
        )}
      >
        v{version.versionNo}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <p className={cn('truncate text-[0.8125rem] font-medium', superseded ? 'text-zinc-400 line-through decoration-zinc-300 dark:text-zinc-500 dark:decoration-zinc-600' : 'text-zinc-800 dark:text-zinc-100')}>
            {version.filename}
          </p>
          {isCurrent ? <Badge tone="accent">Current</Badge> : null}
          {superseded ? <Badge tone="neutral">Replaced, text deleted</Badge> : <VersionStatusBadge version={version} />}
        </div>
        <p className="mt-0.5 text-[0.6875rem] text-zinc-500">
          {formatDateTime(version.createdAt)} · {formatBytes(version.sizeBytes)}
          {version.pageCount ? ` · ${plural(version.pageCount, 'page')}` : ''}
        </p>
        {isInProgress(version) ? <ProgressBar value={version.progress} className="mt-2 max-w-60" /> : null}
        {version.status === 'failed' && version.error ? (
          <p className="mt-1 text-xs leading-5 text-red-600 dark:text-red-400">{version.error}</p>
        ) : null}
        {version.status === 'ready' && version.pagesWithoutText.length ? (
          <div className="mt-1">
            <NoTextWarning pages={version.pagesWithoutText} />
          </div>
        ) : null}
        {isCurrent && version.status === 'ready' ? (
          <a
            href={api.fileUrl(documentId, version.id)}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1.5 inline-flex items-center gap-1 rounded text-xs font-medium text-indigo-600 hover:underline focus-visible:ring-2 focus-visible:ring-indigo-500/70 focus-visible:outline-none dark:text-indigo-400"
          >
            Open original <ExternalLink className="size-3" />
          </a>
        ) : null}
      </div>
    </li>
  );
}

export function DocumentDrawer({ documentId, summary, hasActiveConversation, onClose, onRenamed, onDeleted, onUploadVersion, onAsk, onUnauthorized }: Props) {
  const [detail, setDetail] = useState<DocumentDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const [savingTitle, setSavingTitle] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const onUnauthorizedRef = useRef(onUnauthorized);
  onUnauthorizedRef.current = onUnauthorized;

  const key = changeKey(summary);

  useEffect(() => {
    if (!documentId) {
      setDetail(null);
      setLoadError(null);
      setRenaming(false);
      return;
    }
    const controller = new AbortController();
    api
      .getDocument(documentId, controller.signal)
      .then(({ document }) => {
        setDetail(document);
        setLoadError(null);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (isUnauthorized(error)) onUnauthorizedRef.current();
        else setLoadError(errorMessage(error, 'Could not load this document.'));
      });
    return () => controller.abort();
  }, [documentId, key]);

  // Show the list entry immediately while the detail loads.
  const doc: DocumentSummary | null = detail && detail.id === documentId ? detail : summary;
  const versions = detail && detail.id === documentId ? [...detail.versions].sort((a, b) => b.versionNo - a.versionNo) : null;
  const version = doc ? displayVersion(doc) : null;
  const overview = doc?.overview ?? null;
  const busy = doc ? isInProgress(doc.currentVersion ?? doc.pendingVersion) : false;

  const saveTitle = async () => {
    if (!doc) return;
    const title = titleDraft.trim();
    if (!title || title === doc.title) {
      setRenaming(false);
      return;
    }
    setSavingTitle(true);
    setRenameError(null);
    try {
      const { document } = await api.renameDocument(doc.id, title);
      setDetail((current) => (current && current.id === document.id ? { ...current, ...document } : current));
      onRenamed(document);
      setRenaming(false);
    } catch (error) {
      setRenameError(errorMessage(error, 'Could not rename the document.'));
    } finally {
      setSavingTitle(false);
    }
  };

  return (
    <Dialog open={documentId !== null} onClose={onClose} placement="right" bare ariaLabel={doc ? `Document: ${doc.title}` : 'Document'} className="max-w-lg">
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex shrink-0 items-start gap-3 border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
          <FileIcon filename={version?.filename ?? doc?.title ?? ''} className="mt-0.5" />
          <div className="min-w-0 flex-1">
            {renaming ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void saveTitle();
                }}
                className="space-y-1.5"
              >
                <input
                  autoFocus
                  value={titleDraft}
                  maxLength={200}
                  aria-label="Document title"
                  onChange={(event) => setTitleDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                      event.preventDefault();
                      event.stopPropagation();
                      setRenaming(false);
                    }
                  }}
                  className={cn(inputClass, 'h-9 py-1.5 font-medium')}
                />
                {renameError ? <p className="text-xs text-red-600 dark:text-red-400">{renameError}</p> : null}
                <div className="flex gap-1.5">
                  <Button type="submit" size="sm" loading={savingTitle}>
                    Save
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setRenaming(false)}>
                    Cancel
                  </Button>
                </div>
              </form>
            ) : (
              <div className="flex items-start gap-1">
                <h2 className="min-w-0 text-base leading-6 font-semibold tracking-tight break-words text-zinc-900 dark:text-zinc-50">{doc?.title ?? 'Document'}</h2>
                {doc ? (
                  <IconButton
                    label="Rename document"
                    size="sm"
                    className="-mt-0.5 shrink-0"
                    onClick={() => {
                      setTitleDraft(doc.title);
                      setRenameError(null);
                      setRenaming(true);
                    }}
                  >
                    <Pencil className="size-3.5" />
                  </IconButton>
                ) : null}
              </div>
            )}
            {version && !renaming ? (
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-zinc-500">
                <span>Version {version.versionNo}</span>
                {version.pageCount ? <span>· {plural(version.pageCount, 'page')}</span> : null}
                {doc ? <span>· Updated {formatDateTime(doc.updatedAt)}</span> : null}
              </div>
            ) : null}
          </div>
          <IconButton label="Close" size="sm" onClick={onClose} className="-mr-1.5 shrink-0">
            <X className="size-4" />
          </IconButton>
        </div>

        <div className="scrollbar-thin min-h-0 flex-1 space-y-7 overflow-y-auto px-5 py-5">
          {loadError ? (
            <p role="alert" className="flex items-start gap-2 text-sm text-red-600 dark:text-red-400">
              <AlertCircle className="mt-0.5 size-4 shrink-0" /> {loadError}
            </p>
          ) : null}

          {doc && busy ? (
            <div className="rounded-xl border border-indigo-200/70 bg-indigo-50/50 p-4 dark:border-indigo-500/20 dark:bg-indigo-500/5">
              <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                {doc.currentVersion ? `Processing version ${doc.pendingVersion?.versionNo ?? ''}` : 'Processing your document'}
              </p>
              <p className="mt-0.5 text-xs leading-5 text-zinc-600 dark:text-zinc-400">
                {doc.currentVersion
                  ? `Answers keep using version ${doc.currentVersion.versionNo} until the new version is ready. Then the old text is removed from search.`
                  : 'Reading the text, splitting it into passages and writing an overview. This usually takes under a minute.'}
              </p>
              <ProgressBar value={(doc.currentVersion ? doc.pendingVersion : version)?.progress ?? 0} className="mt-3" />
            </div>
          ) : null}

          {doc && !doc.currentVersion && doc.pendingVersion?.status === 'failed' ? (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50/70 p-4 dark:border-red-500/30 dark:bg-red-500/10">
              <p className="flex items-center gap-2 text-sm font-medium text-red-800 dark:text-red-300">
                <AlertCircle className="size-4" /> This document could not be processed
              </p>
              <p className="mt-1 pl-6 text-[0.8125rem] leading-5 text-red-700 dark:text-red-300/80">
                {doc.pendingVersion.error ?? 'Unknown error.'} You can upload a different version or delete it.
              </p>
            </div>
          ) : null}

          <section className="space-y-3">
            <SectionTitle>Overview</SectionTitle>
            {overview ? (
              <>
                <p className="text-sm leading-6 text-zinc-700 dark:text-zinc-300">{overview.summary}</p>
                {overview.keyTopics.length ? (
                  <div>
                    <p className="mb-1.5 text-xs font-medium text-zinc-500">Key topics</p>
                    <ul className="flex flex-wrap gap-1.5">
                      {overview.keyTopics.map((topic) => (
                        <li key={topic}>
                          <Badge tone="neutral" className="py-1 text-xs">
                            {topic}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </>
            ) : doc && (busy || !detail) ? (
              <div className="space-y-2">
                <Skeleton className="h-3.5 w-full" />
                <Skeleton className="h-3.5 w-11/12" />
                <Skeleton className="h-3.5 w-2/3" />
              </div>
            ) : (
              <p className="text-sm text-zinc-500">No overview is available for this document.</p>
            )}
          </section>

          {overview?.suggestedQuestions.length && doc?.currentVersion ? (
            <section className="space-y-2.5">
              <SectionTitle>
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="size-3.5 text-indigo-500" /> Questions to ask
                </span>
              </SectionTitle>
              <ul className="space-y-1.5">
                {overview.suggestedQuestions.map((question) => (
                  <li key={question} className="group flex items-stretch gap-1">
                    <button
                      type="button"
                      onClick={() => onAsk(question, doc.id, true)}
                      title="Ask in a new chat"
                      className="flex min-w-0 flex-1 items-start gap-2.5 rounded-lg border border-zinc-200 px-3 py-2 text-left text-[0.8125rem] leading-5 text-zinc-700 transition-colors outline-none hover:border-indigo-300 hover:bg-indigo-50/40 focus-visible:ring-2 focus-visible:ring-indigo-500/70 dark:border-zinc-800 dark:text-zinc-300 dark:hover:border-indigo-500/40 dark:hover:bg-indigo-500/5"
                    >
                      <MessageSquarePlus className="mt-0.5 size-3.5 shrink-0 text-zinc-400 group-hover:text-indigo-500" />
                      <span>{question}</span>
                    </button>
                    {hasActiveConversation ? (
                      <IconButton
                        label="Ask in the current chat"
                        className="h-auto w-9 rounded-lg border border-zinc-200 dark:border-zinc-800"
                        onClick={() => onAsk(question, doc.id, false)}
                      >
                        <CornerDownLeft className="size-3.5" />
                      </IconButton>
                    ) : null}
                  </li>
                ))}
              </ul>
              <p className="text-[0.6875rem] text-zinc-500">Questions are answered from this document only.</p>
            </section>
          ) : null}

          <section className="space-y-1">
            <SectionTitle>Version history</SectionTitle>
            {versions ? (
              <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {versions.map((item) => (
                  <VersionItem key={item.id} version={item} documentId={doc?.id ?? ''} isCurrent={item.id === doc?.currentVersion?.id} />
                ))}
              </ul>
            ) : (
              <div className="space-y-2 pt-2">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            )}
            <p className="pt-1 text-[0.6875rem] leading-4 text-zinc-500">
              When a new version is ready, the previous version&apos;s file and text are deleted and answers only use the new one.
            </p>
          </section>
        </div>

        <div className="flex shrink-0 flex-col gap-2 border-t border-zinc-200 bg-zinc-50/70 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800 dark:bg-zinc-900/60">
          <Button variant="ghost" className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-500/10 dark:hover:text-red-300" icon={<Trash2 className="size-4" />} onClick={() => setConfirmDelete(true)} disabled={!doc}>
            Delete document
          </Button>
          <Button variant="outline" icon={<FileUp className="size-4" />} onClick={() => fileInputRef.current?.click()} disabled={!doc || Boolean(doc.pendingVersion && isInProgress(doc.pendingVersion) && doc.currentVersion)}>
            Upload new version
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPT_ATTRIBUTE}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file && doc) onUploadVersion(doc.id, file);
            }}
          />
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Delete this document?"
        description={
          <>
            <strong className="font-medium text-zinc-900 dark:text-zinc-100">{doc?.title}</strong> will be permanently deleted. This cannot be undone.
          </>
        }
        confirmLabel="Delete permanently"
        danger
        onConfirm={async () => {
          if (doc) await onDeleted(doc.id);
        }}
      >
        <ul className="list-disc space-y-1 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-[0.8125rem] leading-5 text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
          <li className="ml-4">The original file{versions && versions.length > 1 ? ` and all ${versions.length} versions` : ''}</li>
          <li className="ml-4">Its extracted text and search index</li>
          <li className="ml-4">Past answers that used it (they will show as removed)</li>
        </ul>
      </ConfirmDialog>
    </Dialog>
  );
}
