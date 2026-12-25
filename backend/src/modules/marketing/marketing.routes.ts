import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query } from '../../db/pool.js';
import { Errors } from '../../utils/errors.js';
import { getEnv } from '../../config/env.js';
import { requirePermission, trackEvent } from '../../middleware/auth.js';
import { refundAiTextBonusCredit, reserveAiTextQuota } from '../subscriptions/entitlements.js';
import { generateMarketingContent } from '../../ai/services/marketingService.js';

const generateSchema = z.object({
  type: z.enum([
    'whatsapp',
    'instagram',
    'product_description',
    'festival_ad',
    'business_description',
    'campaign_ideas',
  ]),
  language: z.enum(['en', 'hi', 'ur']).default('en'),
  productName: z.string().trim().max(120).optional(),
  priceText: z.string().trim().max(40).optional(),
  offerText: z.string().trim().max(80).optional(),
  festivalName: z.string().trim().max(80).optional(),
  details: z.string().trim().max(400).optional(),
  tone: z.enum(['friendly', 'professional', 'festive', 'concise']).optional().default('friendly'),
});

export async function marketingRoutes(app: FastifyInstance): Promise<void> {
  const canMarketing = requirePermission('marketing');

  app.get('/api/v1/marketing/history', { preHandler: [canMarketing] }, async (request) => {
    const res = await query(
      `SELECT id, type, language, prompt_input, output_text, provider, model, is_fallback, cached, created_at
       FROM marketing_generations
       WHERE business_id = $1
       ORDER BY created_at DESC
       LIMIT 50`,
      [request.auth!.businessId],
    );
    return { items: res.rows };
  });

  app.post(
    '/api/v1/marketing/generate',
    {
      preHandler: [canMarketing],
      config: { rateLimit: { max: getEnv().AI_RATE_LIMIT_MAX_PER_MIN, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      const body = generateSchema.parse(request.body);
      const businessId = request.auth!.businessId!;

      const { usedBonusCredit } = await reserveAiTextQuota(businessId);
      try {
        const bizRes = await query<{ name: string; category: string; whatsapp: string | null; phone: string | null }>(
          'SELECT name, category, whatsapp, phone FROM businesses WHERE id = $1',
          [businessId],
        );
        const biz = bizRes.rows[0];

        const result = await generateMarketingContent({
          businessId,
          userId: request.auth!.userId,
          type: body.type,
          language: body.language,
          businessName: biz.name,
          businessCategory: biz.category,
          productName: body.productName,
          priceText: body.priceText,
          offerText: body.offerText,
          festivalName: body.festivalName,
          details: body.details,
          tone: body.tone,
          contactInfo: biz.whatsapp ?? biz.phone ?? undefined,
        });

        const saved = await query(
          `INSERT INTO marketing_generations (
             business_id, user_id, type, language, prompt_input, output_text,
             provider, model, is_fallback, cached
           ) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9,$10)
           RETURNING *`,
          [
            businessId,
            request.auth!.userId,
            body.type,
            body.language,
            JSON.stringify(body),
            result.text,
            result.provider,
            result.model,
            result.isFallback,
            result.cached,
          ],
        );

        await trackEvent({
          businessId,
          userId: request.auth!.userId,
          eventName: 'marketing_generated',
          properties: { type: body.type, language: body.language, fallback: result.isFallback },
        });

        return reply.code(201).send({
          item: saved.rows[0],
          meta: {
            provider: result.provider,
            model: result.model,
            isFallback: result.isFallback,
            fallbackReason: result.fallbackReason,
            cached: result.cached,
            latencyMs: result.latencyMs,
          },
        });
      } catch (err) {
        if (usedBonusCredit) await refundAiTextBonusCredit(businessId);
        throw err;
      }
    },
  );

  app.delete('/api/v1/marketing/:id', { preHandler: [canMarketing] }, async (request) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const res = await query('DELETE FROM marketing_generations WHERE id = $1 AND business_id = $2 RETURNING id', [
      id,
      request.auth!.businessId,
    ]);
    if (res.rowCount === 0) throw Errors.notFound('Generation not found.');
    return { ok: true };
  });
}
