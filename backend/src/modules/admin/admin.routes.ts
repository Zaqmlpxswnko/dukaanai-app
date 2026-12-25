import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query } from '../../db/pool.js';
import { Errors } from '../../utils/errors.js';
import { recordAuditLog, requireAdmin } from '../../middleware/auth.js';
import { getAIProviderStatus } from '../../ai/aiGateway.js';

export async function adminRoutes(app: FastifyInstance): Promise<void> {
  // EVERY route in this module enforces DB-verified admin role
  app.get('/api/v1/admin/overview', { preHandler: [requireAdmin] }, async () => {
    const [users, subs, ai, errors, tickets, abuse] = await Promise.all([
      query<{ total: string; active: string; new_7d: string; businesses: string }>(
        `SELECT
           (SELECT COUNT(*) FROM users)::text AS total,
           (SELECT COUNT(*) FROM users WHERE is_active = TRUE)::text AS active,
           (SELECT COUNT(*) FROM users WHERE created_at >= NOW() - INTERVAL '7 days')::text AS new_7d,
           (SELECT COUNT(*) FROM businesses)::text AS businesses`,
      ),
      query<{ plan_code: string; count: string }>(
        `SELECT plan_code, COUNT(*)::text AS count FROM subscriptions GROUP BY plan_code ORDER BY plan_code`,
      ),
      query<{
        requests_30d: string;
        errors_30d: string;
        fallbacks_30d: string;
        cache_hits_30d: string;
        cost_30d_usd: string;
        cost_today_usd: string;
      }>(
        `SELECT
           COUNT(*)::text AS requests_30d,
           COUNT(*) FILTER (WHERE status = 'error')::text AS errors_30d,
           COUNT(*) FILTER (WHERE status = 'fallback')::text AS fallbacks_30d,
           COUNT(*) FILTER (WHERE status = 'cache_hit')::text AS cache_hits_30d,
           COALESCE(SUM(estimated_cost_usd), 0)::text AS cost_30d_usd,
           COALESCE(SUM(estimated_cost_usd) FILTER (WHERE created_at >= CURRENT_DATE), 0)::text AS cost_today_usd
         FROM ai_usage_logs WHERE created_at >= NOW() - INTERVAL '30 days'`,
      ),
      query(
        `SELECT id, business_id, module, provider, status, error_code, latency_ms, created_at
         FROM ai_usage_logs
         WHERE status IN ('error', 'blocked_quota', 'blocked_budget')
         ORDER BY created_at DESC LIMIT 25`,
      ),
      query<{ open_count: string }>(
        `SELECT COUNT(*)::text AS open_count FROM support_tickets WHERE status IN ('open', 'in_progress')`,
      ),
      // Simple abuse detection: businesses with high AI error/quota blocks in last 24h
      query(
        `SELECT b.id, b.name, COUNT(*)::int AS hits_24h,
                COUNT(*) FILTER (WHERE l.status IN ('blocked_quota', 'blocked_budget'))::int AS blocked_24h
         FROM ai_usage_logs l
         JOIN businesses b ON b.id = l.business_id
         WHERE l.created_at >= NOW() - INTERVAL '24 hours'
         GROUP BY b.id, b.name
         HAVING COUNT(*) >= 30 OR COUNT(*) FILTER (WHERE l.status = 'blocked_quota') >= 5
         ORDER BY hits_24h DESC LIMIT 15`,
      ),
    ]);

    return {
      users: {
        total: Number(users.rows[0].total),
        active: Number(users.rows[0].active),
        newLast7Days: Number(users.rows[0].new_7d),
        businesses: Number(users.rows[0].businesses),
      },
      subscriptionsByPlan: subs.rows.map((r) => ({ planCode: r.plan_code, count: Number(r.count) })),
      aiStats: {
        requests30d: Number(ai.rows[0].requests_30d),
        errors30d: Number(ai.rows[0].errors_30d),
        fallbacks30d: Number(ai.rows[0].fallbacks_30d),
        cacheHits30d: Number(ai.rows[0].cache_hits_30d),
        cost30dUsd: Number(ai.rows[0].cost_30d_usd),
        costTodayUsd: Number(ai.rows[0].cost_today_usd),
        providers: getAIProviderStatus(),
      },
      openSupportTickets: Number(tickets.rows[0].open_count),
      recentErrors: errors.rows,
      abuseSignals: abuse.rows,
    };
  });

  app.get('/api/v1/admin/users', { preHandler: [requireAdmin] }, async (request) => {
    const q = z.object({ search: z.string().trim().max(100).optional() }).parse(request.query);
    const params: unknown[] = [];
    let filter = '';
    if (q.search) {
      params.push(`%${q.search.toLowerCase()}%`);
      filter = `WHERE LOWER(u.email) LIKE $1 OR LOWER(u.full_name) LIKE $1 OR LOWER(COALESCE(b.name, '')) LIKE $1`;
    }
    const res = await query(
      `SELECT u.id, u.email, u.full_name, u.role, u.is_active, u.preferred_language, u.created_at, u.last_login_at,
              b.id AS business_id, b.name AS business_name, b.category AS business_category, s.plan_code
       FROM users u
       LEFT JOIN businesses b ON b.owner_id = u.id
       LEFT JOIN subscriptions s ON s.business_id = b.id
       ${filter}
       ORDER BY u.created_at DESC LIMIT 100`,
      params,
    );
    return { users: res.rows };
  });

  app.patch('/api/v1/admin/users/:id', { preHandler: [requireAdmin] }, async (request) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const body = z.object({ isActive: z.boolean() }).parse(request.body);
    if (id === request.auth!.userId && !body.isActive) {
      throw Errors.badRequest('Administrators cannot suspend their own account.');
    }
    const res = await query(
      'UPDATE users SET is_active = $2, updated_at = NOW() WHERE id = $1 RETURNING id, email, is_active',
      [id, body.isActive],
    );
    if (!res.rows[0]) throw Errors.notFound('User not found.');
    if (!body.isActive) {
      await query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1', [id]);
    }
    await recordAuditLog({
      actorUserId: request.auth!.userId,
      action: body.isActive ? 'admin.user_activate' : 'admin.user_suspend',
      targetType: 'user',
      targetId: id,
      ip: request.ip,
    });
    return { user: res.rows[0] };
  });

  app.get('/api/v1/admin/plans', { preHandler: [requireAdmin] }, async () => {
    const res = await query('SELECT * FROM subscription_plans ORDER BY sort_order ASC');
    return { plans: res.rows };
  });

  app.patch('/api/v1/admin/plans/:code', { preHandler: [requireAdmin] }, async (request) => {
    const { code } = z.object({ code: z.enum(['FREE', 'STARTER', 'PRO', 'BUSINESS']) }).parse(request.params);
    const body = z
      .object({
        displayName: z.string().min(2).max(40).optional(),
        description: z.string().max(300).optional(),
        priceInrPaise: z.number().int().min(0).max(50_000_000).optional(),
        isActive: z.boolean().optional(),
        limits: z.record(z.union([z.number(), z.boolean()])).optional(),
      })
      .parse(request.body);

    const res = await query(
      `UPDATE subscription_plans SET
         display_name = COALESCE($2, display_name),
         description = COALESCE($3, description),
         price_inr_paise = COALESCE($4, price_inr_paise),
         is_active = COALESCE($5, is_active),
         limits_json = COALESCE($6::jsonb, limits_json),
         updated_at = NOW()
       WHERE code = $1 RETURNING *`,
      [
        code,
        body.displayName ?? null,
        body.description ?? null,
        body.priceInrPaise ?? null,
        body.isActive ?? null,
        body.limits ? JSON.stringify(body.limits) : null,
      ],
    );
    await recordAuditLog({
      actorUserId: request.auth!.userId,
      action: 'admin.plan_update',
      targetType: 'subscription_plan',
      targetId: code,
      metadata: body,
      ip: request.ip,
    });
    return { plan: res.rows[0] };
  });

  app.get('/api/v1/admin/feature-flags', { preHandler: [requireAdmin] }, async () => {
    const res = await query('SELECT * FROM feature_flags ORDER BY key ASC');
    return { flags: res.rows };
  });

  app.patch('/api/v1/admin/feature-flags/:key', { preHandler: [requireAdmin] }, async (request) => {
    const { key } = z.object({ key: z.string().min(2).max(80) }).parse(request.params);
    const body = z.object({ enabled: z.boolean() }).parse(request.body);
    const res = await query(
      'UPDATE feature_flags SET enabled = $2, updated_at = NOW() WHERE key = $1 RETURNING *',
      [key, body.enabled],
    );
    if (!res.rows[0]) throw Errors.notFound('Feature flag not found.');
    await recordAuditLog({
      actorUserId: request.auth!.userId,
      action: 'admin.flag_update',
      targetType: 'feature_flag',
      targetId: key,
      metadata: { enabled: body.enabled },
      ip: request.ip,
    });
    return { flag: res.rows[0] };
  });

  app.get('/api/v1/admin/tickets', { preHandler: [requireAdmin] }, async () => {
    const res = await query(
      `SELECT t.*, u.email AS user_email, b.name AS business_name
       FROM support_tickets t
       LEFT JOIN users u ON u.id = t.user_id
       LEFT JOIN businesses b ON b.id = t.business_id
       ORDER BY t.created_at DESC LIMIT 100`,
    );
    return { tickets: res.rows };
  });

  app.patch('/api/v1/admin/tickets/:id', { preHandler: [requireAdmin] }, async (request) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const body = z
      .object({
        status: z.enum(['open', 'in_progress', 'resolved', 'closed']).optional(),
        adminNotes: z.string().max(2000).optional(),
      })
      .parse(request.body);
    const res = await query(
      `UPDATE support_tickets SET
         status = COALESCE($2, status),
         admin_notes = COALESCE($3, admin_notes),
         updated_at = NOW()
       WHERE id = $1 RETURNING *`,
      [id, body.status ?? null, body.adminNotes ?? null],
    );
    if (!res.rows[0]) throw Errors.notFound('Ticket not found.');
    return { ticket: res.rows[0] };
  });

  app.get('/api/v1/admin/audit-logs', { preHandler: [requireAdmin] }, async () => {
    const res = await query(
      `SELECT a.*, u.email AS actor_email
       FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id
       ORDER BY a.created_at DESC LIMIT 100`,
    );
    return { logs: res.rows };
  });
}
