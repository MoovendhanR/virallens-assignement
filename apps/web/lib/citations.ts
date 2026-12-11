/**
 * Citation helpers for rendered answers.
 *
 * Answers cite sources as [1], [2], [1, 3], [1][2] or [2-4]. A small remark plugin
 * turns those markers into `<cite data-nums="1,3">` elements (so they are never
 * touched inside code or links), which the answer renderer swaps for buttons.
 *
 * A second plugin lightly highlights the sentences of a source excerpt that share
 * the most words with the part of the answer that cited it.
 */

/** Minimal mdast shape; enough for walking text nodes without extra dependencies. */
interface MdNode {
  type: string;
  value?: string;
  children?: MdNode[];
  data?: {
    hName?: string;
    hProperties?: Record<string, string>;
  };
}

/** Matches [1], [1, 3], [1,2,3], [2-4], [2–4]. Not [^1] footnotes, not [text]. */
const CITATION_PATTERN = /\[(\d{1,3}(?:\s*(?:,|-|–)\s*\d{1,3})*)\]/g;

/** "1, 3-5" -> [1, 3, 4, 5] */
export function parseCitationNumbers(inner: string): number[] {
  const numbers = new Set<number>();
  for (const part of inner.split(',')) {
    const range = part.split(/-|–/).map((piece) => Number.parseInt(piece.trim(), 10));
    const [start, end] = range;
    if (start === undefined || Number.isNaN(start)) continue;
    if (end !== undefined && !Number.isNaN(end) && end >= start && end - start < 50) {
      for (let n = start; n <= end; n += 1) numbers.add(n);
    } else {
      numbers.add(start);
    }
  }
  return [...numbers];
}

const SKIP_TYPES = new Set(['code', 'inlineCode', 'link', 'linkReference', 'definition', 'html']);

function mapTextNodes(node: MdNode, transform: (value: string) => MdNode[] | null): void {
  if (!node.children) return;
  let changed = false;
  const next: MdNode[] = [];
  for (const child of node.children) {
    if (child.type === 'text' && typeof child.value === 'string') {
      const replaced = transform(child.value);
      if (replaced) {
        next.push(...replaced);
        changed = true;
        continue;
      }
    } else if (!SKIP_TYPES.has(child.type)) {
      mapTextNodes(child, transform);
    }
    next.push(child);
  }
  if (changed) node.children = next;
}

function splitCitations(value: string): MdNode[] | null {
  CITATION_PATTERN.lastIndex = 0;
  if (!CITATION_PATTERN.test(value)) return null;
  CITATION_PATTERN.lastIndex = 0;

  const out: MdNode[] = [];
  let last = 0;
  for (const match of value.matchAll(CITATION_PATTERN)) {
    const index = match.index ?? 0;
    const numbers = parseCitationNumbers(match[1] ?? '');
    if (numbers.length === 0) continue;
    // Drop the space before a marker ("text [1]") so the button hugs the text.
    const before = value.slice(last, index).replace(/[ \t]+$/, '');
    if (before) out.push({ type: 'text', value: before });
    out.push({
      type: 'citation',
      children: [],
      data: { hName: 'cite', hProperties: { dataNums: numbers.join(',') } },
    });
    last = index + match[0].length;
  }
  const rest = value.slice(last);
  if (rest) out.push({ type: 'text', value: rest });
  return out;
}

/** remark plugin: [n] markers -> <cite data-nums="n">. */
export function remarkCitations() {
  return (tree: MdNode) => {
    mapTextNodes(tree, splitCitations);
  };
}

/** Removes citation markers, e.g. for plain-text previews. */
export function stripCitations(text: string): string {
  return text.replace(CITATION_PATTERN, '').replace(/[ \t]+([.,;:!?])/g, '$1');
}

// ---------- relevance highlighting ----------

const STOP_WORDS = new Set(
  (
    'a an the and or but if then than that this these those there their they them it its is are was were be been being ' +
    'of on in to for from by with as at into over under about after before between through during per via not no nor ' +
    'can could should would will shall may might must do does did done has have had having which who whom whose what ' +
    'when where why how all any both each few more most other some such only own same so too very also just your you ' +
    'our we us he she his her i me my mine yes one two document documents page pages source sources answer based'
  ).split(' '),
);

function terms(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}.%$€£₹-]*/gu) ?? [])
    .map((word) => word.replace(/[.-]+$/, ''))
    .filter((word) => (word.length > 2 || /\d/.test(word)) && !STOP_WORDS.has(word));
}

/** The words of the answer sentences that cite source `n` (whole answer if none do). */
export function citingTerms(answer: string, n: number): Set<string> {
  const pieces = answer.split(/(?<=[.!?])\s+|\n+/);
  const citing = pieces.filter((piece) => {
    for (const match of piece.matchAll(CITATION_PATTERN)) {
      if (parseCitationNumbers(match[1] ?? '').includes(n)) return true;
    }
    return false;
  });
  const text = (citing.length ? citing.join(' ') : answer).replace(CITATION_PATTERN, ' ');
  return new Set(terms(text));
}

function isRelevant(sentence: string, answerTerms: Set<string>): boolean {
  const words = terms(sentence);
  if (words.length === 0) return false;
  let score = 0;
  let strong = 0;
  for (const word of new Set(words)) {
    if (!answerTerms.has(word)) continue;
    const numeric = /\d/.test(word);
    score += numeric ? 2 : 1;
    if (numeric) strong += 1;
  }
  if (words.length <= 4) return strong > 0 || score >= 2;
  return score >= 3 && score / words.length >= 0.25;
}

function highlightText(answerTerms: Set<string>) {
  return (value: string): MdNode[] | null => {
    const sentences = value.split(/(?<=[.!?;])(\s+)/);
    let any = false;
    const out: MdNode[] = [];
    for (const sentence of sentences) {
      if (!sentence) continue;
      if (/^\s+$/.test(sentence)) {
        out.push({ type: 'text', value: sentence });
      } else if (isRelevant(sentence, answerTerms)) {
        any = true;
        out.push({ type: 'highlight', children: [{ type: 'text', value: sentence }], data: { hName: 'mark' } });
      } else {
        out.push({ type: 'text', value: sentence });
      }
    }
    return any ? out : null;
  };
}

/** remark plugin factory: wraps relevant excerpt sentences in <mark>. */
export function remarkHighlight(answerTerms: Set<string>) {
  return () => (tree: MdNode) => {
    if (answerTerms.size === 0) return;
    mapTextNodes(tree, highlightText(answerTerms));
  };
}
