import { getEnv } from '../../config/env.js';
import type { TextAIProvider, TextGenerationRequest, TextGenerationResult } from './types.js';

export class GeminiTextProvider implements TextAIProvider {
  readonly name = 'gemini';

  get isConfigured(): boolean {
    return Boolean(getEnv().GEMINI_API_KEY);
  }

  async generateText(req: TextGenerationRequest, timeoutMs: number): Promise<TextGenerationResult> {
    const env = getEnv();
    if (!env.GEMINI_API_KEY) {
      throw new Error('GEMINI_API_KEY is not configured');
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.GEMINI_MODEL)}:generateContent`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': env.GEMINI_API_KEY,
        },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: req.systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: req.userPrompt }] }],
          generationConfig: {
            temperature: req.temperature ?? 0.6,
            maxOutputTokens: req.maxTokens ?? 600,
            ...(req.jsonMode ? { responseMimeType: 'application/json' } : {}),
          },
        }),
      });

      if (!response.ok) {
        const bodySnippet = (await response.text().catch(() => '')).slice(0, 200);
        throw new Error(`Gemini HTTP ${response.status}: ${bodySnippet}`);
      }

      const data = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
      };
      const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim();
      if (!text) {
        throw new Error('Gemini returned an empty response');
      }

      const inputTokens = data.usageMetadata?.promptTokenCount ?? Math.ceil(req.userPrompt.length / 4);
      const outputTokens = data.usageMetadata?.candidatesTokenCount ?? Math.ceil(text.length / 4);
      // Conservative estimate for Flash-tier pricing ($0.10/1M in, $0.40/1M out)
      const estimatedCostUsd = Number(((inputTokens * 0.1 + outputTokens * 0.4) / 1_000_000).toFixed(6));

      return {
        text,
        provider: this.name,
        model: env.GEMINI_MODEL,
        inputTokens,
        outputTokens,
        estimatedCostUsd,
        isFallback: false,
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
