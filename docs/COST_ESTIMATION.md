# DukaanAI — Operating Cost Estimation

Estimates below are **planning ranges** (USD/month, approximate INR conversion at ~₹85/USD) — actual costs depend on provider pricing, cache hit rates, and image/PDF traffic.

| Component | MVP (0–1K MAU) | Growth (10K MAU) | Scale (100K MAU) | Notes |
|---|---|---|---|---|
| Compute (Node/Fastify containers) | $7 – $20 | $40 – $90 | $220 – $550 | Low memory footprint (~150 MB idle/instance) |
| Managed PostgreSQL 16 | $0 – $25 | $30 – $90 | $200 – $600 | Neon/RDS/Cloud SQL in `ap-south-1` |
| Object Storage (Cloudflare R2 + CDN) | $0 – $5 | $10 – $25 | $80 – $250 | Posters compressed to PNG, uploads to WebP; zero R2 egress |
| Text AI API (Gemini Flash / Mini tier) | $2 – $15 | $25 – $120 | $200 – $900 | Reduced sharply by DB `ai_cache` + local template fallbacks |
| Monitoring / Logs / Email / Backups | $0 – $10 | $15 – $40 | $75 – $180 | Structured Pino logs + uptime alerts |
| **Estimated Total / month** | **~$9 – $75** | **~$120 – $365** | **~$775 – $2,480** | Excludes Google Play's 15% fee on first \$1M subscription revenue & marketing |

## Key Cost Controls Already Built In
1. **Poster generation runs deterministically on-server (`sharp` + Pango/Noto fonts)** instead of charging ~$0.02–$0.04 per image for diffusion APIs — saving up to **95%+** of unit COGS!
2. **PostgreSQL response cache (`ai_cache`)** avoids paying twice for repeated marketing prompts within TTL.
3. **Hard daily circuit-breaker (`AI_DAILY_COST_LIMIT_USD`)** switches external LLM calls to honest local templates before bills spike unexpectedly.
4. **Per-business monthly quotas** enforced atomically in PostgreSQL before generation.
5. **Upload optimization** re-encodes uploaded photos to max 1600px WebP, shrinking storage & bandwidth costs.
