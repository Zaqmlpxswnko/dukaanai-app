import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query, withTransaction } from '../../db/pool.js';
import { Errors } from '../../utils/errors.js';
import { verifyPassword } from '../../utils/crypto.js';
import { recordAuditLog, requireAuth } from '../../middleware/auth.js';

export async function privacyRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/v1/privacy/policy', async () => {
    return {
      effectiveDate: '2026-12-25',
      title: 'DukaanAI Privacy Policy',
      summary: [
        'We collect only the information needed to operate your shop tools: account credentials, business profile, products, customers, orders, and generated marketing assets you choose to create.',
        'We never access your device contacts, SMS, call logs, or GPS location without a specific user-initiated feature and explicit consent.',
        'API keys for AI providers stay exclusively on DukaanAI servers and are never embedded in the Android app.',
        'Sales and analytics figures reflect only data entered by you and are not independently verified financial records.',
        'You can export your complete account data as JSON or permanently delete your account and associated records anytime.',
      ],
      dataSafetyUrl: '/privacy',
    };
  });

  // Export all user & business data (DPDP Act India right of access / portability)
  app.get('/api/v1/privacy/export', { preHandler: [requireAuth] }, async (request, reply) => {
    const auth = request.auth!;
    const userRes = await query(
      `SELECT id, email, full_name, phone, preferred_language, role, privacy_accepted_at, created_at
       FROM users WHERE id = $1`,
      [auth.userId],
    );

    const payload: Record<string, unknown> = {
      exportedAt: new Date().toISOString(),
      disclaimer: 'All business sales, customer, and order records are user-entered data.',
      user: userRes.rows[0] ?? null,
    };

    if (auth.businessId) {
      const [biz, customers, enquiries, catalogues, products, orders, posters, marketing, sub] = await Promise.all([
        query('SELECT * FROM businesses WHERE id = $1', [auth.businessId]),
        query('SELECT * FROM customers WHERE business_id = $1 ORDER BY created_at DESC', [auth.businessId]),
        query('SELECT * FROM customer_enquiries WHERE business_id = $1 ORDER BY created_at DESC', [auth.businessId]),
        query('SELECT * FROM catalogues WHERE business_id = $1 ORDER BY created_at DESC', [auth.businessId]),
        query('SELECT * FROM products WHERE business_id = $1 ORDER BY created_at DESC', [auth.businessId]),
        query(
          `SELECT o.*, COALESCE((SELECT json_agg(oi.*) FROM order_items oi WHERE oi.order_id = o.id), '[]'::json) AS items
           FROM orders o WHERE o.business_id = $1 ORDER BY o.created_at DESC`,
          [auth.businessId],
        ),
        query('SELECT * FROM posters WHERE business_id = $1 ORDER BY created_at DESC', [auth.businessId]),
        query('SELECT * FROM marketing_generations WHERE business_id = $1 ORDER BY created_at DESC', [auth.businessId]),
        query('SELECT plan_code, status, source, current_period_start, current_period_end, bonus_poster_credits, bonus_ai_text_credits FROM subscriptions WHERE business_id = $1', [auth.businessId]),
      ]);
      payload.business = biz.rows[0] ?? null;
      payload.subscription = sub.rows[0] ?? null;
      payload.customers = customers.rows;
      payload.enquiries = enquiries.rows;
      payload.catalogues = catalogues.rows;
      payload.products = products.rows;
      payload.orders = orders.rows;
      payload.posters = posters.rows;
      payload.marketingGenerations = marketing.rows;
    }

    await recordAuditLog({ actorUserId: auth.userId, businessId: auth.businessId, action: 'privacy.export', ip: request.ip });

    return reply
      .header('Content-Disposition', 'attachment; filename="dukaanai-data-export.json"')
      .header('Content-Type', 'application/json; charset=utf-8')
      .send(payload);
  });

  // Permanent account deletion (cascades user, tokens, owned businesses & data)
  app.delete('/api/v1/privacy/account', { preHandler: [requireAuth] }, async (request) => {
    const body = z
      .object({
        password: z.string().min(1),
        confirmText: z.literal('DELETE'),
      })
      .parse(request.body);

    const userRes = await query<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [
      request.auth!.userId,
    ]);
    if (!userRes.rows[0] || !(await verifyPassword(body.password, userRes.rows[0].password_hash))) {
      throw Errors.unauthorized('Password confirmation failed.');
    }

    await withTransaction(async (client) => {
      await client.query(
        `INSERT INTO audit_logs (action, target_type, metadata) VALUES ('privacy.account_deleted', 'user', $1::jsonb)`,
        [JSON.stringify({ deletedAt: new Date().toISOString() })],
      );
      await client.query('DELETE FROM users WHERE id = $1', [request.auth!.userId]);
    });

    return { ok: true, message: 'Your account and associated business data have been permanently deleted.' };
  });

  // Support ticket submission
  app.post('/api/v1/support/tickets', { preHandler: [requireAuth] }, async (request, reply) => {
    const body = z
      .object({
        subject: z.string().trim().min(3).max(150),
        message: z.string().trim().min(10).max(3000),
      })
      .parse(request.body);

    const res = await query(
      `INSERT INTO support_tickets (business_id, user_id, subject, message)
       VALUES ($1, $2, $3, $4)
       RETURNING id, subject, status, created_at`,
      [request.auth!.businessId ?? null, request.auth!.userId, body.subject, body.message],
    );
    return reply.code(201).send({ ticket: res.rows[0] });
  });
}
