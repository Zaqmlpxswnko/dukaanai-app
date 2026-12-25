import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  PUBLIC_BASE_URL: z.string().url().default('http://localhost:4000'),
  ADMIN_WEB_DIR: z.string().optional(),

  DATABASE_URL: z.string().min(1).default('postgresql://dukaanai:change_me_local_dev_only@127.0.0.1:5432/dukaanai'),
  DATABASE_SSL: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),

  JWT_ACCESS_SECRET: z.string().min(16).default('dev_only_replace_with_32_plus_char_secret_key'),
  JWT_REFRESH_PEPPER: z.string().min(16).default('dev_only_refresh_pepper_replace_in_production'),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().min(60).max(86400).default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(180).default(30),
  GOOGLE_CLIENT_ID: z.string().optional().default(''),

  CORS_ORIGINS: z.string().default('http://localhost:4000,http://127.0.0.1:4000'),

  STORAGE_PROVIDER: z.enum(['local', 's3']).default('local'),
  LOCAL_UPLOAD_DIR: z.string().default('./uploads'),
  MAX_UPLOAD_BYTES: z.coerce.number().int().min(65536).max(20 * 1024 * 1024).default(5 * 1024 * 1024),
  S3_BUCKET: z.string().optional().default(''),
  S3_REGION: z.string().optional().default('ap-south-1'),
  S3_ENDPOINT: z.string().optional().default(''),
  S3_ACCESS_KEY_ID: z.string().optional().default(''),
  S3_SECRET_ACCESS_KEY: z.string().optional().default(''),
  S3_PUBLIC_BASE_URL: z.string().optional().default(''),

  AI_TEXT_PROVIDER: z.enum(['auto', 'gemini', 'openai', 'template']).default('auto'),
  AI_CACHE_TTL_SECONDS: z.coerce.number().int().min(0).max(604800).default(86400),
  AI_DAILY_COST_LIMIT_USD: z.coerce.number().min(0).default(10.0),
  AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(15000),
  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().default('gemini-2.0-flash'),
  OPENAI_API_KEY: z.string().optional().default(''),
  OPENAI_BASE_URL: z.string().default('https://api.openai.com/v1'),
  OPENAI_MODEL: z.string().default('gpt-4o-mini'),

  PLAY_BILLING_MODE: z.enum(['google_play', 'mock_sandbox']).default('mock_sandbox'),
  GOOGLE_PLAY_PACKAGE_NAME: z.string().default('com.dukaanai.app'),
  GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: z.string().optional().default(''),
  GOOGLE_PLAY_RTDN_VERIFICATION_TOKEN: z.string().optional().default(''),

  SEED_DEMO_DATA: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  ADMIN_BOOTSTRAP_EMAIL: z.string().optional().default(''),
  ADMIN_BOOTSTRAP_PASSWORD: z.string().optional().default(''),
  ADMIN_BOOTSTRAP_NAME: z.string().default('DukaanAI Admin'),

  REFERRAL_BONUS_POSTER_CREDITS: z.coerce.number().int().min(0).max(100).default(5),
  REFERRAL_BONUS_AI_TEXT_CREDITS: z.coerce.number().int().min(0).max(500).default(25),

  RATE_LIMIT_MAX_PER_MIN: z.coerce.number().int().min(10).default(120),
  AUTH_RATE_LIMIT_MAX_PER_MIN: z.coerce.number().int().min(5).default(15),
  AI_RATE_LIMIT_MAX_PER_MIN: z.coerce.number().int().min(3).default(20),
});

export type AppEnv = z.infer<typeof envSchema>;

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (cachedEnv) return cachedEnv;
  const parsed = envSchema.parse(process.env);

  if (parsed.NODE_ENV === 'production') {
    if (parsed.JWT_ACCESS_SECRET.startsWith('dev_only_') || parsed.JWT_ACCESS_SECRET.length < 32) {
      throw new Error('Production requires JWT_ACCESS_SECRET with at least 32 random characters.');
    }
    if (parsed.JWT_REFRESH_PEPPER.startsWith('dev_only_') || parsed.JWT_REFRESH_PEPPER.length < 32) {
      throw new Error('Production requires JWT_REFRESH_PEPPER with at least 32 random characters.');
    }
    if (parsed.PLAY_BILLING_MODE === 'mock_sandbox') {
      throw new Error('PLAY_BILLING_MODE=mock_sandbox is strictly forbidden in production.');
    }
    if (!parsed.PUBLIC_BASE_URL.startsWith('https://')) {
      throw new Error('Production requires HTTPS PUBLIC_BASE_URL.');
    }
  }

  cachedEnv = parsed;
  return parsed;
}

export function resetEnvCacheForTests(): void {
  cachedEnv = null;
}
