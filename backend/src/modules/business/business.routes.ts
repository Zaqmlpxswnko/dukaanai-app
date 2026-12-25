import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { getEnv } from '../../config/env.js';
import { query, withTransaction } from '../../db/pool.js';
import { Errors } from '../../utils/errors.js';
import { generateReferralCode, generateSlug } from '../../utils/crypto.js';
import { isFeatureEnabled, recordAuditLog, requireAuth, requireBusiness, trackEvent } from '../../middleware/auth.js';
import { getStorage, sanitizeUploadedImage } from '../../storage/storageProvider.js';
import { getBusinessEntitlement } from '../subscriptions/entitlements.js';

const categories = [
  'kirana', 'clothing', 'electronics', 'bakery', 'restaurant',
  'beauty', 'home_business', 'instagram_seller', 'independent', 'other',
] as const;

const createBusinessSchema = z.object({
  name: z.string().trim().min(2).max(120),
  category: z.enum(categories),
  description: z.string().trim().max(500).optional().default(''),
  phone: z.string().trim().max(24).optional().nullable(),
  whatsapp: z.string().trim().max(24).optional().nullable(),
  city: z.string().trim().max(80).optional().nullable(),
  state: z.string().trim().max(80).optional().nullable(),
  address: z.string().trim().max(250).optional().nullable(),
  brandColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional().default('#0F6A51'),
  defaultLanguage: z.enum(['en', 'hi', 'ur']).optional().default('en'),
  referralCode: z.string().trim().max(20).optional().nullable(),
});

const updateBusinessSchema = createBusinessSchema.omit({ referralCode: true }).partial().extend({
  logoUrl: z.string().max(500).optional().nullable(),
});

export async function businessRoutes(app: FastifyInstance): Promise<void> {
  // Create business profile (initial onboarding)
  app.post('/api/v1/business', { preHandler: [requireAuth] }, async (request, reply) => {
    const auth = request.auth!;
    const body = createBusinessSchema.parse(request.body);

    const existing = await query(
      `SELECT business_id FROM business_members WHERE user_id = $1 AND role = 'owner' AND status = 'active' LIMIT 1`,
      [auth.userId],
    );
    if (existing.rowCount && existing.rowCount > 0) {
      throw Errors.conflict('You already have a business profile. Use PATCH /api/v1/business to update it.');
    }

    const env = getEnv();
    const referralsOn = await isFeatureEnabled('referrals_enabled');
    const created = await withTransaction(async (client) => {
      let referredById: string | null = null;
      let cleanRefCode: string | null = null;
      if (referralsOn && body.referralCode) {
        cleanRefCode = body.referralCode.toUpperCase();
        const refRes = await client.query<{ id: string }>(
          'SELECT id FROM businesses WHERE UPPER(referral_code) = $1 LIMIT 1',
          [cleanRefCode],
        );
        if (refRes.rows[0]) {
          referredById = refRes.rows[0].id;
        }
      }

      const slug = generateSlug(body.name);
      const myReferralCode = generateReferralCode(body.name);

      const bizRes = await client.query(
        `INSERT INTO businesses (
          owner_id, name, slug, category, description, phone, whatsapp,
          city, state, address, brand_color, default_language, referral_code, referred_by_business_id
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
        RETURNING *`,
        [
          auth.userId,
          body.name,
          slug,
          body.category,
          body.description,
          body.phone ?? null,
          body.whatsapp ?? body.phone ?? null,
          body.city ?? null,
          body.state ?? null,
          body.address ?? null,
          body.brandColor,
          body.defaultLanguage,
          myReferralCode,
          referredById,
        ],
      );
      const biz = bizRes.rows[0];

      await client.query(
        `INSERT INTO business_members (business_id, user_id, role, status, permissions)
         VALUES ($1, $2, 'owner', 'active', '{"catalogues":true,"orders":true,"customers":true,"marketing":true,"posters":true,"settings":true}'::jsonb)`,
        [biz.id, auth.userId],
      );

      await client.query(
        `INSERT INTO subscriptions (business_id, plan_code, status, source)
         VALUES ($1, 'FREE', 'active', 'free_default')`,
        [biz.id],
      );

      // Transparent referral reward — credits granted only once per verified new business signup
      if (referredById && cleanRefCode) {
        const posterCredits = env.REFERRAL_BONUS_POSTER_CREDITS;
        const aiCredits = env.REFERRAL_BONUS_AI_TEXT_CREDITS;
        await client.query(
          `INSERT INTO referrals (
            referrer_business_id, referred_business_id, referral_code,
            status, reward_poster_credits, reward_ai_text_credits, rewarded_at
          ) VALUES ($1, $2, $3, 'rewarded', $4, $5, NOW())`,
          [referredById, biz.id, cleanRefCode, posterCredits, aiCredits],
        );
        await client.query(
          `UPDATE subscriptions
           SET bonus_poster_credits = bonus_poster_credits + $2,
               bonus_ai_text_credits = bonus_ai_text_credits + $3,
               updated_at = NOW()
           WHERE business_id = $1`,
          [referredById, posterCredits, aiCredits],
        );
      }

      return biz;
    });

    await recordAuditLog({
      actorUserId: auth.userId,
      businessId: created.id,
      action: 'business.create',
      ip: request.ip,
    });
    await trackEvent({
      businessId: created.id,
      userId: auth.userId,
      eventName: 'business_created',
      properties: { category: body.category, language: body.defaultLanguage },
    });

    return reply.code(201).send({ business: created });
  });

  app.get('/api/v1/business', { preHandler: [requireBusiness] }, async (request) => {
    const bizRes = await query('SELECT * FROM businesses WHERE id = $1', [request.auth!.businessId]);
    const entitlement = await getBusinessEntitlement(request.auth!.businessId!);
    return { business: bizRes.rows[0], entitlement };
  });

  app.patch('/api/v1/business', { preHandler: [requireBusiness] }, async (request) => {
    const auth = request.auth!;
    if (auth.memberRole !== 'owner' && !auth.permissions.settings) {
      throw Errors.forbidden('Only the business owner or authorized staff can edit business details.');
    }
    const body = updateBusinessSchema.parse(request.body);
    const updated = await query(
      `UPDATE businesses SET
         name = COALESCE($2, name),
         category = COALESCE($3, category),
         description = COALESCE($4, description),
         phone = COALESCE($5, phone),
         whatsapp = COALESCE($6, whatsapp),
         city = COALESCE($7, city),
         state = COALESCE($8, state),
         address = COALESCE($9, address),
         brand_color = COALESCE($10, brand_color),
         default_language = COALESCE($11, default_language),
         logo_url = COALESCE($12, logo_url),
         updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [
        auth.businessId,
        body.name ?? null,
        body.category ?? null,
        body.description ?? null,
        body.phone === undefined ? null : body.phone,
        body.whatsapp === undefined ? null : body.whatsapp,
        body.city === undefined ? null : body.city,
        body.state === undefined ? null : body.state,
        body.address === undefined ? null : body.address,
        body.brandColor ?? null,
        body.defaultLanguage ?? null,
        body.logoUrl === undefined ? null : body.logoUrl,
      ],
    );
    await recordAuditLog({ actorUserId: auth.userId, businessId: auth.businessId, action: 'business.update', ip: request.ip });
    return { business: updated.rows[0] };
  });

  // Upload validated, EXIF-stripped image (product photos, business logo, poster source images)
  app.post('/api/v1/uploads/image', { preHandler: [requireBusiness] }, async (request, reply) => {
    const env = getEnv();
    const file = await request.file({ limits: { fileSize: env.MAX_UPLOAD_BYTES } });
    if (!file) throw Errors.badRequest('No image file provided. Send multipart field "file".');

    const raw = await file.toBuffer();
    const sanitized = await sanitizeUploadedImage(raw, env.MAX_UPLOAD_BYTES);
    const folder = `biz/${request.auth!.businessId}`;
    const stored = await getStorage().putBuffer(folder, sanitized.ext, sanitized.mime, sanitized.buffer);

    return reply.code(201).send({
      url: stored.url,
      key: stored.key,
      contentType: stored.contentType,
      bytes: stored.bytes,
    });
  });

  // Staff / team management (enforces BUSINESS/plan max_staff entitlement)
  app.get('/api/v1/business/team', { preHandler: [requireBusiness] }, async (request) => {
    const res = await query(
      `SELECT bm.id, bm.user_id, bm.invited_email, bm.role, bm.permissions, bm.status, bm.created_at,
              u.full_name, u.email
       FROM business_members bm
       LEFT JOIN users u ON u.id = bm.user_id
       WHERE bm.business_id = $1
       ORDER BY (bm.role = 'owner') DESC, bm.created_at ASC`,
      [request.auth!.businessId],
    );
    const ent = await getBusinessEntitlement(request.auth!.businessId!);
    return { members: res.rows, maxStaff: ent.limits.max_staff, planCode: ent.planCode };
  });

  app.post('/api/v1/business/team/invite', { preHandler: [requireBusiness] }, async (request, reply) => {
    const auth = request.auth!;
    if (auth.memberRole !== 'owner') {
      throw Errors.forbidden('Only the business owner can invite team members.');
    }
    const body = z
      .object({
        email: z.string().trim().email().transform((s) => s.toLowerCase()),
        permissions: z
          .object({
            catalogues: z.boolean().default(true),
            orders: z.boolean().default(true),
            customers: z.boolean().default(true),
            marketing: z.boolean().default(true),
            posters: z.boolean().default(true),
            settings: z.boolean().default(false),
          })
          .optional(),
      })
      .parse(request.body);

    const ent = await getBusinessEntitlement(auth.businessId!);
    if (ent.usage.staffCount >= ent.limits.max_staff) {
      throw Errors.quotaExceeded(
        `Your ${ent.planDisplayName} plan allows up to ${ent.limits.max_staff} team member(s). Upgrade to Business for multi-staff access.`,
      );
    }

    const userRes = await query<{ id: string }>('SELECT id FROM users WHERE LOWER(email) = $1', [body.email]);
    const targetUserId = userRes.rows[0]?.id ?? null;

    const inserted = await query(
      `INSERT INTO business_members (business_id, user_id, invited_email, role, status, permissions)
       VALUES ($1, $2, $3, 'staff', $4, $5::jsonb)
       RETURNING *`,
      [
        auth.businessId,
        targetUserId,
        body.email,
        targetUserId ? 'active' : 'invited',
        JSON.stringify(
          body.permissions ?? {
            catalogues: true,
            orders: true,
            customers: true,
            marketing: true,
            posters: true,
            settings: false,
          },
        ),
      ],
    );
    await recordAuditLog({
      actorUserId: auth.userId,
      businessId: auth.businessId,
      action: 'business.team_invite',
      targetType: 'business_member',
      targetId: inserted.rows[0].id,
      ip: request.ip,
    });
    return reply.code(201).send({ member: inserted.rows[0] });
  });

  app.delete('/api/v1/business/team/:memberId', { preHandler: [requireBusiness] }, async (request) => {
    const auth = request.auth!;
    if (auth.memberRole !== 'owner') throw Errors.forbidden('Only the business owner can remove staff.');
    const { memberId } = z.object({ memberId: z.string().uuid() }).parse(request.params);
    const res = await query(
      `DELETE FROM business_members WHERE id = $1 AND business_id = $2 AND role = 'staff' RETURNING id`,
      [memberId, auth.businessId],
    );
    if (res.rowCount === 0) throw Errors.notFound('Team member not found or cannot remove owner.');
    return { ok: true };
  });

  // Referrals summary
  app.get('/api/v1/referrals', { preHandler: [requireBusiness] }, async (request) => {
    const env = getEnv();
    const biz = await query<{ referral_code: string }>('SELECT referral_code FROM businesses WHERE id = $1', [
      request.auth!.businessId,
    ]);
    const list = await query(
      `SELECT r.id, r.status, r.reward_poster_credits, r.reward_ai_text_credits, r.created_at, r.rewarded_at,
              b.name AS referred_business_name
       FROM referrals r
       JOIN businesses b ON b.id = r.referred_business_id
       WHERE r.referrer_business_id = $1
       ORDER BY r.created_at DESC
       LIMIT 50`,
      [request.auth!.businessId],
    );
    const ent = await getBusinessEntitlement(request.auth!.businessId!);
    const code = biz.rows[0].referral_code;
    return {
      referralCode: code,
      shareMessage: `Try DukaanAI for your shop — create posters, catalogues & manage orders easily. Use my referral code ${code} during setup and I earn ${env.REFERRAL_BONUS_POSTER_CREDITS} bonus poster credits.`,
      rewardPolicy: {
        posterCreditsPerReferral: env.REFERRAL_BONUS_POSTER_CREDITS,
        aiTextCreditsPerReferral: env.REFERRAL_BONUS_AI_TEXT_CREDITS,
        description: 'Credits are granted only when a new shop completes registration using your code. No hidden conditions.',
      },
      bonusBalance: {
        posterCredits: ent.bonusPosterCredits,
        aiTextCredits: ent.bonusAiTextCredits,
      },
      referrals: list.rows,
    };
  });
}
