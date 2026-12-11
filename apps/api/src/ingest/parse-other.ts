/** DOCX, Markdown and plain-text parsing into the same blocks as PDFs. */
import mammoth from 'mammoth';
import { parse as parseHtml, type HTMLElement } from 'node-html-parser';
import type { Block, ParsedDocument } from './types.js';
import { UnreadableDocumentError } from './types.js';

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

export async function parseDocx(data: Uint8Array): Promise<ParsedDocument> {
  let html: string;
  try {
    ({ value: html } = await mammoth.convertToHtml({ buffer: Buffer.from(data) }));
  } catch {
    throw new UnreadableDocumentError('This file could not be read as a Word document.');
  }
  const blocks: Block[] = [];
  const visit = (el: HTMLElement) => {
    for (const child of el.childNodes) {
      if (!('tagName' in child) || !child.tagName) continue;
      const node = child as HTMLElement;
      const tag = node.tagName.toLowerCase();
      if (/^h[1-6]$/.test(tag)) {
        const text = clean(node.text);
        if (text) blocks.push({ kind: 'heading', text });
      } else if (tag === 'table') {
        const rows = node
          .querySelectorAll('tr')
          .map((tr) => tr.querySelectorAll('th,td').map((td) => clean(td.text)))
          .filter((r) => r.some(Boolean));
        if (rows.length) blocks.push({ kind: 'table', rows });
      } else if (tag === 'ul' || tag === 'ol') {
        for (const li of node.querySelectorAll('li')) {
          const text = clean(li.text);
          if (text) blocks.push({ kind: 'paragraph', text: `- ${text}` });
        }
      } else if (tag === 'p') {
        const text = clean(node.text);
        if (text) blocks.push({ kind: 'paragraph', text });
      } else {
        visit(node);
      }
    }
  };
  visit(parseHtml(html));
  return { pages: [{ page: null, blocks }], pageCount: null, pagesWithoutText: [] };
}

/** Markdown and plain text. Markdown pipe tables become table blocks. */
export function parseText(text: string, markdown: boolean): ParsedDocument {
  const blocks: Block[] = [];
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length) blocks.push({ kind: 'paragraph', text: clean(paragraph.join(' ')) });
    paragraph = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const heading = markdown ? /^#{1,6}\s+(.*)$/.exec(line) : null;
    if (heading) {
      flush();
      blocks.push({ kind: 'heading', text: clean(heading[1]!) });
    } else if (markdown && /^\s*\|.*\|\s*$/.test(line)) {
      flush();
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i]!)) {
        const cells = lines[i]!.trim().slice(1, -1).split('|').map(clean);
        if (!cells.every((c) => /^:?-{2,}:?$/.test(c))) rows.push(cells); // skip |---| rows
        i++;
      }
      i--;
      blocks.push({ kind: 'table', rows });
    } else if (!line.trim()) {
      flush();
    } else {
      paragraph.push(markdown ? line.replace(/^\s*[-*+]\s+/, '- ').replace(/[*_`]/g, '') : line);
    }
  }
  flush();
  if (blocks.length === 0) throw new UnreadableDocumentError('This file is empty.');
  return { pages: [{ page: null, blocks }], pageCount: null, pagesWithoutText: [] };
}
