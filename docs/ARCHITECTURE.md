# DukaanAI — Architecture & Technical Design

> **Core promise:** *"Run your business smarter. Create. Sell. Grow."*

## High-Level System Architecture

```mermaid
flowchart LR
    Android["Android App\n(Kotlin + Jetpack Compose + Material 3)"]
    Web["Public Store / Catalogues\n(/c/:slug, /b/:slug, /privacy)"]
    Admin["Admin Console\n(/admin/ — Vanilla HTML/CSS/JS)"]
    API["Backend API\n(TypeScript + Node.js 22 + Fastify 5)"]
    PG["PostgreSQL 16\n(Tenant-scoped SQL + Migrations)"]
    Storage["Object Storage\n(Local / S3 / R2 via StorageProvider)"]
    AI["Modular AI Gateway\n(Gemini / OpenAI-compatible / Local Template)"]
    Play["Google Play Billing API\n(Server-side purchase verification)"]

    Android -->|"HTTPS + JWT Bearer"| API
    Admin -->|"HTTPS + Admin RBAC JWT"| API
    Web --> API
    API --> PG
    API --> Storage
    API --> AI
    API --> Play
```

## Monorepo Structure

```text
dukaanai/
├── docker-compose.yml            # PostgreSQL 16 + Backend API
├── backend/
│   ├── Dockerfile                # Multi-stage non-root image with Noto Hindi/Urdu fonts
│   ├── .env.example              # Safe template without real secrets
│   ├── src/
│   │   ├── config/env.ts         # Zod-validated env with strict production guards
│   │   ├── db/
│   │   │   ├── pool.ts           # pg.Pool + transaction helpers
│   │   │   ├── migrate.ts        # Advisory-locked idempotent SQL migrator + checksums
│   │   │   ├── seed.ts           # Opt-in DEMO mode seed + env-driven admin bootstrap
│   │   │   └── migrations/       # 001_init.sql, 002_seed_reference.sql
│   │   ├── ai/
│   │   │   ├── aiGateway.ts      # Feature flag kill-switch, cost cap, DB cache, audit logs
│   │   │   ├── providers/        # Gemini, OpenAI-compatible, interface types
│   │   │   └── services/         # Poster PNG, Marketing, Product Desc, Voice, Catalogue PDF
│   │   ├── storage/              # Local & S3 providers, magic-byte check, sharp EXIF strip
│   │   ├── middleware/auth.ts    # JWT HS256, DB-verified active user & RBAC membership
│   │   └── modules/              # auth, business, customers, orders, dashboard,
│   │                             # posters, catalogues, marketing, voice, subscriptions,
│   │                             # privacy, admin, publicPages
│   └── tests/                    # Node test runner unit + live PG integration tests
├── admin-web/                    # RBAC-gated operations dashboard (light & dark themes)
├── android/                      # Kotlin + Jetpack Compose Material 3 app (13+ screens)
└── docs/                         # Setup, API, OpenAPI, Privacy, Data Safety, Play Checklist,
                                  # Deployment, Cost Estimation, Security Review
```

## Security & Trust Boundaries

1. **Zero AI keys in Android:** All LLM providers live strictly on the backend behind `aiGateway.ts`.
2. **Backend-authoritative billing:** Plan pricing, limits, watermark enforcement, premium template locks, and Google Play purchase tokens are verified exclusively server-side.
3. **Strict multi-tenant isolation:** Every query scopes by `business_id` resolved from the authenticated user's active `business_members` record.
4. **Honest AI & financial representation:**
   - Local deterministic fallback copy is explicitly flagged `isFallback: true` in API responses and UI banners.
   - Recorded sales and dashboard charts explicitly state they reflect user-entered data and are not independently verified.
   - Voice commands touching business records always require explicit confirmation (`requiresConfirmation: true`).
