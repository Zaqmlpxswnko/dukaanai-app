import { getEnv } from '../../config/env.js';
import type { TextAIProvider, TextGenerationRequest, TextGenerationResult } from './types.js';

export class OpenAICompatibleTextProvider implements TextAIProvider {
  readonly name = 'openai';

  get isConfigured(): boolean {
    return Boolean(getEnv().OPENAI_API_KEY);
  }

  async generateText(req: TextGenerationRequest, timeoutMs: number): Promise<TextGenerationResult> {
    const env = getEnv();
    if (!env.OPENAI_API_KEY) {
      throw new Error('OPENAI_API_KEY is not configured');
    }

    const endpoint = `${env.OPENAI_BASE_URL.replace(/\/+$/, '')}/chat/completions`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.OPENAI_API_KEY}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: env.OPENAI_MODEL,
          temperature: req.temperature ?? 0.6,
          max_tokens: req.maxTokens ?? 600,
          ...(req.jsonMode ? { response_format: { type: 'json_object' } } : {}),
          messages: [
            { role: 'system', content: req.systemPrompt },
            { role: 'user', content: req.userPrompt },
          ],
        }),
      });

      if (!response.ok) {
        const bodySnippet = (await response.text().catch(() => '')).slice(0, 200);
        throw new Error(`OpenAI-compatible HTTP ${response.status}: ${bodySnippet}`);
      }

      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      const text = data.choices?.[0]?.message?.content?.trim();
      if (!text) {
        throw new Error('OpenAI-compatible provider returned empty content');
      }

      const inputTokens = data.usage?.prompt_tokens ?? Math.ceil(req.userPrompt.length / 4);
      const outputTokens = data.usage?.completion_tokens ?? Math.ceil(text.length / 4);
      // Conservative estimate for mini-class pricing ($0.15/1M in, $0.60/1M out)
      const estimatedCostUsd = Number(((inputTokens * 0.15 + outputTokens * 0.6) / 1_000_000).toFixed(6));

      return {
        text,
        provider: this.name,
        model: env.OPENAI_MODEL,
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
