# DocChat: chat with your documents

Sign up, upload your own documents (PDF, Word, Markdown, text) and ask questions. Answers come
**only** from your documents, cite the exact page and section they came from, and say
"I couldn't find this" instead of guessing.

TypeScript throughout: Next.js + Tailwind (web), Express (API), Postgres + pgvector, Google Gemini.
RAG is built from scratch: no LangChain, LlamaIndex or hosted "chat with docs" service.

---

## Run it

**One command** (Node 20.19+; nothing else to install, Postgres is embedded):

```bash
npm install
npm start
```

Open http://localhost:3000. Sample documents to try are in [`samples/`](samples/): two versions of a
fictional insurance handbook with tables, so you can watch answers change when you upload version 2.

**With a real model:** copy `.env.example` to `.env` and set `GEMINI_API_KEY` (free key from
https://aistudio.google.com/apikey). Without a key the app runs in **offline demo mode**: same
pipeline, but embeddings are hashed word vectors and answers are the best-matching source sentences.
A banner in the app says so.

| Command | What it does |
| --- | --- |
| `npm run dev` | API on :4000 and web on :3000 with hot reload |
| `npm test` | 31 API tests on an in-memory Postgres (no key, no network) |
| `npm run typecheck` | Type-checks all three packages |

Set `DATABASE_URL` to use an external Postgres with the `vector` extension (e.g. Neon) instead of the
embedded one.

---

## How it works

```
upload ─► detect type by content ─► store original (Postgres bytea) ─► 202 queued
                                                                         │
            background worker (FOR UPDATE SKIP LOCKED) ◄─────────────────┘
            parse (layout-aware PDF / DOCX / MD / TXT)
            ─► chunk (~1,400 chars, headings + page ranges, table headers repeated)
            ─► embed (gemini-embedding-001, 768 dims) ─► overview (summary, topics, questions)
            ─► one transaction: insert chunks, make this version current,
               delete the previous version's chunks + file

question ─► (follow-up? rewrite into a standalone query)
         ─► hybrid search over *current versions only*, under row-level security
               vector top 24  +  Postgres full-text top 24  ─► Reciprocal Rank Fusion ─► top 8
         ─► gemini-3.5-flash-lite with numbered sources, streamed over SSE
         ─► server checks citations: invalid [n] stripped, none valid = "unverified",
            NOT_FOUND = clear refusal
```

### How each thing users told you is handled

| What users said | What the app does | Where |
| --- | --- | --- |
| *"A wrong answer is worse than no answer. I need to see where it came from."* | The model may only use numbered sources and must cite each claim. The server verifies citations after generation, removes invalid ones and labels uncited answers **unverified**. If the sources don't answer, the model replies `NOT_FOUND`, which is held back from the stream and shown as a clear refusal. Every citation opens the exact excerpt, page and section, with a link to the original file at that page. | `chat/answer.ts`, `chat/routes.ts` |
| *"My documents are private."* | Postgres **row-level security**: every request runs as a restricted role with the user id set for the transaction, so even a query missing `WHERE user_id = …` returns nothing of anyone else's. httpOnly, SameSite session cookie; bcrypt; rate limits; helmet. Tests prove isolation at both the HTTP and database level. | `db/schema.sql`, `db/index.ts`, `test/privacy.test.ts` |
| *"When I upload a new version, answers must use the new one."* | Same-name uploads ask "new version or separate document?" instead of guessing. The new version is processed while the old one keeps answering, then swapped in **atomically**; the old version's text, embeddings and file are deleted in the same transaction. Retrieval only joins current versions. Old answers that cited the previous version are marked **outdated**. | `ingest/worker.ts`, `documents/routes.ts` |
| *"My PDFs are long and full of tables."* | The PDF parser rebuilds lines and columns from text positions, so tables become real rows (`Basic \| Rs. 8,400 \| …`) instead of word soup. Long tables are split by rows with the **header row repeated** in every chunk. Headings travel with chunks; running headers and page numbers are removed; scanned pages are reported. Keyword search catches exact figures and names that embeddings blur. | `ingest/parse-pdf.ts`, `ingest/chunk.ts` |
| *"Some documents were written by other people and I don't know what's in them."* | Each document gets an overview (summary, key topics, suggested questions). Document text is treated as **untrusted data**: wrapped in escaped `<source>` tags, and the model is told never to follow instructions inside it. | `ingest/worker.ts`, `chat/answer.ts` |
| *"When I delete something, it must be gone."* | One transaction deletes the document, all versions, original files, chunks and embeddings. Past answers built from it are replaced with a removal notice, because an answer is derived content too. Deleting the account cascades to everything. Tests check that no rows remain. | `documents/routes.ts`, `test/versions-and-deletion.test.ts` |

---

## Decisions and trade-offs

- **Postgres for everything (vectors, full-text, files, jobs).** One system to secure, back up and
  delete from. Delete really is one transaction; row-level security covers embeddings too. A separate
  vector DB or object store would scale further but would split "delete" across systems.
- **Embedded Postgres (PGlite) by default.** `npm start` needs no Docker or database install, and it
  is real Postgres 17 with pgvector, so the same SQL and RLS run against Neon in production.
  Trade-off: PGlite has one connection, so requests are serialised. Fine for a demo, not for load.
- **Hybrid retrieval with RRF** rather than vectors alone: insurance-style documents are full of exact
  terms and numbers that embeddings treat as near-synonyms. RRF needs no score calibration.
- **Refuse rather than guess.** Costs some answers that a looser prompt would get right; matches the
  user's own words. Uncited answers are shown, but clearly flagged, rather than silently dropped.
- **Layout-aware PDF parsing in-house** instead of an OCR/layout service: no extra service or cost
  and no document leaves the system for parsing. Trade-off: no OCR, and complex layouts
  (multi-column, merged cells) can still misalign.
- **Gemini over REST, no SDK.** The request shape is visible in one file; swapping providers means
  implementing `embed` and `stream` (`llm/types.ts`). The offline provider lets tests and reviewers run
  everything without a key.
- **Files stored in Postgres** (bytea) so the app is stateless and delete is transactional. Would move
  to object storage past a few GB.

## What I did not build, and why

- **OCR for scanned PDFs.** Detected and reported per page ("page 4 has no text"), and fully scanned
  files are rejected with a clear message. OCR quality on tables is the hard part and it needed more
  than 48 hours to do well.
- **Answer evaluation suite** (a labelled question set scored for faithfulness). The tests prove the
  guarantees (refusal, citation validity, isolation, versioning), not answer quality. Next step.
- **Reranking with a cross-encoder.** RRF over hybrid search was good enough on the samples; a reranker
  is the next lever for long documents.
- **Sharing documents between users, teams, SSO, email verification, password reset.** Out of scope
  for "anyone can sign up and use their own documents"; RLS policies are the place to add sharing.
- **Highlighting the cited passage inside the PDF.** Citations show the excerpt (with the most relevant
  sentences highlighted) and open the original PDF at the cited page; highlighting inside an embedded
  PDF viewer is a UI addition.

## Biggest risks

1. **Faithfulness is enforced, not guaranteed.** Citations are verified to exist, not that the cited
   text supports the sentence. A model can still cite the right page and misstate a number. Mitigation
   today: low temperature, exact-quote instruction, excerpts one click away. Next: an entailment check
   or a second-pass verifier on numbers.
2. **Table extraction on unusual layouts.** Merged cells, rotated text and multi-column pages can put
   values in the wrong column, and a misread table produces a confident wrong answer with a valid
   citation. Showing the excerpt next to the answer is the safety net.
3. **Single-instance worker and PGlite.** Uploads are processed in-process. The queue uses
   `SKIP LOCKED` so several instances would be safe on real Postgres, but restart recovery assumes one
   instance. Fine for the demo; the worker would become its own service at scale.
4. **Prompt injection.** Mitigated (data framing, escaping, no tools for the model to misuse), not
   eliminated. The model has no actions, so the worst case is a misleading answer, still shown with
   its sources.
5. **Sending document text to a third-party model.** Gemini's API terms apply to uploaded content.
   A privacy-sensitive deployment would use a paid tier with no training on data, or a self-hosted model.

## AI setup

Built with Claude Code. [`CLAUDE.md`](CLAUDE.md) holds the rules it worked under (privacy via RLS,
answers only from sources, delete means gone, check installed library versions before using an API).
[`docs/prompts.md`](docs/prompts.md) shows the prompts the app sends and why.

**Where the AI was wrong, and how it was caught.** Logged as it happened in
[`docs/ai-mistakes-log.md`](docs/ai-mistakes-log.md). The most instructive one: the demo-mode answerer
passed every test, but when I asked the sample handbook *"How much is the annual premium for the Basic
plan?"* it answered with the table's **header row**, because the header contains the words "annual
premium". Tests checked the pipeline, not whether the answer was right. It was caught by reading real
answers to real questions, and fixed by turning each table row into "Column: value" text. The others:
outdated library APIs (PGlite, pdf.js) and a Gemini model no longer open to new accounts, all caught
by running real code; and a streamed answer cut off mid-sentence that would have been saved as complete,
now treated as an error unless the model reports a normal finish.

## Project layout

```
packages/shared   API contract: Zod schemas and types shared by web and API
apps/api          Express API
  src/auth.ts            sign-up, login, sessions, account deletion
  src/db/                schema (pgvector, full-text, RLS), Postgres/PGlite access
  src/ingest/            parsing, chunking, background worker
  src/chat/              retrieval, answer prompt and citation checks, SSE routes
  src/llm/               Gemini (REST) and offline providers
  test/                  privacy, versioning, deletion, answers, parsing
apps/web          Next.js app (landing, auth, workspace)
samples/          sample PDFs and the script that generates them
docs/             prompts and the AI mistakes log
```
