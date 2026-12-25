import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query } from '../../db/pool.js';
import { requireBusiness } from '../../middleware/auth.js';
import { getBusinessEntitlement } from '../subscriptions/entitlements.js';

export async function dashboardRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/v1/dashboard', { preHandler: [requireBusiness] }, async (request) => {
    const businessId = request.auth!.businessId!;

    const [metricsRes, trendRes, recentCustomersRes, popularProductsRes, recentMarketingRes, recentPostersRes, bizRes, entitlement] =
      await Promise.all([
        query<{
          total_orders: string;
          pending_orders: string;
          recorded_sales_paise: string;
          pending_payment_paise: string;
          total_customers: string;
          total_products: string;
          has_demo_data: boolean;
        }>(
          `SELECT
             (SELECT COUNT(*) FROM orders WHERE business_id = $1 AND status <> 'cancelled')::text AS total_orders,
             (SELECT COUNT(*) FROM orders WHERE business_id = $1 AND status IN ('pending','confirmed','packed'))::text AS pending_orders,
             (SELECT COALESCE(SUM(total_paise), 0) FROM orders WHERE business_id = $1 AND status <> 'cancelled')::text AS recorded_sales_paise,
             (SELECT COALESCE(SUM(GREATEST(total_paise - paid_paise, 0)), 0) FROM orders WHERE business_id = $1 AND status <> 'cancelled')::text AS pending_payment_paise,
             (SELECT COUNT(*) FROM customers WHERE business_id = $1)::text AS total_customers,
             (SELECT COUNT(*) FROM products WHERE business_id = $1)::text AS total_products,
             (SELECT EXISTS(SELECT 1 FROM orders WHERE business_id = $1 AND is_demo = TRUE)) AS has_demo_data`,
          [businessId],
        ),
        query<{ day: string; orders_count: string; sales_paise: string }>(
          `SELECT to_char(d::date, 'YYYY-MM-DD') AS day,
                  COUNT(o.id)::text AS orders_count,
                  COALESCE(SUM(o.total_paise), 0)::text AS sales_paise
           FROM generate_series(CURRENT_DATE - INTERVAL '13 days', CURRENT_DATE, INTERVAL '1 day') AS d
           LEFT JOIN orders o
             ON o.business_id = $1
            AND o.status <> 'cancelled'
            AND o.created_at::date = d::date
           GROUP BY d::date
           ORDER BY d::date ASC`,
          [businessId],
        ),
        query(
          `SELECT id, name, phone, created_at FROM customers
           WHERE business_id = $1 ORDER BY created_at DESC LIMIT 5`,
          [businessId],
        ),
        query<{ product_name: string; total_qty: string; revenue_paise: string }>(
          `SELECT oi.product_name,
                  SUM(oi.quantity)::text AS total_qty,
                  SUM(oi.line_total_paise)::text AS revenue_paise
           FROM order_items oi
           JOIN orders o ON o.id = oi.order_id
           WHERE o.business_id = $1 AND o.status <> 'cancelled'
           GROUP BY oi.product_name
           ORDER BY SUM(oi.line_total_paise) DESC
           LIMIT 5`,
          [businessId],
        ),
        query(
          `SELECT id, type, language, provider, is_fallback, created_at
           FROM marketing_generations
           WHERE business_id = $1 ORDER BY created_at DESC LIMIT 5`,
          [businessId],
        ),
        query(
          `SELECT id, product_name, template_id, image_url, language, created_at
           FROM posters
           WHERE business_id = $1 ORDER BY created_at DESC LIMIT 4`,
          [businessId],
        ),
        query(
          `SELECT id, name, slug, category, default_language, brand_color, logo_url, referral_code, is_demo
           FROM businesses WHERE id = $1`,
          [businessId],
        ),
        getBusinessEntitlement(businessId),
      ]);

    const m = metricsRes.rows[0];
    return {
      disclaimer:
        'Recorded sales and order summaries reflect information entered by you in DukaanAI and are not independently verified.',
      containsDemoData: Boolean(m.has_demo_data || bizRes.rows[0]?.is_demo),
      business: bizRes.rows[0],
      metrics: {
        totalOrders: Number(m.total_orders),
        pendingOrders: Number(m.pending_orders),
        recordedSalesPaise: Number(m.recorded_sales_paise),
        pendingPaymentPaise: Number(m.pending_payment_paise),
        totalCustomers: Number(m.total_customers),
        totalProducts: Number(m.total_products),
      },
      salesTrend: trendRes.rows.map((r) => ({
        day: r.day,
        ordersCount: Number(r.orders_count),
        salesPaise: Number(r.sales_paise),
      })),
      recentCustomers: recentCustomersRes.rows,
      popularProducts: popularProductsRes.rows.map((p) => ({
        productName: p.product_name,
        totalQty: Number(p.total_qty),
        revenuePaise: Number(p.revenue_paise),
      })),
      recentMarketingActivity: [
        ...recentMarketingRes.rows.map((g) => ({
          id: g.id,
          kind: 'marketing_text',
          label: String(g.type).replace(/_/g, ' '),
          language: g.language,
          createdAt: g.created_at,
        })),
        ...recentPostersRes.rows.map((p) => ({
          id: p.id,
          kind: 'poster',
          label: `Poster: ${p.product_name}`,
          language: p.language,
          imageUrl: p.image_url,
          createdAt: p.created_at,
        })),
      ]
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 6),
      entitlement: {
        planCode: entitlement.planCode,
        planDisplayName: entitlement.planDisplayName,
        usage: entitlement.usage,
        limits: entitlement.limits,
        bonusPosterCredits: entitlement.bonusPosterCredits,
        bonusAiTextCredits: entitlement.bonusAiTextCredits,
      },
    };
  });

  app.get('/api/v1/analytics', { preHandler: [requireBusiness] }, async (request) => {
    const q = z
      .object({
        days: z.coerce.number().int().refine((v) => [7, 30, 90].includes(v)).default(30),
      })
      .parse(request.query);
    const businessId = request.auth!.businessId!;
    const ent = await getBusinessEntitlement(businessId);
    const effectiveDays = ent.limits.advanced_analytics ? q.days : 7;

    const [daily, paymentBreakdown, statusBreakdown, catalogueStats, referralStats] = await Promise.all([
      query<{ day: string; orders_count: string; sales_paise: string }>(
        `SELECT to_char(d::date, 'YYYY-MM-DD') AS day,
                COUNT(o.id)::text AS orders_count,
                COALESCE(SUM(o.total_paise), 0)::text AS sales_paise
         FROM generate_series(CURRENT_DATE - ($2::int - 1) * INTERVAL '1 day', CURRENT_DATE, INTERVAL '1 day') AS d
         LEFT JOIN orders o
           ON o.business_id = $1 AND o.status <> 'cancelled' AND o.created_at::date = d::date
         GROUP BY d::date ORDER BY d::date ASC`,
        [businessId, effectiveDays],
      ),
      query<{ payment_status: string; count: string; amount_paise: string }>(
        `SELECT payment_status, COUNT(*)::text AS count, COALESCE(SUM(total_paise), 0)::text AS amount_paise
         FROM orders WHERE business_id = $1 AND status <> 'cancelled'
         GROUP BY payment_status`,
        [businessId],
      ),
      query<{ status: string; count: string }>(
        `SELECT status, COUNT(*)::text AS count FROM orders WHERE business_id = $1 GROUP BY status`,
        [businessId],
      ),
      query<{ total_views: string; total_shares: string }>(
        `SELECT COALESCE(SUM(view_count), 0)::text AS total_views, COALESCE(SUM(share_count), 0)::text AS total_shares
         FROM catalogues WHERE business_id = $1`,
        [businessId],
      ),
      query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM referrals WHERE referrer_business_id = $1`,
        [businessId],
      ),
    ]);

    return {
      disclaimer:
        'Analytics reflect data recorded by you in DukaanAI and are not independently audited financial statements.',
      requestedDays: q.days,
      effectiveDays,
      advancedUnlocked: ent.limits.advanced_analytics,
      daily: daily.rows.map((r) => ({
        day: r.day,
        ordersCount: Number(r.orders_count),
        salesPaise: Number(r.sales_paise),
      })),
      paymentBreakdown: paymentBreakdown.rows.map((r) => ({
        paymentStatus: r.payment_status,
        count: Number(r.count),
        amountPaise: Number(r.amount_paise),
      })),
      statusBreakdown: statusBreakdown.rows.map((r) => ({
        status: r.status,
        count: Number(r.count),
      })),
      catalogueStats: {
        totalViews: Number(catalogueStats.rows[0]?.total_views ?? 0),
        totalShares: Number(catalogueStats.rows[0]?.total_shares ?? 0),
      },
      referralCount: Number(referralStats.rows[0]?.count ?? 0),
    };
  });
}
