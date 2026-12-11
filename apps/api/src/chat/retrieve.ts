/**
 * Hybrid retrieval: vector similarity + keyword search, fused with
 * Reciprocal Rank Fusion (RRF).
 *
 * Vectors find paraphrases ("how long before I can claim" ~ "waiting period");
 * keywords find exact terms that embeddings blur: plan names, codes, numbers
 * in tables ("Rs. 8,400", "Form 31"). RRF combines the two rankings without
 * having to calibrate their very different score scales.
 *
 * Only chunks of each document's *current* version are searchable (the join on
 * current_version_id), and the query runs under row-level security, so it can
 * only ever see the asking user's chunks.
 */
import type { Source } from '@docchat/shared';
import { config } from '../config.js';
import type { Queryable } from '../db/index.js';

const RRF_K = 60;

interface Row {
  id: string;
  document_id: string;
  title: string;
  version_id: string;
  version_no: number;
  page_start: number | null;
  page_end: number | null;
  heading: string | null;
  content: string;
  score: number;
}

/** "What is the premium for Basic?" -> "premium or basic" (any term may match). */
export function keywordQuery(question: string): string {
  const words = question.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}.,-]*[\p{L}\p{N}]|[\p{L}\p{N}]/gu) ?? [];
  return [...new Set(words)].slice(0, 30).join(' or ');
}

export async function retrieve(
  tx: Queryable,
  queryVector: number[],
  question: string,
  documentIds?: string[],
): Promise<Source[]> {
  const filter = documentIds?.length ? documentIds : null;
  const rows = await tx.query<Row>(
    `WITH searchable AS (
       SELECT c.* FROM chunks c
       JOIN documents d ON d.current_version_id = c.version_id
       WHERE $3::uuid[] IS NULL OR c.document_id = ANY($3::uuid[])
     ),
     by_vector AS (
       SELECT id, row_number() OVER (ORDER BY embedding <=> $1::vector) AS rank
       FROM searchable ORDER BY embedding <=> $1::vector LIMIT $4
     ),
     by_keyword AS (
       SELECT s.id, row_number() OVER (ORDER BY ts_rank_cd(s.tsv, q) DESC) AS rank
       FROM searchable s, websearch_to_tsquery('english', $2) q
       WHERE s.tsv @@ q
       ORDER BY ts_rank_cd(s.tsv, q) DESC LIMIT $4
     ),
     fused AS (
       SELECT id, sum(1.0 / ($5 + rank)) AS score
       FROM (SELECT * FROM by_vector UNION ALL SELECT * FROM by_keyword) ranked
       GROUP BY id
     )
     SELECT c.id, c.document_id, d.title, c.version_id, v.version_no, c.page_start, c.page_end,
            c.heading, c.content, f.score
     FROM fused f
     JOIN chunks c ON c.id = f.id
     JOIN documents d ON d.id = c.document_id
     JOIN document_versions v ON v.id = c.version_id
     ORDER BY f.score DESC, c.ordinal
     LIMIT $6`,
    [
      `[${queryVector.join(',')}]`,
      keywordQuery(question),
      filter,
      config.retrieval.candidates,
      RRF_K,
      config.retrieval.topK,
    ],
  );

  return rows.map((r, i) => ({
    n: i + 1,
    chunkId: r.id,
    documentId: r.document_id,
    documentTitle: r.title,
    versionId: r.version_id,
    versionNo: r.version_no,
    pageStart: r.page_start,
    pageEnd: r.page_end,
    heading: r.heading,
    excerpt: r.content,
  }));
}
