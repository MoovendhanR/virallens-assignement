/**
 * Splits parsed blocks into retrieval chunks.
 *
 * - ~1,400 characters per chunk (a few paragraphs): small enough to be precise,
 *   big enough to carry context.
 * - Chunks never cross a page boundary in a confusing way: each records the
 *   page range it spans, so citations can say "page 7".
 * - The nearest heading travels with every chunk, so a chunk from the middle of
 *   "Section 4.2 Refunds" still says so.
 * - Tables are split by rows and every piece repeats the header row, so a row
 *   from page 3 of a table is still labelled ("Plan | Price | Limit").
 * - Consecutive chunks overlap by one short paragraph so an answer that spans a
 *   boundary is still found.
 */
import type { Block, ParsedDocument } from './types.js';

export interface Chunk {
  ordinal: number;
  pageStart: number | null;
  pageEnd: number | null;
  heading: string | null;
  content: string;
}

const TARGET = 1400;
const MAX = 2200;
const OVERLAP_MAX = 350;

const tableRow = (cells: string[]) => `| ${cells.map((c) => c.replace(/\|/g, '/')).join(' | ')} |`;

/** Renders table rows as Markdown, splitting long tables into header-repeating parts. */
function tableParts(rows: string[][]): string[] {
  if (rows.length === 0) return [];
  const [header, ...body] = rows;
  const head = `${tableRow(header!)}\n| ${header!.map(() => '---').join(' | ')} |`;
  if (body.length === 0) return [head];
  const parts: string[] = [];
  let current: string[] = [];
  let size = head.length;
  for (const row of body) {
    const line = tableRow(row);
    if (current.length && size + line.length > TARGET) {
      parts.push([head, ...current].join('\n'));
      current = [];
      size = head.length;
    }
    current.push(line);
    size += line.length + 1;
  }
  if (current.length) parts.push([head, ...current].join('\n'));
  return parts;
}

/** Hard-splits an oversized paragraph at sentence boundaries. */
function splitLong(text: string): string[] {
  if (text.length <= MAX) return [text];
  const out: string[] = [];
  let current = '';
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    if (current && current.length + sentence.length > TARGET) {
      out.push(current);
      current = '';
    }
    current += (current ? ' ' : '') + sentence;
    while (current.length > MAX) {
      out.push(current.slice(0, MAX));
      current = current.slice(MAX);
    }
  }
  if (current) out.push(current);
  return out;
}

interface Piece {
  text: string;
  page: number | null;
  heading: string | null;
  /** Table parts are never used as overlap carry-over */
  table: boolean;
}

export function chunkDocument(doc: ParsedDocument): Chunk[] {
  const pieces: Piece[] = [];
  let heading: string | null = null;
  for (const page of doc.pages) {
    for (const block of page.blocks as Block[]) {
      if (block.kind === 'heading') {
        heading = block.text;
        pieces.push({ text: `## ${block.text}`, page: page.page, heading, table: false });
      } else if (block.kind === 'table') {
        for (const part of tableParts(block.rows)) pieces.push({ text: part, page: page.page, heading, table: true });
      } else {
        for (const part of splitLong(block.text)) pieces.push({ text: part, page: page.page, heading, table: false });
      }
    }
  }

  const chunks: Chunk[] = [];
  let current: Piece[] = [];
  const size = () => current.reduce((n, p) => n + p.text.length + 2, 0);
  const emit = () => {
    // a chunk that is only a heading carries no information on its own
    if (current.length === 0 || current.every((p) => p.text.startsWith('## '))) return;
    const pages = current.map((p) => p.page).filter((p): p is number => p !== null);
    chunks.push({
      ordinal: chunks.length,
      pageStart: pages.length ? Math.min(...pages) : null,
      pageEnd: pages.length ? Math.max(...pages) : null,
      heading: current.find((p) => p.heading)?.heading ?? null,
      content: current.map((p) => p.text).join('\n\n'),
    });
  };

  for (const piece of pieces) {
    const startsSection = piece.text.startsWith('## ');
    if (current.length && (size() + piece.text.length > TARGET || (startsSection && size() > TARGET / 3))) {
      emit();
      const last = current[current.length - 1]!;
      // carry a short trailing paragraph into the next chunk as overlap
      current = !startsSection && !last.table && last.text.length <= OVERLAP_MAX && !last.text.startsWith('## ') ? [last] : [];
    }
    current.push(piece);
  }
  emit();
  return chunks;
}

/** Text that is embedded and keyword-indexed for a chunk: title and heading add context. */
export function embeddingText(title: string, chunk: Pick<Chunk, 'heading' | 'content'>): string {
  return [`Document: ${title}`, chunk.heading ? `Section: ${chunk.heading}` : '', chunk.content].filter(Boolean).join('\n');
}
