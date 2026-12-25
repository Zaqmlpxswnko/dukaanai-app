import { query, withTransaction } from '../../db/pool.js';
import { Errors } from '../../utils/errors.js';

export interface PlanLimits {
  monthly_poster_limit: number;
  monthly_ai_text_limit: number;
  max_catalogues: number;
  max_products: number;
  max_staff: number;
  watermark_required: boolean;
  premium_templates: boolean;
  advanced_analytics: boolean;
  pdf_export: boolean;
  custom_branding: boolean;
}

export interface BusinessEntitlement {
  businessId: string;
  planCode: 'FREE' | 'STARTER' | 'PRO' | 'BUSINESS';
  planDisplayName: string;
  status: string;
  source: string;
  currentPeriodEnd: string | null;
  autoRenew: boolean;
  limits: PlanLimits;
  bonusPosterCredits: number;
  bonusAiTextCredits: number;
  usage: {
    postersThisMonth: number;
    aiTextsThisMonth: number;
    cataloguesCount: number;
    productsCount: number;
    staffCount: number;
  };
}

export async function getBusinessEntitlement(businessId: string): Promise<BusinessEntitlement> {
  const subRes = await query<{
    plan_code: 'FREE' | 'STARTER' | 'PRO' | 'BUSINESS';
    display_name: string;
    status: string;
    source: string;
    current_period_end: Date | null;
    auto_renew: boolean;
    bonus_poster_credits: number;
    bonus_ai_text_credits: number;
    limits_json: PlanLimits;
  }>(
    `SELECT s.plan_code, p.display_name, s.status, s.source, s.current_period_end,
            s.auto_renew, s.bonus_poster_credits, s.bonus_ai_text_credits, p.limits_json
     FROM subscriptions s
     JOIN subscription_plans p ON p.code = s.plan_code
     WHERE s.business_id = $1`,
    [businessId],
  );

  let row = subRes.rows[0];
  if (!row) {
    // Auto-provision FREE plan safely if missing
    await query(
      `INSERT INTO subscriptions (business_id, plan_code, status, source)
       VALUES ($1, 'FREE', 'active', 'free_default')
       ON CONFLICT (business_id) DO NOTHING`,
      [businessId],
    );
    return getBusinessEntitlement(businessId);
  }

  // Enforce expiration downgrade server-side
  const isExpiredPaid =
    row.plan_code !== 'FREE' &&
    row.current_period_end !== null &&
    row.current_period_end.getTime() < Date.now() &&
    row.status !== 'grace_period';

  if (isExpiredPaid) {
    const freePlan = await query<{ display_name: string; limits_json: PlanLimits }>(
      `SELECT display_name, limits_json FROM subscription_plans WHERE code = 'FREE'`,
    );
    await query(
      `UPDATE subscriptions SET plan_code = 'FREE', status = 'active', auto_renew = FALSE, updated_at = NOW()
       WHERE business_id = $1`,
      [businessId],
    );
    row = {
      ...row,
      plan_code: 'FREE',
      display_name: freePlan.rows[0].display_name,
      status: 'active',
      auto_renew: false,
      limits_json: freePlan.rows[0].limits_json,
    };
  }

  const [posterCount, aiTextCount, catCount, prodCount, staffCount] = await Promise.all([
    query<{ c: string }>(
      `SELECT COUNT(*)::text AS c FROM posters
       WHERE business_id = $1 AND created_at >= date_trunc('month', NOW())`,
      [businessId],
    ),
    query<{ c: string }>(
      `SELECT COUNT(*)::text AS c FROM marketing_generations
       WHERE business_id = $1 AND created_at >= date_trunc('month', NOW())`,
      [businessId],
    ),
    query<{ c: string }>(`SELECT COUNT(*)::text AS c FROM catalogues WHERE business_id = $1`, [businessId]),
    query<{ c: string }>(`SELECT COUNT(*)::text AS c FROM products WHERE business_id = $1`, [businessId]),
    query<{ c: string }>(
      `SELECT COUNT(*)::text AS c FROM business_members WHERE business_id = $1 AND status IN ('active', 'invited')`,
      [businessId],
    ),
  ]);

  return {
    businessId,
    planCode: row.plan_code,
    planDisplayName: row.display_name,
    status: row.status,
    source: row.source,
    currentPeriodEnd: row.current_period_end ? row.current_period_end.toISOString() : null,
    autoRenew: row.auto_renew,
    limits: row.limits_json,
    bonusPosterCredits: row.bonus_poster_credits,
    bonusAiTextCredits: row.bonus_ai_text_credits,
    usage: {
      postersThisMonth: Number(posterCount.rows[0]?.c ?? 0),
      aiTextsThisMonth: Number(aiTextCount.rows[0]?.c ?? 0),
      cataloguesCount: Number(catCount.rows[0]?.c ?? 0),
      productsCount: Number(prodCount.rows[0]?.c ?? 0),
      staffCount: Number(staffCount.rows[0]?.c ?? 0),
    },
  };
}

/**
 * Checks poster quota; consumes 1 bonus credit atomically if monthly limit is already reached.
 */
export async function reservePosterQuota(businessId: string): Promise<{ entitlement: BusinessEntitlement; usedBonusCredit: boolean }> {
  const ent = await getBusinessEntitlement(businessId);
  if (ent.usage.postersThisMonth < ent.limits.monthly_poster_limit) {
    return { entitlement: ent, usedBonusCredit: false };
  }
  const decremented = await withTransaction(async (client) => {
    const res = await client.query(
      `UPDATE subscriptions
       SET bonus_poster_credits = bonus_poster_credits - 1, updated_at = NOW()
       WHERE business_id = $1 AND bonus_poster_credits > 0
       RETURNING bonus_poster_credits`,
      [businessId],
    );
    return (res.rowCount ?? 0) > 0;
  });
  if (decremented) {
    return { entitlement: ent, usedBonusCredit: true };
  }
  throw Errors.quotaExceeded(
    `Monthly poster limit (${ent.limits.monthly_poster_limit}) reached on your ${ent.planDisplayName} plan. Upgrade or invite friends for bonus credits.`,
    { planCode: ent.planCode, limit: ent.limits.monthly_poster_limit, used: ent.usage.postersThisMonth },
  );
}

export async function refundPosterBonusCredit(businessId: string): Promise<void> {
  await query(
    `UPDATE subscriptions SET bonus_poster_credits = bonus_poster_credits + 1, updated_at = NOW() WHERE business_id = $1`,
    [businessId],
  ).catch(() => {});
}

export async function reserveAiTextQuota(businessId: string): Promise<{ entitlement: BusinessEntitlement; usedBonusCredit: boolean }> {
  const ent = await getBusinessEntitlement(businessId);
  if (ent.usage.aiTextsThisMonth < ent.limits.monthly_ai_text_limit) {
    return { entitlement: ent, usedBonusCredit: false };
  }
  const decremented = await query(
    `UPDATE subscriptions
     SET bonus_ai_text_credits = bonus_ai_text_credits - 1, updated_at = NOW()
     WHERE business_id = $1 AND bonus_ai_text_credits > 0
     RETURNING bonus_ai_text_credits`,
    [businessId],
  );
  if ((decremented.rowCount ?? 0) > 0) {
    return { entitlement: ent, usedBonusCredit: true };
  }
  throw Errors.quotaExceeded(
    `Monthly AI generation limit (${ent.limits.monthly_ai_text_limit}) reached on your ${ent.planDisplayName} plan.`,
    { planCode: ent.planCode, limit: ent.limits.monthly_ai_text_limit, used: ent.usage.aiTextsThisMonth },
  );
}

export async function refundAiTextBonusCredit(businessId: string): Promise<void> {
  await query(
    `UPDATE subscriptions SET bonus_ai_text_credits = bonus_ai_text_credits + 1, updated_at = NOW() WHERE business_id = $1`,
    [businessId],
  ).catch(() => {});
}
