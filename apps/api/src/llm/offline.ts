/**
 * A deterministic, no-network provider for tests and for running the app
 * without an API key. Embeddings are hashed word counts; "answers" are the
 * source sentences that share the most words with the question. It is clearly
 * labelled as demo mode in the UI; it is not meant to be smart.
 */
import { createHash } from 'node:crypto';
import type { ChatRequest, LlmProvider } from './types.js';

const STOP = new Set(
  'a an and are as at be by can do does for from has have how i in is it its me my of on or our that the their this to was we what when where which who why will with you your'.split(
    ' ',
  ),
);

export function tokens(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? [])
    .filter((t) => (t.length > 1 || /\d/.test(t)) && !STOP.has(t))
    .map((t) => (t.length > 4 ? t.replace(/(ing|ed|es|s)$/, '') : t));
}

function hashIndex(token: string, dims: number): number {
  return createHash('md5').update(token).digest().readUInt32BE(0) % dims;
}

function embedOne(text: string, dims: number): number[] {
  const v = new Array<number>(dims).fill(0);
  for (const t of tokens(text)) v[hashIndex(t, dims)]! += 1;
  const norm = Math.hypot(...v) || 1;
  return v.map((x) => x / norm);
}

interface ParsedSource {
  n: number;
  text: string;
}

function parseSources(prompt: string): ParsedSource[] {
  const out: ParsedSource[] = [];
  for (const m of prompt.matchAll(/<source id="(\d+)"[^>]*>([\s\S]*?)<\/source>/g)) {
    out.push({ n: Number(m[1]), text: m[2]!.trim() });
  }
  return out;
}

/**
 * Splits a source into candidate sentences. Headings are dropped and each
 * table row becomes "Column: value, ..." so a row can answer on its own.
 */
function sentences(text: string): string[] {
  const out: string[] = [];
  let header: string[] | null = null;
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim();
    if (line.startsWith('|')) {
      const cells = line.slice(1, -1).split('|').map((c) => c.trim());
      if (cells.every((c) => /^-+$/.test(c))) continue;
      if (lines[i + 1]?.trim().startsWith('| ---')) {
        header = cells;
        continue;
      }
      out.push(cells.map((c, j) => (header?.[j] ? `${header[j]}: ${c}` : c)).join(', '));
      continue;
    }
    header = null;
    if (!line || line.startsWith('## ')) continue;
    // split at sentence ends, but not after abbreviations like "Rs." or "No."
    out.push(...line.split(/(?<=[.!?])(?<!\b(?:Rs|No|Nos|Dr|Mr|Mrs|vs|e\.g|i\.e|etc)\.)\s+(?=[A-Z0-9])/));
  }
  return out;
}

function extractiveAnswer(prompt: string): string {
  const question = /Question:\s*([\s\S]*)$/.exec(prompt)?.[1] ?? '';
  const q = new Set(tokens(question));
  if (q.size === 0) return 'NOT_FOUND';
  const scored: { n: number; sentence: string; score: number }[] = [];
  for (const source of parseSources(prompt)) {
    for (const sentence of sentences(source.text)) {
      const words = tokens(sentence);
      const score = new Set(words.filter((w) => q.has(w))).size / Math.sqrt(words.length + 1);
      if (score > 0) scored.push({ n: source.n, sentence: sentence.trim(), score });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  const seen = new Set<string>();
  const unique = scored.filter((s) => !seen.has(s.sentence) && seen.add(s.sentence));
  const top = unique[0]?.score ?? 0;
  // the best sentence, plus a second one only if it is nearly as relevant
  const best = unique.slice(0, 2).filter((s) => s.score >= 0.4 && s.score >= top * 0.8);
  if (best.length === 0) return 'NOT_FOUND';
  return best.map((s) => `${s.sentence.replace(/[.!?]?$/, '.')} [${s.n}]`).join(' ');
}

function overview(prompt: string): string {
  // prose only: Markdown headings and table rows make poor summary sentences and skew topics
  const text = prompt
    .replace(/^[\s\S]*?<document>/, '')
    .replace(/<\/document>[\s\S]*$/, '')
    .split('\n')
    .filter((line) => !/^\s*(#|\|)/.test(line))
    .join('\n');
  const sentences = text.split(/(?<=[.!?])\s+/).filter((s) => s.split(' ').length > 5);
  const counts = new Map<string, number>();
  for (const t of tokens(text)) if (t.length > 4) counts.set(t, (counts.get(t) ?? 0) + 1);
  const topics = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([t]) => t);
  return JSON.stringify({
    summary: sentences.slice(0, 2).join(' ').slice(0, 400) || 'Summary unavailable in demo mode.',
    keyTopics: topics,
    suggestedQuestions: topics.slice(0, 3).map((t) => `What does the document say about ${t}?`),
  });
}

export function createOffline(dimensions: number): LlmProvider {
  return {
    name: 'offline',
    embedModel: `offline-hash@${dimensions}`,
    async embed(texts) {
      return texts.map((t) => embedOne(t, dimensions));
    },
    async stream(req: ChatRequest, onToken) {
      const answer = extractiveAnswer(req.prompt);
      for (const piece of answer.match(/\S+\s*/g) ?? []) onToken(piece);
      return answer;
    },
    async complete(req: ChatRequest) {
      return req.json ? overview(req.prompt) : extractiveAnswer(req.prompt);
    },
  };
}
