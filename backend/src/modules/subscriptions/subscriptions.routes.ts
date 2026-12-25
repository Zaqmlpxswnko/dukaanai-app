import type { FastifyInstance } from 'fastify';
import { createSign } from 'node:crypto';
import { z } from 'zod';
import { getEnv } from '../../config/env.js';
import { query, withTransaction } from '../../db/pool.js';
import { Errors } from '../../utils/errors.js';
import { sha256Hex } from '../../utils/crypto.js';
import { recordAuditLog, requireBusiness, trackEvent } from '../../middleware/auth.js';
import { getBusinessEntitlement } from './entitlements.js';

interface GoogleVerificationResult {
  valid: boolean;
  expiryTimeMillis: number;
  orderId?: string;
  autoRenewing: boolean;
  source: 'google_play' | 'mock_sandbox';
}

async function getGooglePlayAccessToken(serviceAccountJson: string): Promise<string> {
  const sa = JSON.parse(serviceAccountJson) as { client_email: string; private_key: string; token_uri?: string };
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const claims = Buffer.from(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/androidpublisher',
      aud: sa.token_uri || 'https://oauth2.googleapis.com/token',
      exp: now + 3600,
      iat: now,
    }),
  ).toString('base64url');
  const signer = createSign('RSA-SHA256');
  signer.update(`${header}.${claims}`);
  const sig = signer.sign(sa.private_key, 'base64url');

  const res = await fetch(sa.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${header}.${claims}.${sig}`,
    }),
  });
  if (!res.ok) throw Errors.serviceUnavailable('Failed to authenticate with Google Play Billing API.');
  const json = (await res.json()) as { access_token: string };
  return json.access_token;
}

async function verifyGooglePlaySubscription(productId: string, purchaseToken: string): Promise<GoogleVerificationResult> {
  const env = getEnv();
  if (env.PLAY_BILLING_MODE === 'mock_sandbox') {
    if (env.NODE_ENV === 'production') {
      throw Errors.forbidden('Sandbox billing verification is disabled in production.');
    }
    if (!purchaseToken.startsWith('sandbox_valid_')) {
      return { valid: false, expiryTimeMillis: 0, autoRenewing: false, source: 'mock_sandbox' };
    }
    return {
      valid: true,
      expiryTimeMillis: Date.now() + 30 * 86400 * 1000,
      orderId: `GPA.SANDBOX-${sha256Hex(purchaseToken).slice(0, 12).toUpperCase()}`,
      autoRenewing: true,
      source: 'mock_sandbox',
    };
  }

  if (!env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON) {
    throw Errors.serviceUnavailable('Google Play Billing verification is not configured on this server.');
  }

  const accessToken = await getGooglePlayAccessToken(env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON);
  const url = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(
    env.GOOGLE_PLAY_PACKAGE_NAME,
  )}/purchases/subscriptionsv2/tokens/${encodeURIComponent(purchaseToken)}`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    return { valid: false, expiryTimeMillis: 0, autoRenewing: false, source: 'google_play' };
  }
  const data = (await res.json()) as {
    subscriptionState?: string;
    latestOrderId?: string;
    lineItems?: Array<{ productId?: string; expiryTime?: string; autoRenewingPlan?: { autoRenewEnabled?: boolean } }>;
  };

  const line = data.lineItems?.find((li) => li.productId === productId) ?? data.lineItems?.[0];
  const expiryMs = line?.expiryTime ? Date.parse(line.expiryTime) : 0;
  const active =
    data.subscriptionState === 'SUBSCRIPTION_STATE_ACTIVE' ||
    data.subscriptionState === 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD';

  return {
    valid: Boolean(active && expiryMs > Date.now()),
    expiryTimeMillis: expiryMs,
    orderId: data.latestOrderId,
    autoRenewing: Boolean(line?.autoRenewingPlan?.autoRenewEnabled),
    source: 'google_play',
  };
}

export async function subscriptionsRoutes(app: FastifyInstance): Promise<void> {
  // Public configurable plans endpoint — NEVER hardcode prices in client apps
  app.get('/api/v1/subscriptions/plans', async () => {
    const res = await query(
      `SELECT code, display_name, description, price_inr_paise, currency, billing_period,
              play_product_id, play_base_plan_id, limits_json, highlights_json
       FROM subscription_plans
       WHERE is_active = TRUE
       ORDER BY sort_order ASC`,
    );
    return {
      billingMode: getEnv().PLAY_BILLING_MODE,
      disclosure: 'Subscriptions renew automatically via Google Play until cancelled. Review final price in Google Play before confirming.',
      plans: res.rows,
    };
  });

  app.get('/api/v1/subscriptions/current', { preHandler: [requireBusiness] }, async (request) => {
    const entitlement = await getBusinessEntitlement(request.auth!.businessId!);
    const history = await query(
      `SELECT id, plan_code, source, external_order_id, amount_inr_paise, status, created_at
       FROM billing_transactions
       WHERE business_id = $1
       ORDER BY created_at DESC LIMIT 20`,
      [request.auth!.businessId],
    );
    return { entitlement, transactions: history.rows };
  });

  // Authoritative backend purchase verification (prevents client-side entitlement spoofing)
  app.post('/api/v1/subscriptions/verify-google-play', { preHandler: [requireBusiness] }, async (request) => {
    const body = z
      .object({
        planCode: z.enum(['STARTER', 'PRO', 'BUSINESS']),
        productId: z.string().min(3).max(120),
        purchaseToken: z.string().min(10).max(500),
      })
      .parse(request.body);

    const auth = request.auth!;
    if (auth.memberRole !== 'owner') {
      throw Errors.forbidden('Only the business owner can manage subscriptions.');
    }

    const planRes = await query<{
      code: 'STARTER' | 'PRO' | 'BUSINESS';
      play_product_id: string | null;
      price_inr_paise: number | null;
    }>('SELECT code, play_product_id, price_inr_paise FROM subscription_plans WHERE code = $1 AND is_active = TRUE', [
      body.planCode,
    ]);
    const plan = planRes.rows[0];
    if (!plan) throw Errors.badRequest('Selected plan is unavailable.');
    if (plan.play_product_id && plan.play_product_id !== body.productId) {
      throw Errors.badRequest('Product ID does not match the selected subscription plan.');
    }

    // Prevent reusing someone else's purchase token
    const tokenOwner = await query<{ business_id: string }>(
      'SELECT business_id FROM subscriptions WHERE play_purchase_token = $1',
      [body.purchaseToken],
    );
    if (tokenOwner.rows[0] && tokenOwner.rows[0].business_id !== auth.businessId) {
      throw Errors.conflict('This purchase token is already linked to another business account.');
    }

    const verified = await verifyGooglePlaySubscription(body.productId, body.purchaseToken);
    if (!verified.valid) {
      await query(
        `INSERT INTO billing_transactions (business_id, plan_code, source, external_token_hash, status)
         VALUES ($1, $2, $3, $4, 'rejected')`,
        [auth.businessId, body.planCode, verified.source, sha256Hex(body.purchaseToken)],
      );
      throw Errors.forbidden('Purchase could not be verified with Google Play.');
    }

    await withTransaction(async (client) => {
      await client.query(
        `UPDATE subscriptions SET
           plan_code = $2,
           status = 'active',
           source = $3,
           play_purchase_token = $4,
           play_order_id = $5,
           current_period_start = NOW(),
           current_period_end = to_timestamp($6 / 1000.0),
           auto_renew = $7,
           updated_at = NOW()
         WHERE business_id = $1`,
        [
          auth.businessId,
          body.planCode,
          verified.source,
          body.purchaseToken,
          verified.orderId ?? null,
          verified.expiryTimeMillis,
          verified.autoRenewing,
        ],
      );
      await client.query(
        `INSERT INTO billing_transactions (
           business_id, plan_code, source, external_token_hash, external_order_id, amount_inr_paise, status
         ) VALUES ($1,$2,$3,$4,$5,$6,'verified')`,
        [
          auth.businessId,
          body.planCode,
          verified.source,
          sha256Hex(body.purchaseToken),
          verified.orderId ?? null,
          plan.price_inr_paise,
        ],
      );
    });

    await recordAuditLog({
      actorUserId: auth.userId,
      businessId: auth.businessId,
      action: 'subscription.verified',
      metadata: { planCode: body.planCode, source: verified.source },
      ip: request.ip,
    });
    await trackEvent({ businessId: auth.businessId, userId: auth.userId, eventName: 'subscription_activated', properties: { plan: body.planCode } });

    return {
      ok: true,
      entitlement: await getBusinessEntitlement(auth.businessId!),
    };
  });

  // Real-Time Developer Notifications (RTDN) webhook scaffold with shared token verification
  app.post('/api/v1/subscriptions/rtdn', async (request, reply) => {
    const env = getEnv();
    const token = request.headers['x-rtdn-token'];
    if (!env.GOOGLE_PLAY_RTDN_VERIFICATION_TOKEN || token !== env.GOOGLE_PLAY_RTDN_VERIFICATION_TOKEN) {
      throw Errors.unauthorized('Invalid RTDN webhook token.');
    }
    const payload = z
      .object({
        purchaseToken: z.string().optional(),
        notificationType: z.number().optional(),
      })
      .passthrough()
      .parse(request.body ?? {});

    if (payload.purchaseToken && [3, 12, 13].includes(payload.notificationType ?? 0)) {
      // 3=CANCELED, 12=REVOKED, 13=EXPIRED
      const nextStatus = payload.notificationType === 3 ? 'cancelled' : 'expired';
      await query(
        `UPDATE subscriptions
         SET status = $2,
             plan_code = CASE WHEN $2 = 'expired' THEN 'FREE' ELSE plan_code END,
             auto_renew = FALSE,
             updated_at = NOW()
         WHERE play_purchase_token = $1`,
        [payload.purchaseToken, nextStatus],
      );
    }

    return reply.code(200).send({ received: true });
  });
}
