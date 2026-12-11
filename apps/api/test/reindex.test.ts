/** Adding an API key after trying demo mode must not leave documents in the old embedding space. */
import { describe, expect, it } from 'vitest';
import { getDb } from '../src/db/index.js';
import { reembedOutdated } from '../src/ingest/worker.js';
import { setLlm } from '../src/llm/index.js';
import { createOffline } from '../src/llm/offline.js';
import { ask, sample, setup, signUp, upload } from './helpers.js';

describe('switching embedding models', () => {
  it('re-embeds current versions indexed by a different model and keeps answering', async () => {
    const app = await setup();
    const { agent } = await signUp(app, 'Alice');
    await upload(agent, sample('northwind-handbook-v1.pdf'), 'northwind-handbook.pdf');
    const before = await getDb().query<{ embed_model: string }>(`SELECT embed_model FROM document_versions`);
    expect(before[0]!.embed_model).toBe('offline-hash@768');

    // A different embedding space: same dimensions, different vectors.
    const offline = createOffline(768);
    setLlm({
      ...offline,
      embedModel: 'other-model@768',
      embed: async (texts, kind) => (await offline.embed(texts, kind)).map((v) => [...v.slice(1), v[0]!]),
    });
    const embedding = async () =>
      (await getDb().query<{ e: string }>(`SELECT embedding::text AS e FROM chunks ORDER BY ordinal LIMIT 1`))[0]!.e;
    const oldVector = await embedding();

    expect(await reembedOutdated()).toBe(1);
    expect(await embedding()).not.toBe(oldVector);
    expect((await getDb().query<{ embed_model: string }>(`SELECT embed_model FROM document_versions`))[0]!.embed_model).toBe(
      'other-model@768',
    );
    expect(await reembedOutdated()).toBe(0); // nothing left to do

    const res = await ask(agent, 'What is the waiting period for illnesses?');
    expect(res.message.content).toMatch(/30 days/);
  });
});
