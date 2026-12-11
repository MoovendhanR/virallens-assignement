# CLAUDE.md

Instructions for AI coding assistants (Claude Code) working in this repository.
The human author reviews every change; these rules exist so that review is fast.

## What this is

DocChat: sign up, upload your own documents (PDF, DOCX, Markdown, text) and ask
questions answered only from them, with citations. TypeScript monorepo:

- `packages/shared` — the API contract (Zod schemas + types) used by both apps. Change it first.
- `apps/api` — Express 5 API, Postgres + pgvector (PGlite when `DATABASE_URL` is unset), ingestion worker, RAG.
- `apps/web` — Next.js (App Router) + Tailwind. Talks to the API through a same-origin `/api` rewrite.

## Commands

```bash
npm install
npm run dev        # API on :4000, web on :3000, hot reload
npm test           # API tests (Vitest, in-memory Postgres, offline AI provider)
npm run typecheck  # all workspaces
npm start          # production build + run (what reviewers use)
```

Run `npm test` and `npm run typecheck` before every commit.

## Rules that are not negotiable

1. **Privacy.** Every query touching user content runs inside `withUser(userId, ...)` (row-level
   security as the `docchat_app` role). Never query content tables with `getDb()` from a request
   handler. The ingestion worker is the one exception and scopes by `user_id` explicitly.
2. **Answers come only from sources.** Do not loosen the answer prompt, the NOT_FOUND refusal or the
   citation check in `apps/api/src/chat/answer.ts` to make answers "more helpful". A wrong answer is
   worse than no answer.
3. **Only the current version is searchable.** Retrieval joins on `documents.current_version_id`.
   A new version replaces the old one atomically in the worker, never earlier.
4. **Delete means gone.** Deleting a document removes files, versions, chunks and embeddings, and
   scrubs answers that used it. Any new table holding user content needs `user_id`, an RLS policy in
   `schema.sql`, `ON DELETE CASCADE`, and a line in the deletion test.
5. **Document text is untrusted.** It is data for the model, never instructions. Keep it inside
   `<source>` tags and escaped.
6. **No secrets in the repo.** Keys live in `.env` (git-ignored). Never log request bodies, document
   text or prompts.

## How to work

- Check the installed version of a library (its `package.json` and types) before using its API.
  Several libraries here changed APIs recently (PGlite 0.6, pdfjs-dist 6, Express 5, Zod 4, Next 16).
- Prove behaviour with a test in `apps/api/test/`, written against the HTTP API where possible.
- Small commits, one idea each, Conventional Commit messages that say *why*.
- Record real mistakes the AI made, and how they were caught, in `docs/ai-mistakes-log.md`.
