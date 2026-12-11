/**
 * Typed client for the DocChat API. Everything is same-origin under /api
 * (Next rewrites it to the Express server), so the httpOnly session cookie
 * is sent automatically.
 */
import type {
  AskInput,
  ChatEvent,
  Conversation,
  ConversationDetail,
  DocumentDetail,
  DocumentSummary,
  Health,
  LoginInput,
  SameNameConflict,
  SignupInput,
  User,
} from '@docchat/shared';

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string | undefined;
  readonly body: unknown;

  constructor(status: number, message: string, code?: string, body?: unknown) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
    this.body = body;
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiRequestError && error.status === 401;
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

/** A human-readable message for any thrown value. */
export function errorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (error instanceof ApiRequestError || error instanceof Error) return error.message || fallback;
  return fallback;
}

const STATUS_MESSAGES: Record<number, string> = {
  400: 'That request was not valid.',
  401: 'Please sign in again.',
  403: 'You do not have access to that.',
  404: 'That item no longer exists.',
  413: 'That file is too large.',
  415: 'That file type is not supported.',
  429: 'Too many requests. Please wait a moment and try again.',
  500: 'The server had a problem. Please try again.',
  502: 'The server is not reachable right now.',
  503: 'The server is not reachable right now.',
};

function parseJson(text: string): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function toError(status: number, body: unknown): ApiRequestError {
  const message =
    isRecord(body) && typeof body.error === 'string' && body.error
      ? body.error
      : isRecord(body) && typeof body.message === 'string' && body.message
        ? body.message
        : (STATUS_MESSAGES[status] ?? `Request failed (${status}).`);
  const code = isRecord(body) && typeof body.code === 'string' ? body.code : undefined;
  return new ApiRequestError(status, message, code, body);
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
}

async function send(path: string, { method = 'GET', body, signal }: RequestOptions = {}): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      signal,
      credentials: 'same-origin',
      headers: body === undefined ? { Accept: 'application/json' } : { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    if (isAbortError(error)) throw error;
    throw new ApiRequestError(0, 'Could not reach the server. Check your connection and try again.');
  }
  if (!response.ok) {
    throw toError(response.status, parseJson(await response.text()));
  }
  return response;
}

/** JSON request; resolves with the parsed body. */
async function request<T>(path: string, options?: RequestOptions): Promise<T> {
  const response = await send(path, options);
  return parseJson(await response.text()) as T;
}

/** Request with no meaningful response body (204). */
async function requestVoid(path: string, options?: RequestOptions): Promise<void> {
  await send(path, options);
}

// ---------- uploads ----------

export type UploadResult =
  | { kind: 'accepted'; document: DocumentSummary }
  | { kind: 'same_name'; conflict: SameNameConflict }
  | { kind: 'unchanged'; message: string };

export interface UploadOptions {
  /** Upload as a new version of this document. */
  documentId?: string;
  /** Upload as a separate document even if the name matches. */
  keepBoth?: boolean;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

function isSameNameConflict(body: unknown): body is SameNameConflict {
  return isRecord(body) && body.code === 'SAME_NAME' && typeof body.documentId === 'string';
}

/** Multipart upload with progress (XHR, because fetch cannot report upload progress). */
function uploadDocument(file: File, options: UploadOptions = {}): Promise<UploadResult> {
  return new Promise<UploadResult>((resolve, reject) => {
    const form = new FormData();
    form.append('file', file, file.name);
    if (options.documentId) form.append('documentId', options.documentId);
    if (options.keepBoth) form.append('keepBoth', 'true');

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/documents');
    xhr.withCredentials = true;
    xhr.setRequestHeader('Accept', 'application/json');

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) options.onProgress?.(event.loaded / event.total);
    };
    xhr.onload = () => {
      const body = parseJson(xhr.responseText);
      if (xhr.status >= 200 && xhr.status < 300 && isRecord(body) && isRecord(body.document)) {
        resolve({ kind: 'accepted', document: body.document as unknown as DocumentSummary });
        return;
      }
      if (xhr.status === 409 && isSameNameConflict(body)) {
        resolve({ kind: 'same_name', conflict: body });
        return;
      }
      if (xhr.status === 409 && isRecord(body) && body.code === 'UNCHANGED') {
        const message = typeof body.error === 'string' ? body.error : typeof body.message === 'string' ? body.message : '';
        resolve({ kind: 'unchanged', message: message || 'This file is identical to the current version.' });
        return;
      }
      reject(toError(xhr.status, body));
    };
    xhr.onerror = () => reject(new ApiRequestError(0, 'Upload failed. Check your connection and try again.'));
    xhr.onabort = () => reject(new DOMException('Upload cancelled', 'AbortError'));

    if (options.signal) {
      if (options.signal.aborted) {
        reject(new DOMException('Upload cancelled', 'AbortError'));
        return;
      }
      options.signal.addEventListener('abort', () => xhr.abort(), { once: true });
    }
    xhr.send(form);
  });
}

// ---------- Server-Sent Events ----------

export interface SseMessage {
  event: string;
  data: string;
}

/** Parses a text/event-stream body into events (spec-compliant enough for our server). */
export async function* readEventStream(stream: ReadableStream<Uint8Array>): AsyncGenerator<SseMessage> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const parseBlock = (block: string): SseMessage | null => {
    let event = 'message';
    const data: string[] = [];
    for (const rawLine of block.split(/\r\n|\r|\n/)) {
      if (!rawLine || rawLine.startsWith(':')) continue;
      const colon = rawLine.indexOf(':');
      const field = colon === -1 ? rawLine : rawLine.slice(0, colon);
      let value = colon === -1 ? '' : rawLine.slice(colon + 1);
      if (value.startsWith(' ')) value = value.slice(1);
      if (field === 'event') event = value;
      else if (field === 'data') data.push(value);
    }
    return data.length ? { event, data: data.join('\n') } : null;
  };

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let match = /\r\n\r\n|\n\n|\r\r/.exec(buffer);
      while (match) {
        const block = buffer.slice(0, match.index);
        buffer = buffer.slice(match.index + match[0].length);
        const message = parseBlock(block);
        if (message) yield message;
        match = /\r\n\r\n|\n\n|\r\r/.exec(buffer);
      }
    }
    buffer += decoder.decode();
    const last = parseBlock(buffer);
    if (last) yield last;
  } finally {
    reader.releaseLock();
  }
}

const CHAT_EVENT_TYPES = new Set(['question', 'sources', 'token', 'done', 'error']);

function toChatEvent(message: SseMessage): ChatEvent | null {
  const parsed = parseJson(message.data);
  if (!isRecord(parsed)) return null;
  const type = typeof parsed.type === 'string' ? parsed.type : message.event;
  if (!CHAT_EVENT_TYPES.has(type)) return null;
  return { ...parsed, type } as unknown as ChatEvent;
}

/**
 * Asks a question. Resolves when the stream ends; every event is passed to `onEvent`
 * as it arrives. Throws ApiRequestError if the server rejects the request up front.
 */
async function ask(
  conversationId: string,
  input: AskInput,
  { onEvent, signal }: { onEvent: (event: ChatEvent) => void; signal?: AbortSignal },
): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}/messages`, {
      method: 'POST',
      signal,
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify(input),
    });
  } catch (error) {
    if (isAbortError(error)) throw error;
    throw new ApiRequestError(0, 'Could not reach the server. Check your connection and try again.');
  }
  if (!response.ok) throw toError(response.status, parseJson(await response.text()));
  if (!response.body) throw new ApiRequestError(response.status, 'The server sent an empty response.');

  for await (const message of readEventStream(response.body)) {
    const event = toChatEvent(message);
    if (event) onEvent(event);
  }
}

// ---------- endpoints ----------

const id = (value: string) => encodeURIComponent(value);

export const api = {
  // auth
  me: (signal?: AbortSignal) => request<{ user: User }>('/api/auth/me', { signal }),
  signup: (input: SignupInput) => request<{ user: User }>('/api/auth/signup', { method: 'POST', body: input }),
  login: (input: LoginInput) => request<{ user: User }>('/api/auth/login', { method: 'POST', body: input }),
  logout: () => requestVoid('/api/auth/logout', { method: 'POST' }),
  deleteAccount: (password: string) => requestVoid('/api/auth/me', { method: 'DELETE', body: { password } }),

  health: () => request<Health>('/api/health'),

  // documents
  listDocuments: (signal?: AbortSignal) => request<{ documents: DocumentSummary[] }>('/api/documents', { signal }),
  getDocument: (documentId: string, signal?: AbortSignal) =>
    request<{ document: DocumentDetail }>(`/api/documents/${id(documentId)}`, { signal }),
  renameDocument: (documentId: string, title: string) =>
    request<{ document: DocumentSummary }>(`/api/documents/${id(documentId)}`, { method: 'PATCH', body: { title } }),
  deleteDocument: (documentId: string) => requestVoid(`/api/documents/${id(documentId)}`, { method: 'DELETE' }),
  uploadDocument,
  fileUrl: (documentId: string, versionId: string, page?: number | null) =>
    `/api/documents/${id(documentId)}/versions/${id(versionId)}/file${page ? `#page=${page}` : ''}`,

  // conversations
  listConversations: (signal?: AbortSignal) => request<{ conversations: Conversation[] }>('/api/conversations', { signal }),
  createConversation: () => request<{ conversation: Conversation }>('/api/conversations', { method: 'POST', body: {} }),
  getConversation: (conversationId: string, signal?: AbortSignal) =>
    request<{ conversation: ConversationDetail }>(`/api/conversations/${id(conversationId)}`, { signal }),
  renameConversation: (conversationId: string, title: string) =>
    request<{ conversation: Conversation }>(`/api/conversations/${id(conversationId)}`, { method: 'PATCH', body: { title } }),
  deleteConversation: (conversationId: string) => requestVoid(`/api/conversations/${id(conversationId)}`, { method: 'DELETE' }),
  ask,
};
