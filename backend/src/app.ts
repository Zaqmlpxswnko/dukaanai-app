import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { ZodError } from 'zod';
import { getEnv } from './config/env.js';
import { query } from './db/pool.js';
import { AppError } from './utils/errors.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { businessRoutes } from './modules/business/business.routes.js';
import { customersRoutes } from './modules/customers/customers.routes.js';
import { ordersRoutes } from './modules/orders/orders.routes.js';
import { dashboardRoutes } from './modules/dashboard/dashboard.routes.js';
import { postersRoutes } from './modules/posters/posters.routes.js';
import { cataloguesRoutes } from './modules/catalogues/catalogues.routes.js';
import { marketingRoutes } from './modules/marketing/marketing.routes.js';
import { voiceRoutes } from './modules/voice/voice.routes.js';
import { subscriptionsRoutes } from './modules/subscriptions/subscriptions.routes.js';
import { privacyRoutes } from './modules/privacy/privacy.routes.js';
import { adminRoutes } from './modules/admin/admin.routes.js';
import { publicPagesRoutes } from './modules/catalogues/publicPages.routes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export async function buildApp(): Promise<FastifyInstance> {
  const env = getEnv();
  const app = Fastify({
    logger:
      env.NODE_ENV === 'test'
        ? false
        : {
            level: env.NODE_ENV === 'production' ? 'info' : 'debug',
            redact: ['req.headers.authorization', 'req.body.password', 'req.body.refreshToken', 'req.body.purchaseToken'],
          },
    trustProxy: true,
    bodyLimit: 2 * 1024 * 1024,
  });

  // Security headers
  await app.register(helmet, {
    contentSecurityPolicy: false, // Allows inline styled public pages & local admin SPA; tighten in CDN/Nginx reverse proxy for prod
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  });

  const allowedOrigins = env.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);
  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
        cb(null, true);
      } else {
        cb(new Error('Origin not allowed by CORS'), false);
      }
    },
    credentials: true,
  });

  await app.register(rateLimit, {
    max: env.RATE_LIMIT_MAX_PER_MIN,
    timeWindow: '1 minute',
    errorResponseBuilder: () => ({
      error: { code: 'RATE_LIMITED', message: 'Too many requests. Please slow down and try again.' },
    }),
  });

  await app.register(multipart, {
    limits: { fileSize: env.MAX_UPLOAD_BYTES, files: 1 },
  });

  // Serve local uploads safely (images & PDFs) with nosniff header
  if (env.STORAGE_PROVIDER === 'local') {
    const uploadsRoot = path.resolve(env.LOCAL_UPLOAD_DIR);
    fs.mkdirSync(uploadsRoot, { recursive: true });
    await app.register(fastifyStatic, {
      root: uploadsRoot,
      prefix: '/uploads/',
      decorateReply: false,
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'public, max-age=86400');
      },
    });
  }

  // Serve Admin Web Dashboard statically at /admin/
  const adminWebDir = path.resolve(env.ADMIN_WEB_DIR || path.join(__dirname, '..', '..', 'admin-web'));
  if (fs.existsSync(adminWebDir)) {
    await app.register(fastifyStatic, {
      root: adminWebDir,
      prefix: '/admin/',
      decorateReply: false,
    });
    app.get('/admin', async (_req, reply) => reply.redirect('/admin/'));
  }

  // Global error handler — never leaks internal SQL/stack traces to clients
  app.setErrorHandler((err, _request, reply) => {
    if (err instanceof AppError) {
      return reply.code(err.statusCode).send({
        error: { code: err.code, message: err.message, details: err.details },
      });
    }
    if (err instanceof ZodError) {
      return reply.code(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: err.issues[0]?.message || 'Invalid input data.',
          details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        },
      });
    }
    const statusCode = (err as { statusCode?: number }).statusCode;
    if (statusCode && statusCode >= 400 && statusCode < 500) {
      return reply.code(statusCode).send({
        error: { code: 'REQUEST_ERROR', message: err instanceof Error ? err.message : 'Request error.' },
      });
    }
    app.log.error(err);
    return reply.code(500).send({
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' },
    });
  });

  // Health & root info
  app.get('/api/v1/health', async () => {
    await query('SELECT 1');
    return {
      status: 'ok',
      service: 'dukaanai-api',
      version: '1.0.0',
      timestamp: new Date().toISOString(),
    };
  });

  app.get('/', async () => ({
    name: 'DukaanAI API',
    tagline: 'Run your business smarter. Create. Sell. Grow.',
    docs: '/api/v1/health',
    admin: '/admin/',
    privacy: '/privacy',
  }));

  // Register domain modules
  await app.register(authRoutes);
  await app.register(businessRoutes);
  await app.register(customersRoutes);
  await app.register(ordersRoutes);
  await app.register(dashboardRoutes);
  await app.register(postersRoutes);
  await app.register(cataloguesRoutes);
  await app.register(marketingRoutes);
  await app.register(voiceRoutes);
  await app.register(subscriptionsRoutes);
  await app.register(privacyRoutes);
  await app.register(adminRoutes);
  await app.register(publicPagesRoutes);

  return app;
}
