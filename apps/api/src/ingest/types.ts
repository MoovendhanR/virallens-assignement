/** A unit of document structure, kept so tables and headings survive into chunks. */
export type Block =
  | { kind: 'heading'; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'table'; rows: string[][] };

export interface ParsedPage {
  /** 1-based page number, or null for formats without pages (DOCX, Markdown, text) */
  page: number | null;
  blocks: Block[];
}

export interface ParsedDocument {
  pages: ParsedPage[];
  pageCount: number | null;
  /** Pages with no extractable text, usually scanned images */
  pagesWithoutText: number[];
}

export class UnreadableDocumentError extends Error {}
