import { AlertTriangle, CheckCircle2, CircleDashed, FileText, FileType2, Hash, Loader2, XCircle } from 'lucide-react';
import type { DocumentSummary, DocumentVersion } from '@docchat/shared';
import { Badge } from '@/components/ui/Badge';
import { cn } from '@/lib/cn';
import { fileKind, plural, type FileKind } from '@/lib/format';

/** The version to describe in lists: the current one, or the first upload while it is processing. */
export function displayVersion(doc: DocumentSummary): DocumentVersion | null {
  return doc.currentVersion ?? doc.pendingVersion;
}

export function VersionStatusBadge({ version }: { version: DocumentVersion }) {
  switch (version.status) {
    case 'queued':
      return (
        <Badge tone="neutral">
          <CircleDashed className="size-3" /> Queued
        </Badge>
      );
    case 'processing':
      return (
        <Badge tone="accent">
          <Loader2 className="size-3 animate-spin" /> {Math.round(version.progress)}%
        </Badge>
      );
    case 'ready':
      return (
        <Badge tone="success">
          <CheckCircle2 className="size-3" /> Ready
        </Badge>
      );
    case 'failed':
      return (
        <Badge tone="danger">
          <XCircle className="size-3" /> Failed
        </Badge>
      );
    case 'superseded':
      return <Badge tone="neutral">Replaced</Badge>;
  }
}

const KIND_STYLE: Record<FileKind, string> = {
  pdf: 'bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-400',
  docx: 'bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-400',
  md: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
  txt: 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400',
  other: 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400',
};

export function FileIcon({ filename, className }: { filename: string; className?: string }) {
  const kind = fileKind(filename);
  const Icon = kind === 'md' ? Hash : kind === 'docx' ? FileType2 : FileText;
  return (
    <span className={cn('inline-flex size-8 shrink-0 items-center justify-center rounded-lg', KIND_STYLE[kind], className)} aria-hidden>
      <Icon className="size-4" />
    </span>
  );
}

/** "N pages had no readable text (scanned?) and can't be searched" */
export function NoTextWarning({ pages, compact = false }: { pages: number[]; compact?: boolean }) {
  if (pages.length === 0) return null;
  const list = pages.length <= 8 ? ` (${pages.join(', ')})` : '';
  return (
    <span className={cn('flex items-start gap-1.5 text-amber-700 dark:text-amber-400', compact ? 'text-[0.6875rem] leading-4' : 'text-xs leading-5')}>
      <AlertTriangle className={cn('shrink-0', compact ? 'mt-px size-3' : 'mt-0.5 size-3.5')} />
      <span>
        {plural(pages.length, 'page')}
        {compact ? '' : list} had no readable text (scanned?) and can&apos;t be searched.
      </span>
    </span>
  );
}
