import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getEnv } from '../config/env.js';
import { Errors } from '../utils/errors.js';

export interface StoredFile {
  key: string;
  url: string;
  contentType: string;
  bytes: number;
}

export interface StorageProvider {
  putBuffer(folder: string, ext: string, contentType: string, data: Buffer): Promise<StoredFile>;
  deleteKey(key: string): Promise<void>;
  readLocalBuffer?(key: string): Promise<Buffer | null>;
}

const ALLOWED_IMAGE_SIGNATURES: Array<{ mime: string; ext: string; match: (buf: Buffer) => boolean }> = [
  {
    mime: 'image/jpeg',
    ext: 'jpg',
    match: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  {
    mime: 'image/png',
    ext: 'png',
    match: (b) =>
      b.length >= 8 &&
      b[0] === 0x89 &&
      b[1] === 0x50 &&
      b[2] === 0x4e &&
      b[3] === 0x47 &&
      b[4] === 0x0d &&
      b[5] === 0x0a &&
      b[6] === 0x1a &&
      b[7] === 0x0a,
  },
  {
    mime: 'image/webp',
    ext: 'webp',
    match: (b) =>
      b.length >= 12 &&
      b.subarray(0, 4).toString('ascii') === 'RIFF' &&
      b.subarray(8, 12).toString('ascii') === 'WEBP',
  },
];

export function detectImageType(buffer: Buffer): { mime: string; ext: string } | null {
  for (const sig of ALLOWED_IMAGE_SIGNATURES) {
    if (sig.match(buffer)) return { mime: sig.mime, ext: sig.ext };
  }
  return null;
}

/**
 * Validates magic bytes, size limit, decodes & re-encodes via sharp to strip EXIF
 * metadata and neutralize polyglot/corrupt image payloads.
 */
export async function sanitizeUploadedImage(raw: Buffer, maxBytes: number): Promise<{ buffer: Buffer; mime: string; ext: string }> {
  if (raw.length === 0) throw Errors.badRequest('Empty image file.');
  if (raw.length > maxBytes) {
    throw Errors.badRequest(`Image exceeds maximum allowed size of ${Math.round(maxBytes / (1024 * 1024))} MB.`);
  }
  const detected = detectImageType(raw);
  if (!detected) {
    throw Errors.badRequest('Unsupported image format. Please upload a JPEG, PNG, or WebP image.');
  }

  try {
    const clean = await sharp(raw, { failOn: 'error', limitInputPixels: 40_000_000 })
      .rotate()
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 86 })
      .toBuffer();
    return { buffer: clean, mime: 'image/webp', ext: 'webp' };
  } catch {
    throw Errors.badRequest('The uploaded image file is corrupted or unreadable.');
  }
}

function assertSafeKey(key: string): string {
  const normalized = key.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.includes('..') || !/^[a-zA-Z0-9/_\-.]+$/.test(normalized)) {
    throw Errors.badRequest('Invalid storage key.');
  }
  return normalized;
}

class LocalStorageProvider implements StorageProvider {
  private readonly rootDir: string;
  private readonly publicBaseUrl: string;

  constructor(rootDir: string, publicBaseUrl: string) {
    this.rootDir = path.resolve(rootDir);
    this.publicBaseUrl = publicBaseUrl.replace(/\/+$/, '');
  }

  private resolveSafePath(key: string): string {
    const safeKey = assertSafeKey(key);
    const full = path.resolve(this.rootDir, safeKey);
    if (!full.startsWith(this.rootDir + path.sep)) {
      throw Errors.forbidden('Path traversal blocked.');
    }
    return full;
  }

  async putBuffer(folder: string, ext: string, contentType: string, data: Buffer): Promise<StoredFile> {
    const safeFolder = assertSafeKey(folder);
    const safeExt = ext.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'bin';
    const key = `${safeFolder}/${randomUUID()}.${safeExt}`;
    const target = this.resolveSafePath(key);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, data, { mode: 0o640 });
    return {
      key,
      url: `${this.publicBaseUrl}/uploads/${key}`,
      contentType,
      bytes: data.length,
    };
  }

  async deleteKey(key: string): Promise<void> {
    const target = this.resolveSafePath(key);
    await fs.unlink(target).catch(() => {});
  }

  async readLocalBuffer(key: string): Promise<Buffer | null> {
    try {
      const target = this.resolveSafePath(key);
      return await fs.readFile(target);
    } catch {
      return null;
    }
  }
}

class S3StorageProvider implements StorageProvider {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly publicBaseUrl: string;

  constructor() {
    const env = getEnv();
    if (!env.S3_BUCKET || !env.S3_ACCESS_KEY_ID || !env.S3_SECRET_ACCESS_KEY) {
      throw new Error('S3 storage provider requires S3_BUCKET, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY.');
    }
    this.bucket = env.S3_BUCKET;
    this.publicBaseUrl = (env.S3_PUBLIC_BASE_URL || `https://${env.S3_BUCKET}.s3.${env.S3_REGION}.amazonaws.com`).replace(/\/+$/, '');
    this.client = new S3Client({
      region: env.S3_REGION || 'ap-south-1',
      endpoint: env.S3_ENDPOINT || undefined,
      forcePathStyle: Boolean(env.S3_ENDPOINT),
      credentials: {
        accessKeyId: env.S3_ACCESS_KEY_ID,
        secretAccessKey: env.S3_SECRET_ACCESS_KEY,
      },
    });
  }

  async putBuffer(folder: string, ext: string, contentType: string, data: Buffer): Promise<StoredFile> {
    const safeFolder = assertSafeKey(folder);
    const safeExt = ext.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'bin';
    const key = `${safeFolder}/${randomUUID()}.${safeExt}`;
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: data,
        ContentType: contentType,
        CacheControl: 'public, max-age=31536000, immutable',
      }),
    );
    return {
      key,
      url: `${this.publicBaseUrl}/${key}`,
      contentType,
      bytes: data.length,
    };
  }

  async deleteKey(key: string): Promise<void> {
    const safeKey = assertSafeKey(key);
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: safeKey })).catch(() => {});
  }
}

let storageInstance: StorageProvider | null = null;

export function getStorage(): StorageProvider {
  if (storageInstance) return storageInstance;
  const env = getEnv();
  storageInstance =
    env.STORAGE_PROVIDER === 's3'
      ? new S3StorageProvider()
      : new LocalStorageProvider(env.LOCAL_UPLOAD_DIR, env.PUBLIC_BASE_URL);
  return storageInstance;
}

/**
 * Safely reads an image from local storage URL or returns null (never makes arbitrary SSRF fetches!).
 */
export async function loadStoredImageBuffer(imageUrl: string | null | undefined): Promise<Buffer | null> {
  if (!imageUrl) return null;
  const env = getEnv();
  const marker = '/uploads/';
  const idx = imageUrl.indexOf(marker);
  if (idx !== -1 && env.STORAGE_PROVIDER === 'local') {
    const key = imageUrl.slice(idx + marker.length).split('?')[0];
    const storage = getStorage();
    if (storage.readLocalBuffer) {
      return storage.readLocalBuffer(key);
    }
  }
  // Only allow fetching from our own configured S3 public base URL (prevents SSRF)
  if (env.S3_PUBLIC_BASE_URL && imageUrl.startsWith(env.S3_PUBLIC_BASE_URL)) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(imageUrl, { signal: controller.signal });
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      if (arr.byteLength > env.MAX_UPLOAD_BYTES) return null;
      return Buffer.from(arr);
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

export function extractLocalKeyFromUrl(imageUrl: string | null | undefined): string | null {
  if (!imageUrl) return null;
  const idx = imageUrl.indexOf('/uploads/');
  if (idx === -1) return null;
  return imageUrl.slice(idx + '/uploads/'.length).split('?')[0] || null;
}
