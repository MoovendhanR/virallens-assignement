/**
 * "When I upload a new version, answers must use the new one."
 * "When I delete something, it must be gone."
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/db/index.js';
import { REMOVED_ANSWER } from '../src/documents/routes.js';
import { ask, sample, setup, signUp, upload, type Agent } from './helpers.js';

const count = async (table: string) =>
  (await getDb().query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`))[0]!.n;

describe('new versions replace old ones', () => {
  let alice: Agent;
  let docId: string;
  let firstAnswerConversation: string;

  beforeAll(async () => {
    const app = await setup();
    ({ agent: alice } = await signUp(app, 'Alice'));
    docId = await upload(alice, sample('northwind-handbook-v1.pdf'), 'northwind-handbook.pdf');
    const first = await ask(alice, 'What is the waiting period for illnesses?');
    expect(first.message.content).toMatch(/30 days/);
    firstAnswerConversation = first.conversationId;
    await upload(alice, sample('northwind-handbook-v2.pdf'), 'northwind-handbook.pdf', docId);
  });

  it('answers from the new version only', async () => {
    const res = await ask(alice, 'What is the waiting period for illnesses?');
    expect(res.message.status).toBe('ok');
    expect(res.message.content).toMatch(/15 days/);
    expect(res.message.content).not.toMatch(/30 days/);
    expect(res.message.citations.every((c) => c.versionNo === 2)).toBe(true);
  });

  it("deletes the old version's text, embeddings and file, keeping only its history entry", async () => {
    const detail = (await alice.get(`/api/documents/${docId}`)).body.document;
    expect(detail.versions.map((v: { versionNo: number; status: string }) => [v.versionNo, v.status])).toEqual([
      [2, 'ready'],
      [1, 'superseded'],
    ]);
    const old = detail.versions[1].id;
    expect((await getDb().query(`SELECT 1 FROM chunks WHERE version_id = $1`, [old])).length).toBe(0);
    expect((await alice.get(`/api/documents/${docId}/versions/${old}/file`)).status).toBe(404);
  });

  it('flags citations in earlier answers as coming from an outdated version', async () => {
    const conv = (await alice.get(`/api/conversations/${firstAnswerConversation}`)).body.conversation;
    const answer = conv.messages.find((m: { role: string }) => m.role === 'assistant');
    expect(answer.citations.length).toBeGreaterThan(0);
    expect(answer.citations.every((c: { stale: boolean }) => c.stale)).toBe(true);
  });

  it('rejects re-uploading an identical file and asks before treating a same-name file as new', async () => {
    const same = await alice.post('/api/documents').field('documentId', docId).attach('file', sample('northwind-handbook-v2.pdf'), 'x.pdf');
    expect(same.status).toBe(409);
    expect(same.body.code).toBe('UNCHANGED');
    const clash = await alice.post('/api/documents').attach('file', sample('northwind-handbook-v1.pdf'), 'northwind-handbook.pdf');
    expect(clash.status).toBe(409);
    expect(clash.body).toMatchObject({ code: 'SAME_NAME', documentId: docId });
    const both = await alice
      .post('/api/documents')
      .field('keepBoth', 'true')
      .attach('file', sample('northwind-handbook-v1.pdf'), 'northwind-handbook.pdf');
    expect(both.status).toBe(202);
  });
});

describe('deleting', () => {
  let alice: Agent;
  let docId: string;
  let conversationId: string;

  beforeAll(async () => {
    const app = await setup();
    ({ agent: alice } = await signUp(app, 'Alice'));
    docId = await upload(alice, sample('northwind-handbook-v1.pdf'), 'northwind-handbook.pdf');
    ({ conversationId } = await ask(alice, 'What is the waiting period for illnesses?'));
  });

  it('removes the document, every version, file, chunk and embedding', async () => {
    expect(await count('chunks')).toBeGreaterThan(0);
    expect((await alice.delete(`/api/documents/${docId}`)).status).toBe(204);
    for (const table of ['documents', 'document_versions', 'files', 'chunks']) {
      expect(await count(table)).toBe(0);
    }
  });

  it('removes past answers that were built from it', async () => {
    const conv = (await alice.get(`/api/conversations/${conversationId}`)).body.conversation;
    const answer = conv.messages.find((m: { role: string }) => m.role === 'assistant');
    expect(answer).toMatchObject({ status: 'removed', content: REMOVED_ANSWER, citations: [] });
    const raw = await getDb().query<{ content: string }>(`SELECT content FROM messages`);
    expect(raw.some((m) => m.content.includes('30 days'))).toBe(false);
  });

  it('stops answering from it', async () => {
    const res = await ask(alice, 'What is the waiting period for illnesses?');
    expect(res.message.status).toBe('not_found');
  });

  it('deleting the account removes everything the user had', async () => {
    await upload(alice, sample('northwind-handbook-v2.pdf'), 'handbook.pdf');
    const wrong = await alice.delete('/api/auth/me').send({ password: 'not-my-password' });
    expect(wrong.status).toBe(401);
    expect((await alice.delete('/api/auth/me').send({ password: 'correct-horse-battery' })).status).toBe(204);
    for (const table of ['users', 'documents', 'document_versions', 'files', 'chunks', 'conversations', 'messages']) {
      expect(await count(table)).toBe(0);
    }
  });
});
