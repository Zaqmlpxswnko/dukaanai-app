import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query } from '../../db/pool.js';
import { Errors } from '../../utils/errors.js';
import { getEnv } from '../../config/env.js';
import { isFeatureEnabled, requirePermission, trackEvent } from '../../middleware/auth.js';
import { getStorage } from '../../storage/storageProvider.js';
import { getBusinessEntitlement, refundPosterBonusCredit, reservePosterQuota } from '../subscriptions/entitlements.js';
import { buildPosterHeadlineFallback, renderPosterPng, type PosterPalette } from '../../ai/services/posterService.js';
import { generateWithAIGateway, STRICT_GROUNDING_INSTRUCTION } from '../../ai/aiGateway.js';

const generatePosterSchema = z.object({
  templateId: z.string().min(1).max(60),
  productId: z.string().uuid().optional().nullable(),
  productName: z.string().trim().min(1).max(80),
  priceText: z.string().trim().min(1).max(32),
  offerText: z.string().trim().max(40).optional().default(''),
  headline: z.string().trim().max(80).optional(),
  subheadline: z.string().trim().max(120).optional(),
  ctaText: z.string().trim().max(64).optional(),
  language: z.enum(['en', 'hi', 'ur']).default('en'),
  format: z.enum(['square', 'story', 'landscape']).default('square'),
  sourceProductImageUrl: z.string().max(500).optional().nullable(),
  primaryColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  accentColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  bgColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  useAiCopy: z.boolean().optional().default(true),
});

export async function postersRoutes(app: FastifyInstance): Promise<void> {
  const canPosters = requirePermission('posters');

  app.get('/api/v1/posters/templates', { preHandler: [canPosters] }, async (request) => {
    const q = z.object({ category: z.string().trim().max(40).optional() }).parse(request.query);
    const ent = await getBusinessEntitlement(request.auth!.businessId!);
    const params: unknown[] = [];
    let sql = `SELECT id, name, category, festival_tag, is_premium, default_palette, layout_style, sort_order FROM poster_templates`;
    if (q.category) {
      params.push(q.category);
      sql += ` WHERE category = $1`;
    }
    sql += ` ORDER BY sort_order ASC`;
    const res = await query(sql, params);
    return {
      templates: res.rows.map((t) => ({
        ...t,
        locked: Boolean(t.is_premium && !ent.limits.premium_templates),
      })),
      watermarkRequired: ent.limits.watermark_required,
    };
  });

  app.get('/api/v1/posters', { preHandler: [canPosters] }, async (request) => {
    const res = await query(
      `SELECT p.*, pt.name AS template_name, pt.category AS template_category
       FROM posters p
       JOIN poster_templates pt ON pt.id = p.template_id
       WHERE p.business_id = $1
       ORDER BY p.created_at DESC
       LIMIT 60`,
      [request.auth!.businessId],
    );
    return { posters: res.rows };
  });

  app.post(
    '/api/v1/posters/generate',
    {
      preHandler: [canPosters],
      config: { rateLimit: { max: getEnv().AI_RATE_LIMIT_MAX_PER_MIN, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      if (!(await isFeatureEnabled('poster_generation_enabled'))) {
        throw Errors.serviceUnavailable('Poster generation is temporarily paused for maintenance.');
      }
      const body = generatePosterSchema.parse(request.body);
      const businessId = request.auth!.businessId!;

      const tplRes = await query<{
        id: string;
        is_premium: boolean;
        default_palette: PosterPalette;
        layout_style: string;
        festival_tag: string | null;
      }>('SELECT id, is_premium, default_palette, layout_style, festival_tag FROM poster_templates WHERE id = $1', [
        body.templateId,
      ]);
      const tpl = tplRes.rows[0];
      if (!tpl) throw Errors.badRequest('Selected poster template does not exist.');

      const { entitlement, usedBonusCredit } = await reservePosterQuota(businessId);

      try {
        if (tpl.is_premium && !entitlement.limits.premium_templates) {
          throw Errors.forbidden('This premium template requires a Starter, Pro, or Business plan.');
        }

        const bizRes = await query<{ name: string; whatsapp: string | null; phone: string | null }>(
          'SELECT name, whatsapp, phone FROM businesses WHERE id = $1',
          [businessId],
        );
        const biz = bizRes.rows[0];

        // Optional AI-polished headline — strictly grounded, zero fabricated discounts/claims
        const defaults = buildPosterHeadlineFallback(body.productName, body.offerText, body.language);
        let headline = body.headline?.trim() || defaults.headline;
        let subheadline = body.subheadline?.trim() ?? defaults.subheadline;
        let ctaText = body.ctaText?.trim() || defaults.ctaText;
        let aiProvider = 'local-template';
        let isFallback = true;
        let fallbackReason: string | undefined;

        if (!body.headline && body.useAiCopy) {
          const gw = await generateWithAIGateway({
            businessId,
            userId: request.auth!.userId,
            module: 'poster_copy',
            cacheKeyInput: JSON.stringify({
              product: body.productName,
              price: body.priceText,
              offer: body.offerText,
            }),
            request: {
              language: body.language,
              jsonMode: true,
              systemPrompt: `${STRICT_GROUNDING_INSTRUCTION[body.language]} Return ONLY JSON with keys: headline (max 42 chars), subheadline (max 60 chars), ctaText (max 28 chars).`,
              userPrompt: `Product: ${body.productName}\nPrice: ${body.priceText}\nOffer (if any): ${body.offerText || 'NONE'}`,
              temperature: 0.5,
              maxTokens: 160,
            },
            fallbackGenerator: () => JSON.stringify(defaults),
          });
          aiProvider = gw.provider;
          isFallback = gw.isFallback;
          fallbackReason = gw.fallbackReason;
          if (!gw.isFallback) {
            try {
              const parsed = JSON.parse(gw.text) as { headline?: string; subheadline?: string; ctaText?: string };
              if (parsed.headline) headline = parsed.headline.slice(0, 80);
              if (parsed.subheadline) subheadline = parsed.subheadline.slice(0, 120);
              if (parsed.ctaText) ctaText = parsed.ctaText.slice(0, 64);
            } catch {
              // Keep deterministic copy if external AI returned invalid JSON
              isFallback = true;
              aiProvider = 'local-template';
            }
          }
        }

        const palette: PosterPalette = {
          bg: body.bgColor ?? tpl.default_palette.bg,
          surface: tpl.default_palette.surface,
          primary: body.primaryColor ?? tpl.default_palette.primary,
          accent: body.accentColor ?? tpl.default_palette.accent,
          ink: tpl.default_palette.ink,
        };

        // Backend-enforced watermark: free tier cannot bypass by sending client flags
        const watermarked = entitlement.limits.watermark_required;

        const png = await renderPosterPng({
          businessName: biz.name,
          businessContact: biz.whatsapp ?? biz.phone,
          productName: body.productName,
          priceText: body.priceText,
          offerText: body.offerText,
          headline,
          subheadline,
          ctaText,
          language: body.language,
          format: body.format,
          layoutStyle: tpl.layout_style,
          palette,
          festivalTag: tpl.festival_tag,
          sourceProductImageUrl: body.sourceProductImageUrl,
          watermarked,
        });

        const stored = await getStorage().putBuffer(`posters/${businessId}`, 'png', 'image/png', png);

        const inserted = await query(
          `INSERT INTO posters (
             business_id, template_id, product_id, product_name, price_text, offer_text,
             headline, subheadline, cta_text, language, format, image_url, source_product_image_url,
             watermarked, ai_provider, is_fallback, customization
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb)
           RETURNING *`,
          [
            businessId,
            tpl.id,
            body.productId ?? null,
            body.productName,
            body.priceText,
            body.offerText,
            headline,
            subheadline,
            ctaText,
            body.language,
            body.format,
            stored.url,
            body.sourceProductImageUrl ?? null,
            watermarked,
            aiProvider,
            isFallback,
            JSON.stringify({ palette }),
          ],
        );

        await trackEvent({
          businessId,
          userId: request.auth!.userId,
          eventName: 'poster_generated',
          properties: { template: tpl.id, language: body.language, format: body.format, watermarked },
        });

        return reply.code(201).send({
          poster: inserted.rows[0],
          meta: { provider: aiProvider, isFallback, fallbackReason, watermarked },
        });
      } catch (err) {
        if (usedBonusCredit) {
          await refundPosterBonusCredit(businessId);
        }
        throw err;
      }
    },
  );

  // Edit text/colors and re-render existing poster without burning a second quota slot
  app.patch('/api/v1/posters/:id', { preHandler: [canPosters] }, async (request) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const body = z
      .object({
        productName: z.string().trim().min(1).max(80).optional(),
        priceText: z.string().trim().min(1).max(32).optional(),
        offerText: z.string().trim().max(40).optional(),
        headline: z.string().trim().min(1).max(80).optional(),
        subheadline: z.string().trim().max(120).optional(),
        ctaText: z.string().trim().max(64).optional(),
        primaryColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
        accentColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
        bgColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
      })
      .parse(request.body);

    const businessId = request.auth!.businessId!;
    const existingRes = await query<{
      id: string;
      template_id: string;
      product_name: string;
      price_text: string;
      offer_text: string;
      headline: string;
      subheadline: string;
      cta_text: string;
      language: 'en' | 'hi' | 'ur';
      format: 'square' | 'story' | 'landscape';
      source_product_image_url: string | null;
      customization: { palette?: PosterPalette };
      layout_style: string;
      festival_tag: string | null;
      default_palette: PosterPalette;
    }>(
      `SELECT p.*, pt.layout_style, pt.festival_tag, pt.default_palette
       FROM posters p JOIN poster_templates pt ON pt.id = p.template_id
       WHERE p.id = $1 AND p.business_id = $2`,
      [id, businessId],
    );
    const existing = existingRes.rows[0];
    if (!existing) throw Errors.notFound('Poster not found.');

    const ent = await getBusinessEntitlement(businessId);
    const bizRes = await query<{ name: string; whatsapp: string | null; phone: string | null }>(
      'SELECT name, whatsapp, phone FROM businesses WHERE id = $1',
      [businessId],
    );
    const biz = bizRes.rows[0];
    const basePalette = existing.customization?.palette ?? existing.default_palette;
    const palette: PosterPalette = {
      bg: body.bgColor ?? basePalette.bg,
      surface: basePalette.surface,
      primary: body.primaryColor ?? basePalette.primary,
      accent: body.accentColor ?? basePalette.accent,
      ink: basePalette.ink,
    };

    const productName = body.productName ?? existing.product_name;
    const priceText = body.priceText ?? existing.price_text;
    const offerText = body.offerText ?? existing.offer_text;
    const headline = body.headline ?? existing.headline;
    const subheadline = body.subheadline ?? existing.subheadline;
    const ctaText = body.ctaText ?? existing.cta_text;

    const png = await renderPosterPng({
      businessName: biz.name,
      businessContact: biz.whatsapp ?? biz.phone,
      productName,
      priceText,
      offerText,
      headline,
      subheadline,
      ctaText,
      language: existing.language,
      format: existing.format,
      layoutStyle: existing.layout_style,
      palette,
      festivalTag: existing.festival_tag,
      sourceProductImageUrl: existing.source_product_image_url,
      watermarked: ent.limits.watermark_required,
    });
    const stored = await getStorage().putBuffer(`posters/${businessId}`, 'png', 'image/png', png);

    const updated = await query(
      `UPDATE posters SET
         product_name = $3, price_text = $4, offer_text = $5,
         headline = $6, subheadline = $7, cta_text = $8,
         image_url = $9, watermarked = $10, customization = $11::jsonb
       WHERE id = $1 AND business_id = $2
       RETURNING *`,
      [id, businessId, productName, priceText, offerText, headline, subheadline, ctaText, stored.url, ent.limits.watermark_required, JSON.stringify({ palette })],
    );
    return { poster: updated.rows[0] };
  });

  app.post('/api/v1/posters/:id/share', { preHandler: [canPosters] }, async (request) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    await query('UPDATE posters SET share_count = share_count + 1 WHERE id = $1 AND business_id = $2', [
      id,
      request.auth!.businessId,
    ]);
    return { ok: true };
  });

  app.delete('/api/v1/posters/:id', { preHandler: [canPosters] }, async (request) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const res = await query('DELETE FROM posters WHERE id = $1 AND business_id = $2 RETURNING id', [
      id,
      request.auth!.businessId,
    ]);
    if (res.rowCount === 0) throw Errors.notFound('Poster not found.');
    return { ok: true };
  });
}
