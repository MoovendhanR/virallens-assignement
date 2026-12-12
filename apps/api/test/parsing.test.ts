/** "My PDFs are long and full of tables." */
import { describe, expect, it } from 'vitest';
import { chunkDocument } from '../src/ingest/chunk.js';
import { parseText } from '../src/ingest/parse-other.js';
import { detectKind, parseFile } from '../src/ingest/parse.js';
import { parsePdf } from '../src/ingest/parse-pdf.js';
import { sample } from './helpers.js';

describe('PDF parsing', () => {
  it('keeps table rows together with their columns', async () => {
    const doc = await parsePdf(new Uint8Array(sample('v1/northwind-handbook.pdf')));
    const table = doc.pages[0]!.blocks.find((b) => b.kind === 'table');
    expect(table && table.kind === 'table' ? table.rows.slice(0, 2) : null).toEqual([
      ['Plan', 'Annual premium', 'Sum insured', 'Room rent limit'],
      ['Basic', 'Rs. 8,400', 'Rs. 3,00,000', 'Rs. 3,000 per day'],
    ]);
  });

  it('finds headings and drops repeated page headers and footers', async () => {
    const doc = await parsePdf(new Uint8Array(sample('v1/northwind-handbook.pdf')));
    const text = JSON.stringify(doc.pages);
    expect(text).not.toMatch(/Page \d of \d/);
    expect(doc.pages[1]!.blocks[0]).toEqual({ kind: 'heading', text: '3. What is not covered' });
    expect(doc.pagesWithoutText).toEqual([]);
  });

  it('rejects files that are not PDFs with a readable message', async () => {
    await expect(parsePdf(new TextEncoder().encode('%PDF-1.7 broken'))).rejects.toThrow(/could not be read/);
  });
});

describe('chunking', () => {
  it('repeats the header row in every part of a long table', async () => {
    const rows = [['Hospital', 'City', 'Cashless']];
    for (let i = 0; i < 120; i++) rows.push([`Hospital number ${i}`, 'Bengaluru', i % 2 ? 'Yes' : 'No']);
    const chunks = chunkDocument({ pages: [{ page: 4, blocks: [{ kind: 'table', rows }] }], pageCount: 4, pagesWithoutText: [] });
    expect(chunks.length).toBeGreaterThan(2);
    for (const c of chunks) expect(c.content.startsWith('| Hospital | City | Cashless |')).toBe(true);
    expect(chunks.map((c) => c.content).join('\n')).toContain('| Hospital number 119 | Bengaluru | Yes |');
  });

  it('records the page range and section of each chunk', async () => {
    const chunks = chunkDocument(await parsePdf(new Uint8Array(sample('v1/northwind-handbook.pdf'))));
    const claims = chunks.find((c) => c.content.includes('48 hours'))!;
    expect(claims.pageStart).toBe(2);
    expect(claims.heading).toMatch(/Making a claim|What is not covered/);
  });

  it('reads Markdown tables and headings', () => {
    const doc = parseText('# Fees\n\n| Plan | Fee |\n|---|---|\n| Basic | 10 |\n\nPaid yearly.', true);
    expect(doc.pages[0]!.blocks).toEqual([
      { kind: 'heading', text: 'Fees' },
      { kind: 'table', rows: [['Plan', 'Fee'], ['Basic', '10']] },
      { kind: 'paragraph', text: 'Paid yearly.' },
    ]);
  });
});

describe('file type detection', () => {
  it('trusts file content, not the extension', async () => {
    expect(detectKind('notes.pdf', new TextEncoder().encode('hello'))).toBeNull();
    expect(detectKind('report.txt', new Uint8Array([0x25, 0x50, 0x44, 0x46]))?.kind).toBe('pdf');
    expect(detectKind('binary.txt', new Uint8Array([104, 0, 105]))).toBeNull();
    await expect(parseFile('txt', new TextEncoder().encode('   '))).rejects.toThrow(/empty/);
  });
});
