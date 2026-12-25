export type SupportedLanguage = 'en' | 'hi' | 'ur';

export interface TextGenerationRequest {
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
  maxTokens?: number;
  language: SupportedLanguage;
  jsonMode?: boolean;
}

export interface TextGenerationResult {
  text: string;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  isFallback: boolean;
}

export interface TextAIProvider {
  readonly name: string;
  readonly isConfigured: boolean;
  generateText(req: TextGenerationRequest, timeoutMs: number): Promise<TextGenerationResult>;
}
