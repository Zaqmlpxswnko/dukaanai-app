import type { FastifyRequest, FastifyReply } from 'fastify';
import { SignJWT, jwtVerify } from 'jose';
import { getEnv } from '../config/env.js';
import { query } from '../db/pool.js';
import { Errors } from '../utils/errors.js';
import { hashIp } from '../utils/crypto.js';

export interface AuthContext {
  userId: string;
  email: string;
  fullName: string;
  role: 'user' | 'admin';
  preferredLanguage: 'en' | 'hi' | 'ur';
  businessId: string | null;
  memberRole: 'owner' | 'staff' | null;
  permissions: Record<string, boolean>;
}

declare module 'fastify' {
  interface FastifyRequest {
    auth?: AuthContext;
  }
}

function getAccessKey(): Uint8Array {
  return new TextEncoder().encode(getEnv().JWT_ACCESS_SECRET);
}

export async function signAccessToken(payload: { userId: string; role: 'user' | 'admin' }): Promise<{
  token: string;
  expiresIn: number;
}> {
  const env = getEnv();
  const expiresIn = env.JWT_ACCESS_TTL_SECONDS;
  const token = await new SignJWT({ role: payload.role })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(payload.userId)
    .setIssuer('dukaanai-api')
    .setAudience('dukaanai-client')
    .setIssuedAt()
    .setExpirationTime(`${expiresIn}s`)
    .sign(getAccessKey());
  return { token, expiresIn };
}

export async function requireAuth(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
  const header = request.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    throw Errors.unauthorized('Missing Bearer authorization token.');
  }
  const token = header.slice(7).trim();
  if (!token) throw Errors.unauthorized('Empty authorization token.');

  let userId: string;
  try {
    const verified = await jwtVerify(token, getAccessKey(), {
      issuer: 'dukaanai-api',
      audience: 'dukaanai-client',
    });
    if (!verified.payload.sub) throw new Error('missing sub');
    userId = verified.payload.sub;
  } catch {
    throw Errors.unauthorized('Invalid or expired session token.');
  }

  // Always verify user status, role, and active business membership against PostgreSQL
  const userRes = await query<{
    id: string;
    email: string;
    full_name: string;
    role: 'user' | 'admin';
    preferred_language: 'en' | 'hi' | 'ur';
    is_active: boolean;
  }>(
    `SELECT id, email, full_name, role, preferred_language, is_active
     FROM users WHERE id = $1`,
    [userId],
  );
  const user = userRes.rows[0];
  if (!user || !user.is_active) {
    throw Errors.unauthorized('Account is inactive or has been deleted.');
  }

  // Allow choosing an accessible business via header if user belongs to multiple
  const requestedBizHeader = request.headers['x-business-id'];
  const requestedBizId = typeof requestedBizHeader === 'string' && /^[0-9a-f-]{36}$/i.test(requestedBizHeader)
    ? requestedBizHeader
    : null;

  let bizRes;
  if (requestedBizId) {
    bizRes = await query<{
      business_id: string;
      role: 'owner' | 'staff';
      permissions: Record<string, boolean>;
    }>(
      `SELECT bm.business_id, bm.role, bm.permissions
       FROM business_members bm
       WHERE bm.user_id = $1 AND bm.business_id = $2 AND bm.status = 'active'
       LIMIT 1`,
      [user.id, requestedBizId],
    );
  } else {
    bizRes = await query<{
      business_id: string;
      role: 'owner' | 'staff';
      permissions: Record<string, boolean>;
    }>(
      `SELECT bm.business_id, bm.role, bm.permissions
       FROM business_members bm
       WHERE bm.user_id = $1 AND bm.status = 'active'
       ORDER BY (bm.role = 'owner') DESC, bm.created_at ASC
       LIMIT 1`,
      [user.id],
    );
  }

  const membership = bizRes.rows[0];

  request.auth = {
    userId: user.id,
    email: user.email,
    fullName: user.full_name,
    role: user.role,
    preferredLanguage: user.preferred_language,
    businessId: membership?.business_id ?? null,
    memberRole: membership?.role ?? null,
    permissions: membership?.permissions ?? {},
  };
}

export async function requireBusiness(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await requireAuth(request, reply);
  if (!request.auth?.businessId) {
    throw Errors.badRequest('Please complete your business profile setup first.');
  }
}

export function requirePermission(perm: string) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    await requireBusiness(request, reply);
    const auth = request.auth!;
    if (auth.memberRole === 'owner') return;
    if (!auth.permissions[perm]) {
      throw Errors.forbidden(`You do not have permission to access ${perm}.`);
    }
  };
}

export async function requireAdmin(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await requireAuth(request, reply);
  if (request.auth?.role !== 'admin') {
    throw Errors.forbidden('Administrator access required.');
  }
}

export async function isFeatureEnabled(key: string): Promise<boolean> {
  const res = await query<{ enabled: boolean }>('SELECT enabled FROM feature_flags WHERE key = $1', [key]);
  if (res.rowCount === 0) return true;
  return res.rows[0].enabled;
}

export async function recordAuditLog(params: {
  actorUserId?: string | null;
  businessId?: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  ip?: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const env = getEnv();
  await query(
    `INSERT INTO audit_logs (actor_user_id, business_id, action, target_type, target_id, ip_hash, metadata)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
    [
      params.actorUserId ?? null,
      params.businessId ?? null,
      params.action,
      params.targetType ?? null,
      params.targetId ?? null,
      hashIp(params.ip, env.JWT_REFRESH_PEPPER),
      JSON.stringify(params.metadata ?? {}),
    ],
  ).catch(() => {});
}

export async function trackEvent(params: {
  businessId?: string | null;
  userId?: string | null;
  eventName: string;
  properties?: Record<string, string | number | boolean | null>;
}): Promise<void> {
  // Strictly privacy-conscious: only aggregate/non-PII operational metadata
  await query(
    `INSERT INTO analytics_events (business_id, user_id, event_name, properties)
     VALUES ($1, $2, $3, $4::jsonb)`,
    [
      params.businessId ?? null,
      params.userId ?? null,
      params.eventName,
      JSON.stringify(params.properties ?? {}),
    ],
  ).catch(() => {});
}
