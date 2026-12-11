/** Reading documents and versions into the shared API shapes. */
import type { DocumentDetail, DocumentOverview, DocumentSummary, DocumentVersion, VersionStatus } from '@docchat/shared';
import type { Queryable } from '../db/index.js';

interface VersionRow {
  id: string;
  document_id: string;
  version_no: number;
  filename: string;
  mime_type: string;
  size_bytes: number;
  status: VersionStatus;
  progress: number;
  error: string | null;
  page_count: number | null;
  chunk_count: number | null;
  pages_without_text: number[];
  overview: DocumentOverview | null;
  created_at: Date | string;
  ready_at: Date | string | null;
}

interface DocumentRow {
  id: string;
  title: string;
  current_version_id: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

const iso = (d: Date | string) => new Date(d).toISOString();

export function toVersion(v: VersionRow): DocumentVersion {
  return {
    id: v.id,
    versionNo: v.version_no,
    filename: v.filename,
    mimeType: v.mime_type,
    sizeBytes: v.size_bytes,
    status: v.status,
    progress: v.progress,
    error: v.error,
    pageCount: v.page_count,
    chunkCount: v.chunk_count,
    pagesWithoutText: v.pages_without_text ?? [],
    createdAt: iso(v.created_at),
    readyAt: v.ready_at ? iso(v.ready_at) : null,
  };
}

function toDetail(doc: DocumentRow, versions: VersionRow[]): DocumentDetail {
  const sorted = [...versions].sort((a, b) => b.version_no - a.version_no);
  const current = sorted.find((v) => v.id === doc.current_version_id) ?? null;
  // A newer upload that has not replaced the current version yet (or failed to)
  const pending =
    sorted.find(
      (v) => (!current || v.version_no > current.version_no) && ['queued', 'processing', 'failed'].includes(v.status),
    ) ?? null;
  return {
    id: doc.id,
    title: doc.title,
    createdAt: iso(doc.created_at),
    updatedAt: iso(doc.updated_at),
    currentVersion: current ? toVersion(current) : null,
    pendingVersion: pending ? toVersion(pending) : null,
    overview: current?.overview ?? null,
    versions: sorted.map(toVersion),
  };
}

const VERSION_COLUMNS = `id, document_id, version_no, filename, mime_type, size_bytes, status, progress, error,
  page_count, chunk_count, pages_without_text, overview, created_at, ready_at`;

/** All of the current user's documents (RLS limits the rows). */
export async function listDocuments(tx: Queryable): Promise<DocumentDetail[]> {
  const docs = await tx.query<DocumentRow>(
    `SELECT id, title, current_version_id, created_at, updated_at FROM documents ORDER BY updated_at DESC`,
  );
  if (docs.length === 0) return [];
  const versions = await tx.query<VersionRow>(`SELECT ${VERSION_COLUMNS} FROM document_versions`);
  return docs.map((d) =>
    toDetail(
      d,
      versions.filter((v) => v.document_id === d.id),
    ),
  );
}

export async function getDocument(tx: Queryable, id: string): Promise<DocumentDetail | null> {
  const [doc] = await tx.query<DocumentRow>(
    `SELECT id, title, current_version_id, created_at, updated_at FROM documents WHERE id = $1`,
    [id],
  );
  if (!doc) return null;
  const versions = await tx.query<VersionRow>(`SELECT ${VERSION_COLUMNS} FROM document_versions WHERE document_id = $1`, [id]);
  return toDetail(doc, versions);
}

export function toSummary({ versions: _versions, ...rest }: DocumentDetail): DocumentSummary {
  return rest;
}
