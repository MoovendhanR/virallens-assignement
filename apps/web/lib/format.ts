import { ACCEPTED_EXTENSIONS, LIMITS } from '@docchat/shared';
import type { DocumentSummary, DocumentVersion, Source } from '@docchat/shared';

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const dateFormat = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const dateTimeFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

export function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : dateFormat.format(date);
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : dateTimeFormat.format(date);
}

/** "just now", "5m ago", "3h ago", "2d ago", or a date. */
export function formatRelative(iso: string, now = Date.now()): string {
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return '';
  const seconds = Math.max(0, Math.round((now - time) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  return formatDate(iso);
}

/** "Page 4", "Pages 4–6", or null when the source has no page numbers (e.g. Markdown). */
export function pageLabel(source: Pick<Source, 'pageStart' | 'pageEnd'>): string | null {
  const { pageStart, pageEnd } = source;
  if (pageStart == null) return null;
  if (pageEnd == null || pageEnd === pageStart) return `Page ${pageStart}`;
  return `Pages ${pageStart}–${pageEnd}`;
}

/** Short form for compact rows: "p. 4" / "pp. 4–6". */
export function shortPageLabel(source: Pick<Source, 'pageStart' | 'pageEnd'>): string | null {
  const { pageStart, pageEnd } = source;
  if (pageStart == null) return null;
  if (pageEnd == null || pageEnd === pageStart) return `p. ${pageStart}`;
  return `pp. ${pageStart}–${pageEnd}`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase() || '?';
}

export type FileKind = 'pdf' | 'docx' | 'md' | 'txt' | 'other';

export function fileKind(filenameOrMime: string): FileKind {
  const value = filenameOrMime.toLowerCase();
  if (value.endsWith('.pdf') || value === 'application/pdf') return 'pdf';
  if (value.endsWith('.docx') || value.includes('wordprocessingml')) return 'docx';
  if (value.endsWith('.md') || value === 'text/markdown') return 'md';
  if (value.endsWith('.txt') || value === 'text/plain') return 'txt';
  return 'other';
}

export function extensionOf(filename: string): string {
  const dot = filename.lastIndexOf('.');
  return dot === -1 ? '' : filename.slice(dot).toLowerCase();
}

export const ACCEPT_ATTRIBUTE = ACCEPTED_EXTENSIONS.join(',');

/** Client-side check before uploading; the server checks again. */
export function validateFile(file: File): string | null {
  const ext = extensionOf(file.name);
  if (!(ACCEPTED_EXTENSIONS as readonly string[]).includes(ext)) {
    return `${file.name}: only PDF, Word (.docx), Markdown and text files are supported.`;
  }
  if (file.size > LIMITS.maxFileBytes) {
    return `${file.name} is ${formatBytes(file.size)}. The limit is ${formatBytes(LIMITS.maxFileBytes)}.`;
  }
  if (file.size === 0) return `${file.name} is empty.`;
  return null;
}

export function isInProgress(version: DocumentVersion | null): boolean {
  return version?.status === 'queued' || version?.status === 'processing';
}

/** Any version of the document still being processed (needs polling). */
export function documentIsBusy(doc: DocumentSummary): boolean {
  return isInProgress(doc.currentVersion) || isInProgress(doc.pendingVersion);
}

/** Ready documents can be searched and picked in the scope selector. */
export function documentIsReady(doc: DocumentSummary): boolean {
  return doc.currentVersion?.status === 'ready';
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}
