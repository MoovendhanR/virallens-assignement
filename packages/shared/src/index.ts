/**
 * The API contract shared by the Express API and the Next.js app.
 * Request bodies are validated with these Zod schemas on the server.
 */
import { z } from 'zod';

// ---------- limits ----------

export const LIMITS = {
  maxFileBytes: 25 * 1024 * 1024,
  maxDocumentsPerUser: 100,
  maxQuestionChars: 2000,
  passwordMinChars: 8,
} as const;

/** File types we can read. Scanned (image-only) PDFs are rejected with a clear message. */
export const ACCEPTED_TYPES = {
  'application/pdf': '.pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'text/markdown': '.md',
  'text/plain': '.txt',
} as const;
export const ACCEPTED_EXTENSIONS = ['.pdf', '.docx', '.md', '.txt'] as const;

// ---------- auth ----------

export const signupSchema = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(LIMITS.passwordMinChars).max(200),
});
export type SignupInput = z.infer<typeof signupSchema>;

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(1).max(200),
});
export type LoginInput = z.infer<typeof loginSchema>;

export interface User {
  id: string;
  name: string;
  email: string;
  createdAt: string;
}

// ---------- documents ----------

/**
 * queued -> processing -> ready | failed.
 * A version becomes `superseded` when a newer version of the same document is ready;
 * its text and file are deleted at that moment, only this metadata row remains.
 */
export type VersionStatus = 'queued' | 'processing' | 'ready' | 'failed' | 'superseded';

export interface DocumentVersion {
  id: string;
  versionNo: number;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  status: VersionStatus;
  /** 0-100 while processing */
  progress: number;
  error: string | null;
  pageCount: number | null;
  chunkCount: number | null;
  /** Pages that had no extractable text (likely scanned images) */
  pagesWithoutText: number[];
  createdAt: string;
  readyAt: string | null;
}

export interface DocumentOverview {
  /** 2-4 sentence plain-language summary, generated when the document is processed */
  summary: string;
  /** Main topics, for people who did not write the document */
  keyTopics: string[];
  suggestedQuestions: string[];
}

export interface DocumentSummary {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  /** The version answers come from. Null until the first version is ready. */
  currentVersion: DocumentVersion | null;
  /** A newer version that is still processing or failed, if any */
  pendingVersion: DocumentVersion | null;
  overview: DocumentOverview | null;
}

export interface DocumentDetail extends DocumentSummary {
  versions: DocumentVersion[];
}

/** Returned with HTTP 409 when an upload has the same name as an existing document. */
export interface SameNameConflict {
  code: 'SAME_NAME';
  message: string;
  documentId: string;
  documentTitle: string;
}

// ---------- chat ----------

export const askSchema = z.object({
  question: z.string().trim().min(1).max(LIMITS.maxQuestionChars),
  /** Restrict the answer to these documents. Empty or missing = all my documents. */
  documentIds: z.array(z.string().uuid()).max(50).optional(),
});
export type AskInput = z.infer<typeof askSchema>;

export const renameConversationSchema = z.object({
  title: z.string().trim().min(1).max(120),
});

/** One source passed to the model. `n` is the number the answer cites as [n]. */
export interface Source {
  n: number;
  chunkId: string;
  documentId: string;
  documentTitle: string;
  versionId: string;
  versionNo: number;
  pageStart: number | null;
  pageEnd: number | null;
  heading: string | null;
  /** The chunk text the model saw */
  excerpt: string;
}

/**
 * ok          - answer with at least one valid citation
 * not_found   - the documents do not contain the answer; we say so instead of guessing
 * unverified  - the model answered without citing any source; shown with a warning
 * removed     - the answer relied on a document the user has since deleted
 */
export type AnswerStatus = 'ok' | 'not_found' | 'unverified' | 'removed';

/** A source as stored with a past answer. `stale` = its document has a newer version now. */
export interface Citation extends Source {
  stale?: boolean;
}

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  status: AnswerStatus | null;
  /** Only the sources the answer actually cited */
  citations: Citation[];
  createdAt: string;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationDetail extends Conversation {
  messages: Message[];
}

/**
 * Server-Sent Events sent by POST /api/conversations/:id/messages.
 * Each event is `event: <type>` + `data: <json>`.
 */
export type ChatEvent =
  | { type: 'question'; message: Message }
  | { type: 'sources'; sources: Source[] }
  | { type: 'token'; text: string }
  | { type: 'done'; message: Message }
  | { type: 'error'; message: string };

// ---------- misc ----------

export interface Health {
  ok: true;
  /** 'gemini' or 'offline' (demo mode without an API key) */
  aiProvider: string;
  database: 'postgres' | 'embedded';
}

export interface ApiError {
  error: string;
  code?: string;
  details?: unknown;
}
