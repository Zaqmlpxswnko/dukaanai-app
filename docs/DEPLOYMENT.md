# DukaanAI — Production Deployment Instructions

## Recommended Low-Cost Production Topology (India-focused)

- **API + Admin + Public Pages:** Docker container (`backend/Dockerfile`) running behind Nginx/Caddy or managed container platform (e.g., AWS App Runner / GCP Cloud Run / Fly.io / Railway / Hetzner VPS) in `ap-south-1` (Mumbai) or Singapore for low latency across India.
- **Database:** Managed PostgreSQL 16 (Neon / Supabase / RDS / Cloud SQL) with automated daily backups and TLS (`DATABASE_SSL=true`).
- **Object Storage:** Cloudflare R2 (zero egress fees — huge savings for posters & catalogue images!) or AWS S3 `ap-south-1`.
- **AI Gateway:** Configure `GEMINI_API_KEY` (or OpenAI-compatible provider such as Groq/OpenAI) with `AI_DAILY_COST_LIMIT_USD` set conservatively.

## Option A: Docker Compose on a Linux VM (TLS via Caddy/Nginx)

1. Provision Ubuntu 24.04 VM (2 vCPU, 2–4 GB RAM) and point `api.yourdomain.com` to its IP.
2. Clone repository and create `backend/.env` from `backend/.env.example`:
   - `NODE_ENV=production`
   - `PUBLIC_BASE_URL=https://api.yourdomain.com`
   - `JWT_ACCESS_SECRET=$(openssl rand -hex 48)`
   - `JWT_REFRESH_PEPPER=$(openssl rand -hex 48)`
   - `PLAY_BILLING_MODE=google_play`
   - `STORAGE_PROVIDER=s3` (+ R2/S3 credentials)
   - `DATABASE_SSL=true` (if using external managed PG)
   - `CORS_ORIGINS=https://api.yourdomain.com`
3. Start stack:
   ```bash
   docker compose up -d --build
   ```
   The container entrypoint automatically runs `node dist/db/migrate.js` with a PostgreSQL advisory lock before starting Fastify.
4. Put Caddy in front for automatic HTTPS:
   ```caddyfile
   api.yourdomain.com {
       reverse_proxy 127.0.0.1:4000
   }
   ```
5. Bootstrap initial admin user once:
   ```bash
   docker compose exec -e ADMIN_BOOTSTRAP_EMAIL=you@yourdomain.com -e ADMIN_BOOTSTRAP_PASSWORD='VeryStrongPassword!' backend node dist/db/seed.js
   ```

## Backup & Recovery
- Schedule daily `pg_dump` encrypted snapshots to S3/R2 (30-day retention).
- Test restoring a snapshot to a staging DB quarterly.
- Monitor `/api/v1/health` with an uptime checker every 60 seconds.
