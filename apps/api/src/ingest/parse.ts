import { parseDocx, parseText } from './parse-other.js';
import { parsePdf } from './parse-pdf.js';
import type { ParsedDocument } from './types.js';
import { UnreadableDocumentError } from './types.js';

export type FileKind = 'pdf' | 'docx' | 'md' | 'txt';

const MIME: Record<FileKind, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  md: 'text/markdown',
  txt: 'text/plain',
};

/**
 * Decides the type from the file's content and extension, not the browser's
 * MIME type (which is often wrong or missing). Returns null if unsupported.
 */
export function detectKind(filename: string, data: Uint8Array): { kind: FileKind; mime: string } | null {
  const ext = filename.toLowerCase().split('.').pop();
  const startsWith = (sig: number[]) => sig.every((b, i) => data[i] === b);
  let kind: FileKind | null = null;
  if (startsWith([0x25, 0x50, 0x44, 0x46])) kind = 'pdf'; // %PDF
  else if (ext === 'docx' && startsWith([0x50, 0x4b, 0x03, 0x04])) kind = 'docx'; // zip
  else if (ext === 'md' || ext === 'markdown') kind = 'md';
  else if (ext === 'txt') kind = 'txt';
  if (!kind) return null;
  if ((kind === 'md' || kind === 'txt') && !isProbablyText(data)) return null;
  return { kind, mime: MIME[kind] };
}

function isProbablyText(data: Uint8Array): boolean {
  const sample = data.subarray(0, 4096);
  return !sample.includes(0) && new TextDecoder('utf-8', { fatal: false }).decode(sample).length > 0;
}

export async function parseFile(kind: FileKind, data: Uint8Array): Promise<ParsedDocument> {
  switch (kind) {
    case 'pdf':
      return parsePdf(data);
    case 'docx':
      return parseDocx(data);
    case 'md':
    case 'txt': {
      const text = new TextDecoder('utf-8').decode(data);
      if (!text.trim()) throw new UnreadableDocumentError('This file is empty.');
      return parseText(text, kind === 'md');
    }
  }
}

export { UnreadableDocumentError };
