/**
 * Google Gemini over its REST API (no SDK, so the request shape is visible).
 * Embeddings: gemini-embedding-001 truncated to 768 dims with task types for
 * documents vs queries. Chat: gemini-3.5-flash-lite with SSE streaming.
 */
import type { ChatRequest, EmbedKind, LlmProvider } from './types.js';

const BASE = 'https://generativelanguage.googleapis.com/v1beta';
/** batchEmbedContents accepts at most 100 requests per call */
const EMBED_BATCH = 100;

interface GeminiOptions {
  apiKey: string;
  chatModel: string;
  embedModel: string;
  dimensions: number;
}

class GeminiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Retries rate limits and transient server errors with exponential backoff. */
async function withRetry<T>(fn: () => Promise<T>, attempts = 5): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (err) {
      const retryable = err instanceof GeminiError && (err.status === 429 || err.status >= 500);
      if (!retryable || i >= attempts - 1) throw err;
      await sleep(Math.min(30_000, 1000 * 2 ** i) + Math.random() * 300);
    }
  }
}

function normalize(v: number[]): number[] {
  // Truncated gemini-embedding-001 vectors are not unit length; cosine distance
  // does not need it, but normalising keeps scores comparable across dims.
  const norm = Math.hypot(...v) || 1;
  return v.map((x) => x / norm);
}

export function createGemini(opts: GeminiOptions): LlmProvider {
  async function post(path: string, body: unknown, signal?: AbortSignal): Promise<Response> {
    const res = await fetch(`${BASE}/${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': opts.apiKey },
      body: JSON.stringify(body),
      signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new GeminiError(`Gemini ${res.status}: ${text.slice(0, 300)}`, res.status);
    }
    return res;
  }

  function chatBody(req: ChatRequest) {
    return {
      systemInstruction: { parts: [{ text: req.system }] },
      contents: [{ role: 'user', parts: [{ text: req.prompt }] }],
      generationConfig: {
        temperature: req.temperature ?? 0.1,
        // Thinking adds latency; grounded answering over given sources does not need it.
        // (Gemini 3 models take thinkingLevel; the older thinkingBudget: 0 is rejected.)
        thinkingConfig: { thinkingLevel: 'minimal' },
        ...(req.json ? { responseMimeType: 'application/json' } : {}),
      },
    };
  }

  return {
    name: 'gemini',
    embedModel: `gemini/${opts.embedModel}@${opts.dimensions}`,

    async embed(texts: string[], kind: EmbedKind) {
      const out: number[][] = [];
      for (let i = 0; i < texts.length; i += EMBED_BATCH) {
        const batch = texts.slice(i, i + EMBED_BATCH);
        const res = await withRetry(() =>
          post(`models/${opts.embedModel}:batchEmbedContents`, {
            requests: batch.map((text) => ({
              model: `models/${opts.embedModel}`,
              content: { parts: [{ text }] },
              taskType: kind === 'query' ? 'RETRIEVAL_QUERY' : 'RETRIEVAL_DOCUMENT',
              outputDimensionality: opts.dimensions,
            })),
          }),
        );
        const json = (await res.json()) as { embeddings: { values: number[] }[] };
        out.push(...json.embeddings.map((e) => normalize(e.values)));
      }
      return out;
    },

    async stream(req, onToken) {
      const res = await withRetry(() =>
        post(`models/${opts.chatModel}:streamGenerateContent?alt=sse`, chatBody(req), req.signal),
      );
      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let full = '';
      let finishReason: string | undefined;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let newline: number;
        while ((newline = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, newline).trim();
          buffer = buffer.slice(newline + 1);
          if (!line.startsWith('data:')) continue;
          const payload = JSON.parse(line.slice(5)) as {
            candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
          };
          finishReason = payload.candidates?.[0]?.finishReason ?? finishReason;
          const text = payload.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
          if (text) {
            full += text;
            onToken(text);
          }
        }
      }
      // A cut-off answer can read as complete and confident ("The limit is"), so
      // anything but a normal finish is an error the user can retry, never an answer.
      if (finishReason !== 'STOP') {
        throw new GeminiError(`Answer stream ended early (finishReason: ${finishReason ?? 'none'})`, 502);
      }
      return full;
    },

    async complete(req) {
      const res = await withRetry(() =>
        post(`models/${opts.chatModel}:generateContent`, chatBody(req), req.signal),
      );
      const json = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      return json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
    },
  };
}
