import { config } from '../config.js';
import { createGemini } from './gemini.js';
import { createOffline } from './offline.js';
import type { LlmProvider } from './types.js';

export type { LlmProvider } from './types.js';

let provider: LlmProvider | null = null;

/** Gemini when GEMINI_API_KEY is set, otherwise the offline demo provider. */
export function getLlm(): LlmProvider {
  if (!provider) {
    provider = config.gemini.apiKey
      ? createGemini({
          apiKey: config.gemini.apiKey,
          chatModel: config.gemini.chatModel,
          embedModel: config.gemini.embedModel,
          dimensions: config.embeddingDimensions,
        })
      : createOffline(config.embeddingDimensions);
  }
  return provider;
}

/** For tests. */
export function setLlm(p: LlmProvider): void {
  provider = p;
}
