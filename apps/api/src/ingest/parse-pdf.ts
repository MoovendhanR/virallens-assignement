/**
 * PDF text extraction that keeps layout.
 *
 * A plain text dump of a PDF turns tables into word soup ("Plan Basic Premium
 * 100 200"), which wrecks retrieval and lets the model mix up rows. Instead we
 * use the x/y position of every text run to rebuild lines, then:
 *  - split lines into cells where there is a wide horizontal gap,
 *  - treat runs of multi-cell lines as tables and align their cells into
 *    columns, emitted as Markdown table rows,
 *  - detect headings by font size,
 *  - drop running headers/footers (page numbers, titles) repeated on most pages.
 * Pages with no text at all are reported (scanned images need OCR, which we
 * do not do).
 */
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { Block, ParsedDocument, ParsedPage } from './types.js';
import { UnreadableDocumentError } from './types.js';

const require = createRequire(import.meta.url);
GlobalWorkerOptions.workerSrc = pathToFileURL(require.resolve('pdfjs-dist/legacy/build/pdf.worker.mjs')).href;

interface Run {
  text: string;
  x: number;
  y: number;
  width: number;
  size: number;
}

interface Cell {
  x: number;
  text: string;
}

interface Line {
  y: number;
  size: number;
  cells: Cell[];
}

const median = (xs: number[]) => {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
};

/** Groups text runs into lines (same baseline) and lines into cells (wide gaps). */
function toLines(runs: Run[]): Line[] {
  runs.sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: { y: number; size: number; runs: Run[] }[] = [];
  for (const run of runs) {
    const line = lines.find((l) => Math.abs(l.y - run.y) <= Math.max(2, run.size * 0.45));
    if (line) line.runs.push(run);
    else lines.push({ y: run.y, size: run.size, runs: [run] });
  }
  lines.sort((a, b) => b.y - a.y);

  return lines.map((line) => {
    line.runs.sort((a, b) => a.x - b.x);
    const size = median(line.runs.map((r) => r.size));
    const cells: Cell[] = [];
    let prev: Run | null = null;
    for (const run of line.runs) {
      const gap: number = prev ? run.x - (prev.x + prev.width) : Infinity;
      const current = cells[cells.length - 1];
      if (current && gap < size * 1.2) {
        // same cell: add a space unless the runs touch
        current.text += (gap > size * 0.12 ? ' ' : '') + run.text;
      } else {
        cells.push({ x: run.x, text: run.text });
      }
      prev = run;
    }
    for (const c of cells) c.text = c.text.replace(/\s+/g, ' ').trim();
    return { y: line.y, size, cells: cells.filter((c) => c.text) };
  }).filter((l) => l.cells.length > 0);
}

/** Aligns the cells of consecutive multi-cell lines into shared columns. */
function toTable(lines: Line[]): string[][] {
  const tolerance = median(lines.map((l) => l.size)) * 1.5;
  const columns: number[] = [];
  for (const x of lines.flatMap((l) => l.cells.map((c) => c.x)).sort((a, b) => a - b)) {
    if (columns.length === 0 || x - columns[columns.length - 1]! > tolerance) columns.push(x);
  }
  return lines.map((line) => {
    const row = new Array<string>(columns.length).fill('');
    for (const cell of line.cells) {
      // the right-most column starting at or before this cell
      let col = 0;
      for (let i = 0; i < columns.length; i++) if (columns[i]! <= cell.x + tolerance / 2) col = i;
      row[col] = row[col] ? `${row[col]} ${cell.text}` : cell.text;
    }
    return row;
  });
}

function toBlocks(lines: Line[], bodySize: number): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let lastY: number | null = null;
  const flush = () => {
    if (paragraph.length) blocks.push({ kind: 'paragraph', text: paragraph.join(' ') });
    paragraph = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    // A table is two or more consecutive lines that each have 2+ cells.
    if (line.cells.length >= 2) {
      let j = i;
      while (j + 1 < lines.length && lines[j + 1]!.cells.length >= 2) j++;
      if (j > i) {
        flush();
        blocks.push({ kind: 'table', rows: toTable(lines.slice(i, j + 1)) });
        i = j;
        lastY = lines[j]!.y;
        continue;
      }
    }

    const text = line.cells.map((c) => c.text).join(' ');
    const isHeading = line.size >= bodySize * 1.15 && text.length <= 120 && !/[.:;,]$/.test(text);
    if (isHeading) {
      flush();
      blocks.push({ kind: 'heading', text });
    } else {
      const bigGap = lastY !== null && lastY - line.y > line.size * 1.8;
      if (bigGap) flush();
      // join hyphenated line breaks: "regu-" + "lation"
      if (paragraph.length && paragraph[paragraph.length - 1]!.endsWith('-')) {
        paragraph[paragraph.length - 1] = paragraph[paragraph.length - 1]!.slice(0, -1) + text;
      } else {
        paragraph.push(text);
      }
    }
    lastY = line.y;
  }
  flush();
  return blocks;
}

/** Text that repeats at the top/bottom of most pages, with digits normalised (page numbers). */
function findRepeatedMargins(pages: { lines: Line[]; height: number }[]): Set<string> {
  if (pages.length < 3) return new Set();
  const counts = new Map<string, number>();
  for (const { lines, height } of pages) {
    const seen = new Set<string>();
    for (const line of lines) {
      const inMargin = line.y > height * 0.92 || line.y < height * 0.08;
      if (!inMargin) continue;
      const key = line.cells.map((c) => c.text).join(' ').replace(/\d+/g, '#').toLowerCase();
      if (!seen.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1);
      seen.add(key);
    }
  }
  return new Set([...counts].filter(([, n]) => n >= pages.length * 0.5).map(([k]) => k));
}

export async function parsePdf(data: Uint8Array): Promise<ParsedDocument> {
  // pdf.js takes ownership of the buffer it is given, so pass a copy.
  const task = getDocument({ data: data.slice(), useSystemFonts: true, isEvalSupported: false });
  let pdf;
  try {
    pdf = await task.promise;
  } catch (err) {
    const message = (err as Error).message ?? '';
    if (/password/i.test(message)) throw new UnreadableDocumentError('This PDF is password-protected. Remove the password and upload it again.');
    throw new UnreadableDocumentError('This file could not be read as a PDF. It may be damaged.');
  }

  const raw: { lines: Line[]; height: number }[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const runs: Run[] = [];
    for (const item of content.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      const [a, b, , , x, y] = item.transform as number[];
      runs.push({
        text: item.str,
        x: x!,
        y: y!,
        width: item.width,
        size: Math.hypot(a!, b!) || item.height || 10,
      });
    }
    raw.push({ lines: toLines(runs), height: viewport.height });
    page.cleanup();
  }
  await task.destroy();

  const repeated = findRepeatedMargins(raw);
  const bodySize = median(raw.flatMap((p) => p.lines.map((l) => l.size)));
  const pagesWithoutText: number[] = [];
  const pages: ParsedPage[] = raw.map(({ lines }, i) => {
    const kept = lines.filter(
      (l) => !repeated.has(l.cells.map((c) => c.text).join(' ').replace(/\d+/g, '#').toLowerCase()),
    );
    if (kept.length === 0) pagesWithoutText.push(i + 1);
    return { page: i + 1, blocks: toBlocks(kept, bodySize) };
  });

  if (pagesWithoutText.length === pages.length) {
    throw new UnreadableDocumentError(
      'This PDF has no selectable text. It looks like scanned images, and scanned documents are not supported yet.',
    );
  }
  return { pages, pageCount: pages.length, pagesWithoutText };
}
