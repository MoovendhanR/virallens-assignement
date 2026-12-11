import { createHash } from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { rateLimit } from 'express-rate-limit';
import { LIMITS, type SameNameConflict } from '@docchat/shared';
import { z } from 'zod';
import { requireAuth } from '../auth.js';
import { withUser } from '../db/index.js';
import { HttpError, parseBody } from '../http.js';
import { detectKind } from '../ingest/parse.js';
import { wakeWorker } from '../ingest/worker.js';
import { getDocument, listDocuments, toSummary } from './store.js';

export const REMOVED_ANSWER = 'This answer was removed because a document it used was deleted.';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: LIMITS.maxFileBytes, files: 1, fields: 5 },
});

const idParam = z.string().uuid();
const titleFromFilename = (name: string) => name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 200) || 'Untitled';

export function documentsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res) => {
    const documents = await withUser(req.userId!, listDocuments);
    res.json({ documents: documents.map(toSummary) });
  });

  router.get('/:id', async (req, res) => {
    const id = parseBody(idParam, req.params.id);
    const document = await withUser(req.userId!, (tx) => getDocument(tx, id));
    if (!document) throw new HttpError(404, 'Document not found.');
    res.json({ document });
  });

  /**
   * Upload a new document, or a new version of one (field `documentId`).
   * Processing happens in the background; the response is 202 with the
   * queued version. If the name matches an existing document we ask first
   * (409 SAME_NAME) instead of guessing whether it is a new version.
   */
  router.post(
    '/',
    rateLimit({ windowMs: 60 * 60 * 1000, limit: 60, message: { error: 'Upload limit reached. Try again in an hour.' } }),
    upload.single('file'),
    async (req, res) => {
      const file = req.file;
      if (!file) throw new HttpError(400, 'Choose a file to upload.');
      const filename = Buffer.from(file.originalname, 'latin1').toString('utf8'); // multer decodes names as latin1
      const data = new Uint8Array(file.buffer);
      const type = detectKind(filename, data);
      if (!type) throw new HttpError(415, 'Unsupported file type. Upload a PDF, Word (.docx), Markdown or text file.', 'UNSUPPORTED');
      if (data.length === 0) throw new HttpError(400, 'This file is empty.');

      const documentId = req.body.documentId ? parseBody(idParam, req.body.documentId) : null;
      const keepBoth = req.body.keepBoth === 'true';
      const sha256 = createHash('sha256').update(data).digest('hex');
      const userId = req.userId!;

      const result = await withUser(userId, async (tx) => {
        let docId = documentId;
        if (docId) {
          const [current] = await tx.query<{ sha256: string | null }>(
            `SELECT v.sha256 FROM documents d LEFT JOIN document_versions v ON v.id = d.current_version_id WHERE d.id = $1`,
            [docId],
          );
          if (!current) throw new HttpError(404, 'Document not found.');
          if (current.sha256 === sha256) {
            throw new HttpError(409, 'This file is identical to the current version.', 'UNCHANGED');
          }
        } else {
          const title = titleFromFilename(filename);
          if (!keepBoth) {
            const [same] = await tx.query<{ id: string; title: string }>(
              `SELECT id, title FROM documents WHERE lower(title) = lower($1) LIMIT 1`,
              [title],
            );
            if (same) {
              const conflict: SameNameConflict = {
                code: 'SAME_NAME',
                message: `You already have a document called "${same.title}". Is this a new version of it?`,
                documentId: same.id,
                documentTitle: same.title,
              };
              return { conflict };
            }
          }
          const [{ count }] = (await tx.query<{ count: number }>(`SELECT count(*)::int AS count FROM documents`)) as [
            { count: number },
          ];
          if (count >= LIMITS.maxDocumentsPerUser) {
            throw new HttpError(400, `You can keep up to ${LIMITS.maxDocumentsPerUser} documents. Delete some to upload more.`);
          }
          const [doc] = await tx.query<{ id: string }>(
            `INSERT INTO documents (user_id, title) VALUES ($1, $2) RETURNING id`,
            [userId, title],
          );
          docId = doc!.id;
        }

        const [version] = await tx.query<{ id: string }>(
          `INSERT INTO document_versions (document_id, user_id, version_no, filename, mime_type, size_bytes, sha256)
           VALUES ($1, $2, (SELECT coalesce(max(version_no), 0) + 1 FROM document_versions WHERE document_id = $1), $3, $4, $5, $6)
           RETURNING id`,
          [docId, userId, filename, type.mime, data.length, sha256],
        );
        await tx.query(`INSERT INTO files (version_id, user_id, data) VALUES ($1, $2, $3)`, [version!.id, userId, data]);
        await tx.query(`UPDATE documents SET updated_at = now() WHERE id = $1`, [docId]);
        return { document: (await getDocument(tx, docId!))! };
      });

      if ('conflict' in result) {
        res.status(409).json(result.conflict);
        return;
      }
      wakeWorker();
      res.status(202).json({ document: toSummary(result.document) });
    },
  );

  router.patch('/:id', async (req, res) => {
    const id = parseBody(idParam, req.params.id);
    const { title } = parseBody(z.object({ title: z.string().trim().min(1).max(200) }), req.body);
    const document = await withUser(req.userId!, async (tx) => {
      const rows = await tx.query(`UPDATE documents SET title = $2, updated_at = now() WHERE id = $1 RETURNING id`, [id, title]);
      return rows.length ? getDocument(tx, id) : null;
    });
    if (!document) throw new HttpError(404, 'Document not found.');
    res.json({ document: toSummary(document) });
  });

  /** The original uploaded file, for "open at page N". Replaced versions no longer have one. */
  router.get('/:id/versions/:versionId/file', async (req, res) => {
    const id = parseBody(idParam, req.params.id);
    const versionId = parseBody(idParam, req.params.versionId);
    const [file] = await withUser(req.userId!, (tx) =>
      tx.query<{ data: Uint8Array; filename: string; mime_type: string }>(
        `SELECT f.data, v.filename, v.mime_type FROM files f
         JOIN document_versions v ON v.id = f.version_id
         WHERE v.id = $1 AND v.document_id = $2`,
        [versionId, id],
      ),
    );
    if (!file) throw new HttpError(404, 'This file is no longer available. It may have been replaced by a newer version or deleted.');
    res.setHeader('Content-Type', file.mime_type);
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(file.filename)}`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    res.end(Buffer.from(file.data));
  });

  /**
   * Deleting is permanent and complete, in one transaction:
   * the original files, every version, every chunk and embedding (cascade),
   * and any past answer that drew on the document is replaced with a notice,
   * because an answer is derived content too.
   */
  router.delete('/:id', async (req, res) => {
    const id = parseBody(idParam, req.params.id);
    const deleted = await withUser(req.userId!, async (tx) => {
      await tx.query(
        `UPDATE messages SET content = $2, citations = '[]', status = 'removed', document_ids = '{}'
         WHERE role = 'assistant' AND $1 = ANY(document_ids)`,
        [id, REMOVED_ANSWER],
      );
      return tx.query(`DELETE FROM documents WHERE id = $1 RETURNING id`, [id]);
    });
    if (deleted.length === 0) throw new HttpError(404, 'Document not found.');
    res.status(204).end();
  });

  return router;
}
