# DukaanAI

**"Run your business smarter. Create. Sell. Grow."**

Production-oriented AI business management and marketing platform for Indian small businesses, shop owners, home businesses, and independent sellers — supporting **English**, **Hindi (हिन्दी)**, and **Urdu (اردو, RTL)** with an extensible language registry.

## What's Inside

- **`backend/`** — TypeScript + Node.js 22 + Fastify 5 + PostgreSQL 16 API:
  - Secure auth (`scrypt`, 15m JWT, rotating refresh tokens with reuse detection)
  - Business profiles, staff/team invitations, transparent referrals
  - CRM customers, enquiries, orders with server-side totals & formula-safe CSV export
  - Business dashboard & plan-gated analytics with honest user-entered data disclaimers
  - **Modular AI Gateway** (Gemini / OpenAI-compatible / honest local template fallback, caching, cost circuit-breaker, usage tracking)
  - **Real PNG Poster Generator** (`sharp` + Pango/HarfBuzz with Noto Sans Devanagari & Noto Nastaliq Urdu, product photo compositing, 15 category/festival templates, backend-enforced watermark for Free tier)
  - **Catalogue Builder & PDF Exporter** (multi-page PDFKit output + mobile-first public links `/c/:slug` & `/b/:slug`)
  - **Voice Assistant** intent interpretation (mandatory confirmation for mutating commands)
  - **Google Play Billing** backend verification & configurable DB-driven plans/entitlements
  - Privacy data export (JSON), permanent account deletion, support tickets, and RBAC-protected admin APIs
- **`admin-web/`** — Responsive operations dashboard (`/admin/`) with light/dark themes, user management, live plan pricing editor, feature flag kill-switches, AI cost/error monitoring, abuse signals, tickets, and audit logs.
- **`android/`** — Native **Kotlin + Jetpack Compose + Material 3** Android app (light & dark themes, live EN/HI/UR + RTL switching, EncryptedSharedPreferences, OkHttp cache + refresh Authenticator, Android Photo Picker, Google Play BillingClient wrapper, SpeechRecognizer STT + TextToSpeech TTS, and all requested screens).
- **`docs/`** — Architecture, Setup, API Reference, Privacy Policy Draft, Data Safety Guide, Google Play Release Checklist, Deployment Instructions, Cost Estimation, and Security Review.

## Quick Start

See [docs/SETUP.md](docs/SETUP.md) for full step-by-step instructions.

```bash
# 1. Start PostgreSQL
docker compose up -d postgres

# 2. Migrate & test backend
cd backend && cp .env.example .env && npm install && npm run db:migrate && npm test

# 3. Start API (+ /admin/ + /privacy)
npm run dev

# 4. Build & test Android app
cd ../android && gradle testDebugUnitTest assembleDebug
```
