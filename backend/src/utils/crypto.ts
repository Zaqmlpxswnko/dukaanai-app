import { randomBytes, scrypt as scryptCb, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCb);
const SCRYPT_KEY_LEN = 64;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const derived = (await scrypt(password, salt, SCRYPT_KEY_LEN)) as Buffer;
  return `scrypt$${salt}$${derived.toString('hex')}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const derived = (await scrypt(password, salt, expected.length)) as Buffer;
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function generateOpaqueToken(bytes = 40): string {
  return randomBytes(bytes).toString('base64url');
}

export function hashIp(ip: string | undefined, pepper: string): string {
  if (!ip) return 'unknown';
  return createHash('sha256').update(`${ip}:${pepper}`).digest('hex').slice(0, 16);
}

export function generateSlug(base: string): string {
  const cleaned = base
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const suffix = randomBytes(3).toString('hex');
  return `${cleaned || 'shop'}-${suffix}`;
}

export function generateReferralCode(businessName: string): string {
  const prefix = businessName.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 4) || 'DUKA';
  const suffix = randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}${suffix}`;
}
