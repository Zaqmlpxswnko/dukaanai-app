import { getEnv } from '../config/env.js';
import { query } from '../db/pool.js';
import { sha256Hex } from '../utils/crypto.js';
import { isFeatureEnabled } from '../middleware/auth.js';
import { GeminiTextProvider } from './providers/geminiProvider.js';
import { OpenAICompatibleTextProvider } from './providers/openaiProvider.js';
import type { SupportedLanguage, TextAIProvider, TextGenerationRequest, TextGenerationResult } from './providers/types.js';

export interface GatewayCallOptions {
  businessId: string;
  userId?: string;
  module: string;
  request: TextGenerationRequest;
  cacheKeyInput?: string;
  fallbackGenerator: () => string;
}

export interface GatewayResponse {
  text: string;
  provider: string;
  model: string;
  isFallback: boolean;
  fallbackReason?: string;
  cached: boolean;
  latencyMs: number;
  estimatedCostUsd: number;
}

const providers: Record<string, TextAIProvider> = {
  gemini: new GeminiTextProvider(),
  openai: new OpenAICompatibleTextProvider(),
};

function resolveConfiguredProvider(): TextAIProvider | null {
  const mode = getEnv().AI_TEXT_PROVIDER;
  if (mode === 'template') return null;
  if (mode === 'gemini') return providers.gemini.isConfigured ? providers.gemini : null;
  if (mode === 'openai') return providers.openai.isConfigured ? providers.openai : null;
  // auto
  if (providers.gemini.isConfigured) return providers.gemini;
  if (providers.openai.isConfigured) return providers.openai;
  return null;
}

export function getAIProviderStatus(): {
  configuredMode: string;
  activeExternalProvider: string | null;
  availableProviders: Array<{ name: string; configured: boolean }>;
  dailyBudgetUsd: number;
} {
  const env = getEnv();
  const active = resolveConfiguredProvider();
  return {
    configuredMode: env.AI_TEXT_PROVIDER,
    activeExternalProvider: active?.name ?? null,
    availableProviders: [
      { name: 'gemini', configured: providers.gemini.isConfigured },
      { name: 'openai', configured: providers.openai.isConfigured },
      { name: 'local-template', configured: true },
    ],
    dailyBudgetUsd: env.AI_DAILY_COST_LIMIT_USD,
  };
}

async function getTodaySpendUsd(): Promise<number> {
  const res = await query<{ total: string }>(
    `SELECT COALESCE(SUM(estimated_cost_usd), 0)::text AS total
     FROM ai_usage_logs
     WHERE created_at >= CURRENT_DATE AND status = 'success'`,
  );
  return Number(res.rows[0]?.total ?? 0);
}

async function logUsage(params: {
  businessId: string;
  userId?: string;
  module: string;
  provider: string;
  model: string;
  status: 'success' | 'fallback' | 'error' | 'cache_hit' | 'blocked_quota' | 'blocked_budget';
  inputTokens?: number;
  outputTokens?: number;
  estimatedCostUsd?: number;
  latencyMs?: number;
  errorCode?: string;
}): Promise<void> {
  await query(
    `INSERT INTO ai_usage_logs (
       business_id, user_id, module, provider, model, status,
       input_tokens, output_tokens, estimated_cost_usd, latency_ms, error_code
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [
      params.businessId,
      params.userId ?? null,
      params.module,
      params.provider,
      params.model,
      params.status,
      params.inputTokens ?? 0,
      params.outputTokens ?? 0,
      params.estimatedCostUsd ?? 0,
      params.latencyMs ?? 0,
      params.errorCode ?? null,
    ],
  ).catch(() => {});
}

export const STRICT_GROUNDING_INSTRUCTION: Record<SupportedLanguage, string> = {
  en: 'Write in clear, natural English suitable for Indian small business customers. Use ONLY facts, prices, and offers provided by the user. Never invent discounts, warranties, fake reviews, or misleading claims.',
  hi: 'Write in clear, natural Hindi (Devanagari script) suitable for Indian small business customers. Use ONLY facts, prices, and offers provided by the user. Never invent discounts, warranties, fake reviews, or misleading claims.',
  ur: 'Write in clear, polite Urdu (Urdu script) suitable for Indian/South Asian small business customers. Use ONLY facts, prices, and offers provided by the user. Never invent discounts, warranties, fake reviews, or misleading claims.',
};

/**
 * Central AI Gateway: enforces feature flags, cost circuit-breaker, response caching,
 * timeouts, usage logging, and honest fallback labeling.
 */
export async function generateWithAIGateway(opts: GatewayCallOptions): Promise<GatewayResponse> {
  const env = getEnv();
  const started = Date.now();
  const cacheKey = opts.cacheKeyInput
    ? `ai:${opts.module}:${sha256Hex(`${opts.request.language}|${opts.cacheKeyInput}`)}`
    : null;

  // 1. Check cache
  if (cacheKey && env.AI_CACHE_TTL_SECONDS > 0) {
    const cached = await query<{ response_json: { text: string }; provider: string; model: string }>(
      `SELECT response_json, provider, model FROM ai_cache
       WHERE cache_key = $1 AND expires_at > NOW()`,
      [cacheKey],
    );
    const hit = cached.rows[0];
    if (hit) {
      await logUsage({
        businessId: opts.businessId,
        userId: opts.userId,
        module: opts.module,
        provider: hit.provider,
        model: hit.model,
        status: 'cache_hit',
        latencyMs: Date.now() - started,
      });
      return {
        text: hit.response_json.text,
        provider: hit.provider,
        model: hit.model,
        isFallback: hit.provider === 'local-template',
        cached: true,
        latencyMs: Date.now() - started,
        estimatedCostUsd: 0,
      };
    }
  }

  // 2. Check master kill-switch & configured external provider
  const externalAllowed = await isFeatureEnabled('ai_external_enabled');
  const provider = externalAllowed ? resolveConfiguredProvider() : null;

  if (!provider) {
    const reason = !externalAllowed
      ? 'External AI is temporarily disabled by admin. Generated using verified local templates.'
      : 'No external AI API key is configured on the server. Generated using verified local templates.';
    const text = opts.fallbackGenerator();
    await logUsage({
      businessId: opts.businessId,
      userId: opts.userId,
      module: opts.module,
      provider: 'local-template',
      model: 'deterministic-v1',
      status: 'fallback',
      latencyMs: Date.now() - started,
      errorCode: externalAllowed ? 'NO_PROVIDER_CONFIGURED' : 'FEATURE_FLAG_DISABLED',
    });
    return {
      text,
      provider: 'local-template',
      model: 'deterministic-v1',
      isFallback: true,
      fallbackReason: reason,
      cached: false,
      latencyMs: Date.now() - started,
      estimatedCostUsd: 0,
    };
  }

  // 3. Daily global cost circuit-breaker
  const spent = await getTodaySpendUsd();
  if (spent >= env.AI_DAILY_COST_LIMIT_USD) {
    const text = opts.fallbackGenerator();
    await logUsage({
      businessId: opts.businessId,
      userId: opts.userId,
      module: opts.module,
      provider: 'local-template',
      model: 'deterministic-v1',
      status: 'blocked_budget',
      latencyMs: Date.now() - started,
      errorCode: 'DAILY_COST_LIMIT_REACHED',
    });
    return {
      text,
      provider: 'local-template',
      model: 'deterministic-v1',
      isFallback: true,
      fallbackReason: 'Daily external AI budget cap reached. Used local template fallback instead.',
      cached: false,
      latencyMs: Date.now() - started,
      estimatedCostUsd: 0,
    };
  }

  // 4. Call external AI provider
  let result: TextGenerationResult;
  try {
    result = await provider.generateText(opts.request, env.AI_REQUEST_TIMEOUT_MS);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'External AI error';
    await logUsage({
      businessId: opts.businessId,
      userId: opts.userId,
      module: opts.module,
      provider: provider.name,
      model: 'unknown',
      status: 'error',
      latencyMs: Date.now() - started,
      errorCode: msg.slice(0, 60),
    });
    // Explicitly labeled fallback — never pretends external AI succeeded!
    return {
      text: opts.fallbackGenerator(),
      provider: 'local-template',
      model: 'deterministic-v1',
      isFallback: true,
      fallbackReason: `External AI provider (${provider.name}) was unavailable: ${msg.slice(0, 120)}. Showing an honest local template fallback.`,
      cached: false,
      latencyMs: Date.now() - started,
      estimatedCostUsd: 0,
    };
  }

  // 5. Log usage & populate cache
  await logUsage({
    businessId: opts.businessId,
    userId: opts.userId,
    module: opts.module,
    provider: result.provider,
    model: result.model,
    status: 'success',
    inputTokens: result.inputTokens,
    outputTokens: result.outputTokens,
    estimatedCostUsd: result.estimatedCostUsd,
    latencyMs: Date.now() - started,
  });

  if (cacheKey && env.AI_CACHE_TTL_SECONDS > 0) {
    await query(
      `INSERT INTO ai_cache (cache_key, module, response_json, provider, model, expires_at)
       VALUES ($1, $2, $3::jsonb, $4, $5, NOW() + ($6::int || ' seconds')::interval)
       ON CONFLICT (cache_key) DO UPDATE SET
         response_json = EXCLUDED.response_json,
         provider = EXCLUDED.provider,
         model = EXCLUDED.model,
         expires_at = EXCLUDED.expires_at`,
      [cacheKey, opts.module, JSON.stringify({ text: result.text }), result.provider, result.model, env.AI_CACHE_TTL_SECONDS],
    ).catch(() => {});
  }

  return {
    text: result.text,
    provider: result.provider,
    model: result.model,
    isFallback: false,
    cached: false,
    latencyMs: Date.now() - started,
    estimatedCostUsd: result.estimatedCostUsd,
  };
}
