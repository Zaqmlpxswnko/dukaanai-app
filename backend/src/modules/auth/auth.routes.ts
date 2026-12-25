import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { getEnv } from '../../config/env.js';
import { query, withTransaction } from '../../db/pool.js';
import { Errors } from '../../utils/errors.js';
import { generateOpaqueToken, hashPassword, sha256Hex, verifyPassword } from '../../utils/crypto.js';
import { isFeatureEnabled, recordAuditLog, requireAuth, signAccessToken, trackEvent } from '../../middleware/auth.js';

const registerSchema = z.object({
  email: z.string().trim().email().max(180).transform((s) => s.toLowerCase()),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(24).optional().nullable(),
  preferredLanguage: z.enum(['en', 'hi', 'ur']).default('en'),
  acceptedPrivacyPolicy: z.literal(true, {
    errorMap: () => ({ message: 'Please accept the Privacy Policy to create an account.' }),
  }),
  deviceLabel: z.string().trim().max(80).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email().max(180).transform((s) => s.toLowerCase()),
  password: z.string().min(1).max(128),
  deviceLabel: z.string().trim().max(80).optional(),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(20).max(200),
  deviceLabel: z.string().trim().max(80).optional(),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8).max(128),
});

function hashRefreshToken(token: string): string {
  return sha256Hex(`${token}:${getEnv().JWT_REFRESH_PEPPER}`);
}

async function issueSessionTokens(userId: string, role: 'user' | 'admin', deviceLabel?: string) {
  const env = getEnv();
  const { token: accessToken, expiresIn } = await signAccessToken({ userId, role });
  const refreshToken = generateOpaqueToken(40);
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86400 * 1000);

  await query(
    `INSERT INTO refresh_tokens (user_id, token_hash, device_label, expires_at)
     VALUES ($1, $2, $3, $4)`,
    [userId, hashRefreshToken(refreshToken), deviceLabel ?? 'Android App', expiresAt],
  );

  return { accessToken, refreshToken, expiresIn, refreshExpiresAt: expiresAt.toISOString() };
}

export async function authRoutes(app: FastifyInstance): Promise<void> {
  const authRateLimit = {
    config: {
      rateLimit: {
        max: getEnv().AUTH_RATE_LIMIT_MAX_PER_MIN,
        timeWindow: '1 minute',
      },
    },
  };

  app.post('/api/v1/auth/register', authRateLimit, async (request, reply) => {
    if (!(await isFeatureEnabled('new_registrations_enabled'))) {
      throw Errors.serviceUnavailable('New registrations are temporarily paused.');
    }
    const body = registerSchema.parse(request.body);
    const existing = await query('SELECT id FROM users WHERE LOWER(email) = $1', [body.email]);
    if (existing.rowCount && existing.rowCount > 0) {
      throw Errors.conflict('An account with this email already exists.');
    }

    const passwordHash = await hashPassword(body.password);
    const userRes = await query<{
      id: string;
      email: string;
      full_name: string;
      role: 'user' | 'admin';
      preferred_language: 'en' | 'hi' | 'ur';
    }>(
      `INSERT INTO users (email, password_hash, full_name, phone, preferred_language, privacy_accepted_at, last_login_at)
       VALUES ($1, $2, $3, $4, $5, NOW(), NOW())
       RETURNING id, email, full_name, role, preferred_language`,
      [body.email, passwordHash, body.fullName, body.phone ?? null, body.preferredLanguage],
    );
    const user = userRes.rows[0];
    const tokens = await issueSessionTokens(user.id, user.role, body.deviceLabel);

    await recordAuditLog({ actorUserId: user.id, action: 'user.register', ip: request.ip });
    await trackEvent({ userId: user.id, eventName: 'user_registered', properties: { language: user.preferred_language } });

    return reply.code(201).send({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        role: user.role,
        preferredLanguage: user.preferred_language,
        hasBusiness: false,
      },
      tokens,
    });
  });

  app.post('/api/v1/auth/login', authRateLimit, async (request) => {
    const body = loginSchema.parse(request.body);
    const res = await query<{
      id: string;
      email: string;
      password_hash: string;
      full_name: string;
      role: 'user' | 'admin';
      preferred_language: 'en' | 'hi' | 'ur';
      is_active: boolean;
    }>(
      `SELECT id, email, password_hash, full_name, role, preferred_language, is_active
       FROM users WHERE LOWER(email) = $1`,
      [body.email],
    );
    const user = res.rows[0];
    if (!user || !user.is_active) {
      throw Errors.unauthorized('Invalid email or password.');
    }
    const valid = await verifyPassword(body.password, user.password_hash);
    if (!valid) {
      throw Errors.unauthorized('Invalid email or password.');
    }

    await query('UPDATE users SET last_login_at = NOW() WHERE id = $1', [user.id]);
    const bizRes = await query<{ business_id: string }>(
      `SELECT business_id FROM business_members WHERE user_id = $1 AND status = 'active' LIMIT 1`,
      [user.id],
    );
    const tokens = await issueSessionTokens(user.id, user.role, body.deviceLabel);
    await recordAuditLog({ actorUserId: user.id, businessId: bizRes.rows[0]?.business_id ?? null, action: 'user.login', ip: request.ip });

    return {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        role: user.role,
        preferredLanguage: user.preferred_language,
        hasBusiness: (bizRes.rowCount ?? 0) > 0,
      },
      tokens,
    };
  });

  app.post('/api/v1/auth/refresh', authRateLimit, async (request) => {
    const body = refreshSchema.parse(request.body);
    const tokenHash = hashRefreshToken(body.refreshToken);

    const sessionRes = await withTransaction(async (client) => {
      const found = await client.query<{
        id: string;
        user_id: string;
        revoked_at: Date | null;
        expires_at: Date;
        role: 'user' | 'admin';
        is_active: boolean;
      }>(
        `SELECT rt.id, rt.user_id, rt.revoked_at, rt.expires_at, u.role, u.is_active
         FROM refresh_tokens rt
         JOIN users u ON u.id = rt.user_id
         WHERE rt.token_hash = $1
         FOR UPDATE`,
        [tokenHash],
      );
      const row = found.rows[0];
      if (!row || !row.is_active) {
        throw Errors.unauthorized('Invalid refresh token.');
      }
      if (row.revoked_at) {
        // Possible token reuse attack — revoke all sessions for this user
        await client.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [
          row.user_id,
        ]);
        throw Errors.unauthorized('Refresh token already used. Please sign in again.');
      }
      if (row.expires_at.getTime() < Date.now()) {
        throw Errors.unauthorized('Session expired. Please sign in again.');
      }

      // Rotate refresh token
      await client.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = $1', [row.id]);
      const env = getEnv();
      const newRefresh = generateOpaqueToken(40);
      const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86400 * 1000);
      await client.query(
        `INSERT INTO refresh_tokens (user_id, token_hash, device_label, expires_at)
         VALUES ($1, $2, $3, $4)`,
        [row.user_id, hashRefreshToken(newRefresh), body.deviceLabel ?? 'Android App', expiresAt],
      );
      return { userId: row.user_id, role: row.role, newRefresh, expiresAt };
    });

    const { token: accessToken, expiresIn } = await signAccessToken({
      userId: sessionRes.userId,
      role: sessionRes.role,
    });
    return {
      tokens: {
        accessToken,
        refreshToken: sessionRes.newRefresh,
        expiresIn,
        refreshExpiresAt: sessionRes.expiresAt.toISOString(),
      },
    };
  });

  app.post('/api/v1/auth/logout', async (request) => {
    const body = z.object({ refreshToken: z.string().optional() }).parse(request.body ?? {});
    if (body.refreshToken) {
      await query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE token_hash = $1 AND revoked_at IS NULL', [
        hashRefreshToken(body.refreshToken),
      ]);
    }
    return { ok: true };
  });

  app.post('/api/v1/auth/logout-all', { preHandler: [requireAuth] }, async (request) => {
    await query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [
      request.auth!.userId,
    ]);
    await recordAuditLog({ actorUserId: request.auth!.userId, action: 'user.logout_all', ip: request.ip });
    return { ok: true };
  });

  app.get('/api/v1/auth/me', { preHandler: [requireAuth] }, async (request) => {
    const auth = request.auth!;
    let business = null;
    if (auth.businessId) {
      const bRes = await query(
        `SELECT id, name, slug, category, description, phone, whatsapp, city, state, address,
                logo_url, brand_color, default_language, referral_code, is_demo, created_at
         FROM businesses WHERE id = $1`,
        [auth.businessId],
      );
      business = bRes.rows[0] ?? null;
    }
    return {
      user: {
        id: auth.userId,
        email: auth.email,
        fullName: auth.fullName,
        role: auth.role,
        preferredLanguage: auth.preferredLanguage,
        memberRole: auth.memberRole,
        permissions: auth.permissions,
      },
      business,
    };
  });

  app.patch('/api/v1/auth/preferences', { preHandler: [requireAuth] }, async (request) => {
    const body = z
      .object({
        preferredLanguage: z.enum(['en', 'hi', 'ur']).optional(),
        fullName: z.string().trim().min(2).max(120).optional(),
      })
      .parse(request.body);

    const updated = await query<{ id: string; full_name: string; preferred_language: string }>(
      `UPDATE users
       SET preferred_language = COALESCE($2, preferred_language),
           full_name = COALESCE($3, full_name),
           updated_at = NOW()
       WHERE id = $1
       RETURNING id, full_name, preferred_language`,
      [request.auth!.userId, body.preferredLanguage ?? null, body.fullName ?? null],
    );
    return { user: updated.rows[0] };
  });

  app.post('/api/v1/auth/change-password', { preHandler: [requireAuth] }, async (request) => {
    const body = changePasswordSchema.parse(request.body);
    const res = await query<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [
      request.auth!.userId,
    ]);
    if (!res.rows[0] || !(await verifyPassword(body.currentPassword, res.rows[0].password_hash))) {
      throw Errors.unauthorized('Current password is incorrect.');
    }
    const newHash = await hashPassword(body.newPassword);
    await withTransaction(async (client) => {
      await client.query('UPDATE users SET password_hash = $2, updated_at = NOW() WHERE id = $1', [
        request.auth!.userId,
        newHash,
      ]);
      // Revoke all refresh tokens after password change
      await client.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1', [request.auth!.userId]);
    });
    await recordAuditLog({ actorUserId: request.auth!.userId, action: 'user.password_change', ip: request.ip });
    return { ok: true, message: 'Password updated. Please sign in again on other devices.' };
  });
}
