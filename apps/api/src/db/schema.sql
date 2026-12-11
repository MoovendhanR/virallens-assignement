-- Schema for DocChat. Idempotent: safe to run on every start.
--
-- Privacy model: every table holding user content has a user_id column and a
-- row-level security (RLS) policy. Request handlers run their queries as the
-- non-privileged role `docchat_app` with `app.user_id` set for the transaction,
-- so even a query that forgets `WHERE user_id = ...` cannot see another
-- user's rows. See db/index.ts (withUser).

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL UNIQUE,
  name          text NOT NULL,
  password_hash text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS documents (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title              text NOT NULL,
  -- The only version answers may come from. Set when a version finishes processing.
  current_version_id uuid,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS documents_user_idx ON documents (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS document_versions (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id         uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  user_id             uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  version_no          integer NOT NULL,
  filename            text NOT NULL,
  mime_type           text NOT NULL,
  size_bytes          integer NOT NULL,
  sha256              text NOT NULL,
  status              text NOT NULL DEFAULT 'queued'
                        CHECK (status IN ('queued', 'processing', 'ready', 'failed', 'superseded')),
  progress            integer NOT NULL DEFAULT 0,
  error               text,
  page_count          integer,
  chunk_count         integer,
  pages_without_text  integer[] NOT NULL DEFAULT '{}',
  overview            jsonb,
  created_at          timestamptz NOT NULL DEFAULT now(),
  ready_at            timestamptz,
  UNIQUE (document_id, version_no)
);
CREATE INDEX IF NOT EXISTS versions_document_idx ON document_versions (document_id);

-- Original uploads live in the database, not on disk: deleting a document is one
-- transaction, and the app stays stateless for hosting.
CREATE TABLE IF NOT EXISTS files (
  version_id uuid PRIMARY KEY REFERENCES document_versions(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  data       bytea NOT NULL
);

CREATE TABLE IF NOT EXISTS chunks (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  document_id uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  version_id  uuid NOT NULL REFERENCES document_versions(id) ON DELETE CASCADE,
  ordinal     integer NOT NULL,
  page_start  integer,
  page_end    integer,
  heading     text,
  content     text NOT NULL,
  embedding   vector(768) NOT NULL,
  tsv         tsvector GENERATED ALWAYS AS (
                to_tsvector('english', coalesce(heading, '') || ' ' || content)
              ) STORED
);
CREATE INDEX IF NOT EXISTS chunks_version_idx ON chunks (version_id);
CREATE INDEX IF NOT EXISTS chunks_user_idx ON chunks (user_id);
CREATE INDEX IF NOT EXISTS chunks_tsv_idx ON chunks USING gin (tsv);
CREATE INDEX IF NOT EXISTS chunks_embedding_idx ON chunks USING hnsw (embedding vector_cosine_ops);

CREATE TABLE IF NOT EXISTS conversations (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      text NOT NULL DEFAULT 'New chat',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS conversations_user_idx ON conversations (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS messages (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role            text NOT NULL CHECK (role IN ('user', 'assistant')),
  content         text NOT NULL,
  status          text CHECK (status IN ('ok', 'not_found', 'unverified', 'removed')),
  -- Snapshot of the sources this answer cited (see shared Citation type)
  citations       jsonb NOT NULL DEFAULT '[]',
  -- Every document the answer drew on, so deleting one can remove the answer
  document_ids    uuid[] NOT NULL DEFAULT '{}',
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS messages_conversation_idx ON messages (conversation_id, created_at);
CREATE INDEX IF NOT EXISTS messages_documents_idx ON messages USING gin (document_ids);

-- Background ingestion queue (Postgres-backed; no Redis needed).
-- Not user content, so it is not under RLS; only the worker reads it.
CREATE TABLE IF NOT EXISTS jobs (
  id         bigserial PRIMARY KEY,
  version_id uuid NOT NULL REFERENCES document_versions(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status     text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'failed')),
  attempts   integer NOT NULL DEFAULT 0,
  run_after  timestamptz NOT NULL DEFAULT now(),
  locked_at  timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS jobs_pick_idx ON jobs (status, run_after);

-- ---------- row-level security ----------

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'docchat_app') THEN
    CREATE ROLE docchat_app NOLOGIN;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO docchat_app;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON documents, document_versions, files, chunks, conversations, messages
  TO docchat_app;
GRANT SELECT ON users TO docchat_app;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['documents', 'document_versions', 'files', 'chunks', 'conversations', 'messages']
  LOOP
    -- Not FORCEd: the table owner (used only by migrations and the ingestion
    -- worker, which scopes itself explicitly) keeps access.
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS owner_only ON %I', t);
    EXECUTE format(
      'CREATE POLICY owner_only ON %I TO docchat_app
         USING (user_id = nullif(current_setting(''app.user_id'', true), '''')::uuid)
         WITH CHECK (user_id = nullif(current_setting(''app.user_id'', true), '''')::uuid)',
      t);
  END LOOP;
END
$$;

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS self_only ON users;
CREATE POLICY self_only ON users FOR SELECT TO docchat_app
  USING (id = nullif(current_setting('app.user_id', true), '')::uuid);
