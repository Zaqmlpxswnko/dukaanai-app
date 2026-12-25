# DukaanAI — Local Setup & Developer Guide

## Prerequisites

- Node.js 22+ and npm
- Docker & Docker Compose (for PostgreSQL 16)
- JDK 17+ / 21 and Android SDK (`platforms;android-35`, `build-tools;35.0.0`)
- Gradle 8.8+ (or Android Studio Ladybug+)
- On Linux bare-metal (without Docker), install `fonts-noto-core fontconfig` for crisp Hindi (Devanagari) and Urdu (Nastaliq/Naskh) poster & PDF rendering.

## 1. Start PostgreSQL

```bash
cd dukaanai
docker compose up -d postgres
```

## 2. Configure & Run Backend

```bash
cd dukaanai/backend
cp .env.example .env
# Edit .env — generate real secrets for JWT_ACCESS_SECRET and JWT_REFRESH_PEPPER:
# openssl rand -hex 48
npm install
npm run db:migrate

# Optional: bootstrap an admin user and clearly labelled demo shop
ADMIN_BOOTSTRAP_EMAIL=admin@example.com \
ADMIN_BOOTSTRAP_PASSWORD='ChooseAStrongPassword!' \
SEED_DEMO_DATA=true \
npm run db:seed

# Start dev server
npm run dev
```

Verify health: `curl http://localhost:4000/api/v1/health`

Open in browser:
- Admin Console: `http://localhost:4000/admin/`
- Privacy Policy: `http://localhost:4000/privacy`

## 3. Run Automated Backend Tests

```bash
cd dukaanai/backend
npm run typecheck
npm run build
npm test
```

## 4. Build & Run Android App

```bash
cd dukaanai/android
# Ensure local.properties contains: sdk.dir=/path/to/android-sdk
gradle testDebugUnitTest assembleDebug
```

Debug builds point to `http://10.0.2.2:4000/` (Android emulator loopback to host). On a physical phone over Wi-Fi, tap **Server URL** on the login screen and enter your backend's LAN IP (or staging HTTPS URL).
