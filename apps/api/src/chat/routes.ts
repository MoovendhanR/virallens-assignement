import { Router, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import {
  askSchema,
  renameConversationSchema,
  type ChatEvent,
  type Citation,
  type Conversation,
  type Message,
  type Source,
} from '@docchat/shared';
import { z } from 'zod';
import { requireAuth } from '../auth.js';
import { withUser, type Queryable } from '../db/index.js';
import { HttpError, parseBody } from '../http.js';
import { getLlm } from '../llm/index.js';
import {
  ANSWER_SYSTEM_PROMPT,
  NO_DOCUMENTS_MESSAGE,
  NOT_FOUND_MESSAGE,
  REWRITE_SYSTEM_PROMPT,
  buildAnswerPrompt,
  buildRewritePrompt,
  canDecideNotFound,
  finalizeAnswer,
  isNotFound,
  type FinalAnswer,
} from './answer.js';
import { retrieve } from './retrieve.js';

const idParam = z.string().uuid();
const HISTORY_MESSAGES = 6;

interface ConversationRow {
  id: string;
  title: string;
  created_at: Date | string;
  updated_at: Date | string;
}

interface MessageRow {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  status: Message['status'];
  citations: Citation[];
  created_at: Date | string;
}

const iso = (d: Date | string) => new Date(d).toISOString();
const toConversation = (c: ConversationRow): Conversation => ({
  id: c.id,
  title: c.title,
  createdAt: iso(c.created_at),
  updatedAt: iso(c.updated_at),
});

/** Marks citations whose document has moved on to a newer version since the answer was given. */
async function toMessages(tx: Queryable, rows: MessageRow[]): Promise<Message[]> {
  const current = new Map(
    (await tx.query<{ id: string; current_version_id: string | null }>(`SELECT id, current_version_id FROM documents`)).map(
      (d) => [d.id, d.current_version_id],
    ),
  );
  return rows.map((m) => ({
    id: m.id,
    role: m.role,
    content: m.content,
    status: m.status,
    citations: (m.citations ?? []).map((c) => ({ ...c, stale: current.get(c.documentId) !== c.versionId })),
    createdAt: iso(m.created_at),
  }));
}

async function insertMessage(
  tx: Queryable,
  userId: string,
  conversationId: string,
  role: 'user' | 'assistant',
  answer: { content: string; status?: FinalAnswer['status'] | null; citations?: Citation[]; documentIds?: string[] },
): Promise<Message> {
  const [row] = await tx.query<MessageRow>(
    `INSERT INTO messages (conversation_id, user_id, role, content, status, citations, document_ids)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, role, content, status, citations, created_at`,
    [
      conversationId,
      userId,
      role,
      answer.content,
      answer.status ?? null,
      JSON.stringify(answer.citations ?? []),
      answer.documentIds ?? [],
    ],
  );
  await tx.query(`UPDATE conversations SET updated_at = now() WHERE id = $1`, [conversationId]);
  return (await toMessages(tx, [row!]))[0]!;
}

function openStream(res: Response): (event: ChatEvent) => void {
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();
  return (event) => {
    if (!res.writableEnded) res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
  };
}

export function chatRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res) => {
    const rows = await withUser(req.userId!, (tx) =>
      tx.query<ConversationRow>(`SELECT * FROM conversations ORDER BY updated_at DESC LIMIT 200`),
    );
    res.json({ conversations: rows.map(toConversation) });
  });

  router.post('/', async (req, res) => {
    const [row] = await withUser(req.userId!, (tx) =>
      tx.query<ConversationRow>(`INSERT INTO conversations (user_id) VALUES ($1) RETURNING *`, [req.userId]),
    );
    res.status(201).json({ conversation: toConversation(row!) });
  });

  router.get('/:id', async (req, res) => {
    const id = parseBody(idParam, req.params.id);
    const conversation = await withUser(req.userId!, async (tx) => {
      const [c] = await tx.query<ConversationRow>(`SELECT * FROM conversations WHERE id = $1`, [id]);
      if (!c) return null;
      const rows = await tx.query<MessageRow>(
        `SELECT id, role, content, status, citations, created_at FROM messages
          WHERE conversation_id = $1 ORDER BY created_at, role DESC`,
        [id],
      );
      return { ...toConversation(c), messages: await toMessages(tx, rows) };
    });
    if (!conversation) throw new HttpError(404, 'Conversation not found.');
    res.json({ conversation });
  });

  router.patch('/:id', async (req, res) => {
    const id = parseBody(idParam, req.params.id);
    const { title } = parseBody(renameConversationSchema, req.body);
    const [row] = await withUser(req.userId!, (tx) =>
      tx.query<ConversationRow>(`UPDATE conversations SET title = $2 WHERE id = $1 RETURNING *`, [id, title]),
    );
    if (!row) throw new HttpError(404, 'Conversation not found.');
    res.json({ conversation: toConversation(row) });
  });

  router.delete('/:id', async (req, res) => {
    const id = parseBody(idParam, req.params.id);
    const rows = await withUser(req.userId!, (tx) => tx.query(`DELETE FROM conversations WHERE id = $1 RETURNING id`, [id]));
    if (!rows.length) throw new HttpError(404, 'Conversation not found.');
    res.status(204).end();
  });

  /**
   * Ask a question. Streams Server-Sent Events: question -> sources -> token* -> done.
   * Network calls (embedding, generation) happen outside database transactions.
   */
  router.post(
    '/:id/messages',
    rateLimit({
      windowMs: 60 * 1000,
      limit: 20,
      keyGenerator: (req) => req.userId ?? 'anonymous',
      message: { error: 'You are asking very quickly. Wait a moment and try again.' },
    }),
    async (req, res) => {
      const conversationId = parseBody(idParam, req.params.id);
      const { question, documentIds } = parseBody(askSchema, req.body);
      const userId = req.userId!;
      const llm = getLlm();

      // 1. Save the question, read recent history, set the title from the first question.
      const start = await withUser(userId, async (tx) => {
        const [c] = await tx.query<ConversationRow & { message_count: number }>(
          `SELECT c.*, (SELECT count(*)::int FROM messages m WHERE m.conversation_id = c.id) AS message_count
             FROM conversations c WHERE c.id = $1`,
          [conversationId],
        );
        if (!c) return null;
        const history = (
          await tx.query<{ role: string; content: string }>(
            `SELECT role, content FROM messages WHERE conversation_id = $1 AND status IS DISTINCT FROM 'removed'
              ORDER BY created_at DESC, role LIMIT $2`,
            [conversationId, HISTORY_MESSAGES],
          )
        ).reverse();
        if (c.message_count === 0) {
          const title = question.length > 60 ? `${question.slice(0, 57).trimEnd()}...` : question;
          await tx.query(`UPDATE conversations SET title = $2 WHERE id = $1`, [conversationId, title]);
        }
        const message = await insertMessage(tx, userId, conversationId, 'user', { content: question });
        return { history, message };
      });
      if (!start) throw new HttpError(404, 'Conversation not found.');

      const send = openStream(res);
      const abort = new AbortController();
      res.on('close', () => abort.abort());
      send({ type: 'question', message: start.message });

      try {
        // 2. Follow-ups ("and for the Plus plan?") are rewritten into a standalone search query.
        let searchQuery = question;
        if (start.history.length && llm.name !== 'offline') {
          searchQuery =
            (
              await llm.complete({
                system: REWRITE_SYSTEM_PROMPT,
                prompt: buildRewritePrompt(question, start.history),
                temperature: 0,
                signal: abort.signal,
              })
            ).trim() || question;
        }

        // 3. Retrieve (under RLS: only this user's current versions).
        const [queryVector] = await llm.embed([searchQuery], 'query');
        const sources: Source[] = await withUser(userId, (tx) => retrieve(tx, queryVector!, searchQuery, documentIds));
        send({ type: 'sources', sources });

        let answer: FinalAnswer;
        if (sources.length === 0) {
          const hasDocs = await withUser(userId, (tx) =>
            tx.query(`SELECT 1 FROM documents WHERE current_version_id IS NOT NULL LIMIT 1`),
          );
          answer = { content: hasDocs.length ? NOT_FOUND_MESSAGE : NO_DOCUMENTS_MESSAGE, status: 'not_found', citations: [] };
          send({ type: 'token', text: answer.content });
        } else {
          // 4. Generate. Hold back the first few characters until we know it is not NOT_FOUND.
          let buffered = '';
          let decided = false;
          const raw = await llm.stream(
            {
              system: ANSWER_SYSTEM_PROMPT,
              prompt: buildAnswerPrompt(question, sources, start.history),
              temperature: 0.1,
              signal: abort.signal,
            },
            (text) => {
              if (decided) {
                send({ type: 'token', text });
                return;
              }
              buffered += text;
              if (canDecideNotFound(buffered)) {
                decided = true;
                if (!isNotFound(buffered)) send({ type: 'token', text: buffered });
              }
            },
          );
          if (!decided && !isNotFound(raw)) send({ type: 'token', text: buffered });
          // 5. Check the citations against the sources actually given.
          answer = finalizeAnswer(raw, sources);
          if (answer.status === 'not_found') send({ type: 'token', text: answer.content });
        }

        const message = await withUser(userId, (tx) =>
          insertMessage(tx, userId, conversationId, 'assistant', {
            ...answer,
            // every document the model saw, so deleting any of them removes this answer
            // (a "not found" reply contains nothing from the documents)
            documentIds: answer.status === 'not_found' ? [] : [...new Set(sources.map((s) => s.documentId))],
          }),
        );
        send({ type: 'done', message });
      } catch (err) {
        if (!abort.signal.aborted) {
          console.error('[chat] answer failed', err);
          send({ type: 'error', message: 'Something went wrong while answering. Please try again.' });
        }
      } finally {
        res.end();
      }
    },
  );

  return router;
}
