export type EmbedKind = 'document' | 'query';

export interface ChatRequest {
  system: string;
  prompt: string;
  /** Lower = more literal. Answers use ~0.1. */
  temperature?: number;
  /** Ask the model for a JSON object (used for document overviews). */
  json?: boolean;
  signal?: AbortSignal;
}

/** The two things RAG needs from a model provider. */
export interface LlmProvider {
  name: 'gemini' | 'offline';
  /** Identifies the embedding space. Vectors from different models must never be compared. */
  embedModel: string;
  embed(texts: string[], kind: EmbedKind): Promise<number[][]>;
  /** Streams the answer; calls onToken for each piece and resolves with the full text. */
  stream(req: ChatRequest, onToken: (text: string) => void): Promise<string>;
  complete(req: ChatRequest): Promise<string>;
}
