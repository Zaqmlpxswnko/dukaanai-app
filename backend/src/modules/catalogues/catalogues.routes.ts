import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query, withTransaction } from '../../db/pool.js';
import { Errors } from '../../utils/errors.js';
import { getEnv } from '../../config/env.js';
import { generateSlug } from '../../utils/crypto.js';
import { requirePermission, trackEvent } from '../../middleware/auth.js';
import { getBusinessEntitlement } from '../subscriptions/entitlements.js';
import { generateCataloguePdfBuffer } from '../../ai/services/catalogueService.js';
import { getStorage } from '../../storage/storageProvider.js';

const catalogueSchema = z.object({
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).optional().default(''),
  category: z.string().trim().max(60).optional().default('general'),
  language: z.enum(['en', 'hi', 'ur']).default('en'),
  theme: z.enum(['emerald', 'saffron', 'slate', 'rose']).optional().default('emerald'),
  isPublished: z.boolean().optional().default(true),
});

const productSchema = z.object({
  catalogueId: z.string().uuid().optional().nullable(),
  name: z.string().trim().min(1).max(140),
  description: z.string().trim().max(600).optional().default(''),
  category: z.string().trim().max(60).optional().default('General'),
  pricePaise: z.number().int().min(0).max(100_000_000),
  mrpPaise: z.number().int().min(0).max(100_000_000).optional().nullable(),
  unit: z.string().trim().min(1).max(30).optional().default('piece'),
  stockQty: z.number().int().min(0).max(1_000_000).optional().nullable(),
  sku: z.string().trim().max(60).optional().nullable(),
  imageUrls: z.array(z.string().max(500)).max(6).optional().default([]),
  isAvailable: z.boolean().optional().default(true),
});

export async function cataloguesRoutes(app: FastifyInstance): Promise<void> {
  const canCatalogues = requirePermission('catalogues');

  // Catalogues
  app.get('/api/v1/catalogues', { preHandler: [canCatalogues] }, async (request) => {
    const businessId = request.auth!.businessId!;
    const env = getEnv();
    const res = await query(
      `SELECT c.*,
              (SELECT COUNT(*)::int FROM products p WHERE p.catalogue_id = c.id) AS product_count
       FROM catalogues c
       WHERE c.business_id = $1
       ORDER BY c.updated_at DESC`,
      [businessId],
    );
    return {
      catalogues: res.rows.map((c) => ({
        ...c,
        publicUrl: `${env.PUBLIC_BASE_URL}/c/${c.slug}`,
      })),
    };
  });

  app.post('/api/v1/catalogues', { preHandler: [canCatalogues] }, async (request, reply) => {
    const body = catalogueSchema.parse(request.body);
    const businessId = request.auth!.businessId!;
    const ent = await getBusinessEntitlement(businessId);
    if (ent.usage.cataloguesCount >= ent.limits.max_catalogues) {
      throw Errors.quotaExceeded(
        `Your ${ent.planDisplayName} plan allows up to ${ent.limits.max_catalogues} catalogues. Upgrade to add more.`,
      );
    }

    const slug = generateSlug(body.title);
    const res = await query(
      `INSERT INTO catalogues (business_id, title, slug, description, category, language, theme, is_published)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING *`,
      [businessId, body.title, slug, body.description, body.category, body.language, body.theme, body.isPublished],
    );
    const env = getEnv();
    await trackEvent({ businessId, userId: request.auth!.userId, eventName: 'catalogue_created' });
    return reply.code(201).send({
      catalogue: { ...res.rows[0], publicUrl: `${env.PUBLIC_BASE_URL}/c/${res.rows[0].slug}` },
    });
  });

  app.get('/api/v1/catalogues/:id', { preHandler: [canCatalogues] }, async (request) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const businessId = request.auth!.businessId!;
    const env = getEnv();
    const cat = await query('SELECT * FROM catalogues WHERE id = $1 AND business_id = $2', [id, businessId]);
    if (!cat.rows[0]) throw Errors.notFound('Catalogue not found.');
    const products = await query(
      'SELECT * FROM products WHERE catalogue_id = $1 AND business_id = $2 ORDER BY sort_order ASC, created_at DESC',
      [id, businessId],
    );
    return {
      catalogue: { ...cat.rows[0], publicUrl: `${env.PUBLIC_BASE_URL}/c/${cat.rows[0].slug}` },
      products: products.rows,
    };
  });

  app.patch('/api/v1/catalogues/:id', { preHandler: [canCatalogues] }, async (request) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const body = catalogueSchema.partial().parse(request.body);
    const env = getEnv();
    const res = await query(
      `UPDATE catalogues SET
         title = COALESCE($3, title),
         description = COALESCE($4, description),
         category = COALESCE($5, category),
         language = COALESCE($6, language),
         theme = COALESCE($7, theme),
         is_published = COALESCE($8, is_published),
         updated_at = NOW()
       WHERE id = $1 AND business_id = $2
       RETURNING *`,
      [
        id,
        request.auth!.businessId,
        body.title ?? null,
        body.description ?? null,
        body.category ?? null,
        body.language ?? null,
        body.theme ?? null,
        body.isPublished ?? null,
      ],
    );
    if (!res.rows[0]) throw Errors.notFound('Catalogue not found.');
    return { catalogue: { ...res.rows[0], publicUrl: `${env.PUBLIC_BASE_URL}/c/${res.rows[0].slug}` } };
  });

  app.delete('/api/v1/catalogues/:id', { preHandler: [canCatalogues] }, async (request) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const res = await query('DELETE FROM catalogues WHERE id = $1 AND business_id = $2 RETURNING id', [
      id,
      request.auth!.businessId,
    ]);
    if (res.rowCount === 0) throw Errors.notFound('Catalogue not found.');
    return { ok: true };
  });

  // Real PDF export endpoint
  app.post('/api/v1/catalogues/:id/export-pdf', { preHandler: [canCatalogues] }, async (request) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const businessId = request.auth!.businessId!;
    const env = getEnv();

    const ent = await getBusinessEntitlement(businessId);
    if (!ent.limits.pdf_export) {
      throw Errors.forbidden('PDF export is not available on your current plan.');
    }

    const catRes = await query('SELECT * FROM catalogues WHERE id = $1 AND business_id = $2', [id, businessId]);
    const cat = catRes.rows[0];
    if (!cat) throw Errors.notFound('Catalogue not found.');

    const bizRes = await query('SELECT name, phone, whatsapp, city, brand_color FROM businesses WHERE id = $1', [
      businessId,
    ]);
    const biz = bizRes.rows[0];

    const prodRes = await query(
      `SELECT name, description, category, price_paise, mrp_paise, unit, image_urls, is_available
       FROM products WHERE catalogue_id = $1 AND business_id = $2
       ORDER BY category ASC, sort_order ASC, created_at DESC`,
      [id, businessId],
    );

    const publicUrl = `${env.PUBLIC_BASE_URL}/c/${cat.slug}`;
    const pdfBuf = await generateCataloguePdfBuffer({
      businessName: biz.name,
      businessPhone: biz.whatsapp ?? biz.phone,
      businessCity: biz.city,
      catalogueTitle: cat.title,
      catalogueDescription: cat.description,
      language: cat.language,
      publicUrl,
      brandColor: biz.brand_color,
      watermarked: ent.limits.watermark_required,
      products: prodRes.rows.map((p) => ({
        name: p.name,
        description: p.description,
        category: p.category,
        pricePaise: p.price_paise,
        mrpPaise: p.mrp_paise,
        unit: p.unit,
        imageUrl: Array.isArray(p.image_urls) ? (p.image_urls[0] ?? null) : null,
        isAvailable: p.is_available,
      })),
    });

    const stored = await getStorage().putBuffer(`pdfs/${businessId}`, 'pdf', 'application/pdf', pdfBuf);
    await query('UPDATE catalogues SET pdf_url = $2, updated_at = NOW() WHERE id = $1', [id, stored.url]);
    await trackEvent({ businessId, userId: request.auth!.userId, eventName: 'catalogue_pdf_exported' });

    return { pdfUrl: stored.url, bytes: stored.bytes, publicUrl };
  });

  app.post('/api/v1/catalogues/:id/share', { preHandler: [canCatalogues] }, async (request) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    await query('UPDATE catalogues SET share_count = share_count + 1 WHERE id = $1 AND business_id = $2', [
      id,
      request.auth!.businessId,
    ]);
    return { ok: true };
  });

  // Products CRUD
  app.get('/api/v1/products', { preHandler: [canCatalogues] }, async (request) => {
    const q = z
      .object({
        catalogueId: z.string().uuid().optional(),
        category: z.string().trim().max(60).optional(),
        search: z.string().trim().max(100).optional(),
      })
      .parse(request.query);
    const params: unknown[] = [request.auth!.businessId];
    const conds = ['business_id = $1'];
    if (q.catalogueId) {
      params.push(q.catalogueId);
      conds.push(`catalogue_id = $${params.length}`);
    }
    if (q.category) {
      params.push(q.category);
      conds.push(`category = $${params.length}`);
    }
    if (q.search) {
      params.push(`%${q.search.toLowerCase()}%`);
      conds.push(`(LOWER(name) LIKE $${params.length} OR LOWER(description) LIKE $${params.length})`);
    }
    const res = await query(`SELECT * FROM products WHERE ${conds.join(' AND ')} ORDER BY sort_order ASC, created_at DESC LIMIT 200`, params);
    return { products: res.rows };
  });

  app.post('/api/v1/products', { preHandler: [canCatalogues] }, async (request, reply) => {
    const body = productSchema.parse(request.body);
    const businessId = request.auth!.businessId!;
    const ent = await getBusinessEntitlement(businessId);
    if (ent.usage.productsCount >= ent.limits.max_products) {
      throw Errors.quotaExceeded(
        `Your ${ent.planDisplayName} plan allows up to ${ent.limits.max_products} products. Upgrade to add more.`,
      );
    }

    if (body.catalogueId) {
      const catCheck = await query('SELECT id FROM catalogues WHERE id = $1 AND business_id = $2', [
        body.catalogueId,
        businessId,
      ]);
      if (catCheck.rowCount === 0) throw Errors.badRequest('Invalid catalogue reference.');
    }

    const res = await query(
      `INSERT INTO products (
         business_id, catalogue_id, name, description, category,
         price_paise, mrp_paise, unit, stock_qty, sku, image_urls, is_available
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12)
       RETURNING *`,
      [
        businessId,
        body.catalogueId ?? null,
        body.name,
        body.description,
        body.category,
        body.pricePaise,
        body.mrpPaise ?? null,
        body.unit,
        body.stockQty ?? null,
        body.sku ?? null,
        JSON.stringify(body.imageUrls),
        body.isAvailable,
      ],
    );
    return reply.code(201).send({ product: res.rows[0] });
  });

  // Bulk add (e.g., after voice confirmation or CSV import)
  app.post('/api/v1/products/bulk', { preHandler: [canCatalogues] }, async (request, reply) => {
    const body = z.object({ products: z.array(productSchema).min(1).max(50) }).parse(request.body);
    const businessId = request.auth!.businessId!;
    const ent = await getBusinessEntitlement(businessId);
    if (ent.usage.productsCount + body.products.length > ent.limits.max_products) {
      throw Errors.quotaExceeded(
        `Adding ${body.products.length} products exceeds your ${ent.planDisplayName} plan limit (${ent.limits.max_products}).`,
      );
    }

    const created = await withTransaction(async (client) => {
      const rows = [];
      for (const p of body.products) {
        if (p.catalogueId) {
          const check = await client.query('SELECT id FROM catalogues WHERE id = $1 AND business_id = $2', [
            p.catalogueId,
            businessId,
          ]);
          if (check.rowCount === 0) throw Errors.badRequest('Invalid catalogue reference.');
        }
        const r = await client.query(
          `INSERT INTO products (business_id, catalogue_id, name, description, category, price_paise, mrp_paise, unit, stock_qty, image_urls, is_available)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11) RETURNING *`,
          [
            businessId,
            p.catalogueId ?? null,
            p.name,
            p.description,
            p.category,
            p.pricePaise,
            p.mrpPaise ?? null,
            p.unit,
            p.stockQty ?? null,
            JSON.stringify(p.imageUrls),
            p.isAvailable,
          ],
        );
        rows.push(r.rows[0]);
      }
      return rows;
    });

    return reply.code(201).send({ products: created });
  });

  app.patch('/api/v1/products/:id', { preHandler: [canCatalogues] }, async (request) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const body = productSchema.partial().parse(request.body);
    const res = await query(
      `UPDATE products SET
         catalogue_id = CASE WHEN $3 THEN $4 ELSE catalogue_id END,
         name = COALESCE($5, name),
         description = COALESCE($6, description),
         category = COALESCE($7, category),
         price_paise = COALESCE($8, price_paise),
         mrp_paise = CASE WHEN $9 THEN $10 ELSE mrp_paise END,
         unit = COALESCE($11, unit),
         stock_qty = CASE WHEN $12 THEN $13 ELSE stock_qty END,
         image_urls = COALESCE($14::jsonb, image_urls),
         is_available = COALESCE($15, is_available),
         updated_at = NOW()
       WHERE id = $1 AND business_id = $2
       RETURNING *`,
      [
        id,
        request.auth!.businessId,
        body.catalogueId !== undefined,
        body.catalogueId ?? null,
        body.name ?? null,
        body.description ?? null,
        body.category ?? null,
        body.pricePaise ?? null,
        body.mrpPaise !== undefined,
        body.mrpPaise ?? null,
        body.unit ?? null,
        body.stockQty !== undefined,
        body.stockQty ?? null,
        body.imageUrls ? JSON.stringify(body.imageUrls) : null,
        body.isAvailable ?? null,
      ],
    );
    if (!res.rows[0]) throw Errors.notFound('Product not found.');
    return { product: res.rows[0] };
  });

  app.delete('/api/v1/products/:id', { preHandler: [canCatalogues] }, async (request) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const res = await query('DELETE FROM products WHERE id = $1 AND business_id = $2 RETURNING id', [
      id,
      request.auth!.businessId,
    ]);
    if (res.rowCount === 0) throw Errors.notFound('Product not found.');
    return { ok: true };
  });
}
