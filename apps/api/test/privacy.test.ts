/** "My documents are private." Users must never see each other's documents, by any route. */
import { beforeAll, describe, expect, it } from 'vitest';
import { getDb, withUser } from '../src/db/index.js';
import { ask, sample, setup, signUp, upload, type Agent } from './helpers.js';

describe('privacy between users', () => {
  let alice: Agent;
  let bob: Agent;
  let bobId: string;
  let docId: string;
  let versionId: string;

  beforeAll(async () => {
    const app = await setup();
    ({ agent: alice } = await signUp(app, 'Alice'));
    ({ agent: bob, user: { id: bobId } } = await signUp(app, 'Bob'));
    docId = await upload(alice, sample('northwind-handbook-v1.pdf'), 'northwind-handbook.pdf');
    versionId = (await alice.get(`/api/documents/${docId}`)).body.document.currentVersion.id;
  });

  it("does not list, open, download, rename or delete another user's document", async () => {
    expect((await bob.get('/api/documents')).body.documents).toEqual([]);
    expect((await bob.get(`/api/documents/${docId}`)).status).toBe(404);
    expect((await bob.get(`/api/documents/${docId}/versions/${versionId}/file`)).status).toBe(404);
    expect((await bob.patch(`/api/documents/${docId}`).send({ title: 'mine now' })).status).toBe(404);
    expect((await bob.delete(`/api/documents/${docId}`)).status).toBe(404);
    expect((await alice.get(`/api/documents/${docId}`)).status).toBe(200);
  });

  it("never retrieves another user's text, even when asked for that document by id", async () => {
    const res = await ask(bob, 'What is the waiting period for illnesses?', undefined, [docId]);
    const sources = res.events.find((e) => e.type === 'sources');
    expect(sources && 'sources' in sources ? sources.sources : null).toEqual([]);
    expect(res.message.status).toBe('not_found');
    expect(res.streamed).not.toMatch(/30 days/);
  });

  it('enforces isolation in the database itself (row-level security), not only in route code', async () => {
    // A query with no WHERE clause, run as Bob, still sees none of Alice's rows.
    const counts = await withUser(bobId, (tx) =>
      tx.query<{ docs: number; chunks: number; files: number }>(
        `SELECT (SELECT count(*)::int FROM documents) AS docs,
                (SELECT count(*)::int FROM chunks) AS chunks,
                (SELECT count(*)::int FROM files) AS files`,
      ),
    );
    expect(counts[0]).toEqual({ docs: 0, chunks: 0, files: 0 });
    // ...and cannot write rows that claim to be someone else's.
    const [owner] = await getDb().query<{ user_id: string }>(`SELECT user_id FROM documents WHERE id = $1`, [docId]);
    await expect(
      withUser(bobId, (tx) => tx.query(`INSERT INTO documents (user_id, title) VALUES ($1, 'x')`, [owner!.user_id])),
    ).rejects.toThrow(/row-level security/);
  });

  it("does not open another user's conversation", async () => {
    const { conversationId } = await ask(alice, 'What is the waiting period for illnesses?');
    expect((await bob.get(`/api/conversations/${conversationId}`)).status).toBe(404);
    const post = await bob.post(`/api/conversations/${conversationId}/messages`).send({ question: 'hi' });
    expect(post.status).toBe(404);
  });

  it('requires a session for every document and chat route', async () => {
    const app = await setup();
    const { default: request } = await import('supertest');
    for (const path of ['/api/documents', '/api/conversations', '/api/auth/me']) {
      expect((await request(app).get(path)).status).toBe(401);
    }
  });
});
