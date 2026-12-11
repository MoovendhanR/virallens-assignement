import { readFileSync } from 'node:fs';
import request from 'supertest';
import type { ChatEvent, Message } from '@docchat/shared';
import { createApp } from '../src/app.js';
import { useInMemoryDb } from '../src/db/index.js';
import { migrate } from '../src/db/migrate.js';
import { drainQueue } from '../src/ingest/worker.js';
import { createOffline } from '../src/llm/offline.js';
import { setLlm } from '../src/llm/index.js';

export const sample = (name: string) => readFileSync(new URL(`../../../samples/${name}`, import.meta.url));

export async function setup() {
  useInMemoryDb();
  setLlm(createOffline(768));
  await migrate();
  return createApp();
}

type App = Awaited<ReturnType<typeof setup>>;

export async function signUp(app: App, name: string) {
  const agent = request.agent(app);
  const res = await agent
    .post('/api/auth/signup')
    .send({ name, email: `${name.toLowerCase()}@example.com`, password: 'correct-horse-battery' });
  if (res.status !== 201) throw new Error(`signup failed: ${JSON.stringify(res.body)}`);
  return { agent, user: res.body.user as { id: string } };
}

export type Agent = Awaited<ReturnType<typeof signUp>>['agent'];

/** Uploads and processes a file; returns the document id. */
export async function upload(agent: Agent, file: Buffer, filename: string, documentId?: string): Promise<string> {
  let req = agent.post('/api/documents');
  if (documentId) req = req.field('documentId', documentId);
  const res = await req.attach('file', file, filename);
  if (res.status !== 202) throw new Error(`upload failed: ${res.status} ${JSON.stringify(res.body)}`);
  await drainQueue();
  return res.body.document.id;
}

/** Asks a question in a new conversation and returns the parsed SSE events and final message. */
export async function ask(agent: Agent, question: string, conversationId?: string, documentIds?: string[]) {
  const id = conversationId ?? (await agent.post('/api/conversations')).body.conversation.id;
  const res = await agent
    .post(`/api/conversations/${id}/messages`)
    .send({ question, documentIds })
    .buffer(true)
    .parse((r, cb) => {
      let data = '';
      r.on('data', (chunk: Buffer) => (data += chunk.toString()));
      r.on('end', () => cb(null, data));
    });
  const events = String(res.body)
    .split('\n\n')
    .filter(Boolean)
    .map((block) => JSON.parse(block.slice(block.indexOf('data: ') + 6)) as ChatEvent);
  const done = events.find((e): e is Extract<ChatEvent, { type: 'done' }> => e.type === 'done');
  const streamed = events.flatMap((e) => (e.type === 'token' ? [e.text] : [])).join('');
  return { conversationId: id, events, streamed, message: done?.message as Message, status: res.status };
}
