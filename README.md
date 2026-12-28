# DukaanAI

**"Run your business smarter. Create. Sell. Grow."**

AI-assisted business management and marketing platform for Indian small businesses, kirana shops, clothing stores, bakeries, restaurants, electronics shops, beauty businesses, home sellers, and independent entrepreneurs — supporting **English**, **Hindi (हिन्दी)**, and **Urdu (اردو, RTL)**.

## Live App & Privacy Policy

- **Live Web App & Backend API:** `https://dukaanai-724246615111.asia-southeast1.run.app`
- **Privacy Policy & Account Deletion URL:** `https://dukaanai-724246615111.asia-southeast1.run.app/privacy`
- **Android Package ID:** `com.dukaanai.app` (`v1.1.0`, `versionCode 2`)

## Download APK & Play Store Bundle

Files attached to the **DukaanAI** project resources (and staged for the `v1.1.0` GitHub Release):

| File | Purpose | Size |
|---|---|---|
| `dukaanai-v1.1.0-test.apk` | **Install on Android phone or BlueStacks** (R8-minified, APK v2 signed with the Firebase-registered debug key so Google Sign-In works immediately; **not** for Play Store upload) | 2.9 MB |
| `dukaanai-v1.1.0-play-bundle-unsigned.aab` | **Google Play Store bundle** (unsigned — sign with your private upload keystore via `./android/sign-release.sh` before uploading) | 4.4 MB |
| `dukaanai-play-icon-512x512.png` | Play Store hi-res icon (512×512 PNG, opaque) | 6.2 KB |
| `dukaanai-feature-graphic-1024x500.png` | Play Store feature graphic (1024×500 PNG, opaque) | 72 KB |
| `dukaanai-v1.1.0-play-source.zip` | Clean full source archive (`cloud-app/`, `android/`, `backend/`, `admin-web/`, `docs/`, `play-store-assets/`) | ~380 KB |

### How to Install the APK on BlueStacks or Android
1. Download **`dukaanai-v1.1.0-test.apk`**.
2. **On BlueStacks:** Drag and drop the `.apk` file onto the BlueStacks window (or click the **Install APK** icon on the side toolbar).
3. **On an Android phone:** Open the downloaded `.apk`, allow "Install unknown apps" for your browser/file manager if prompted, and install.
4. Open **DukaanAI** and tap **Continue with Google** — it connects straight to the live HTTPS backend (no Server URL or Docker required).

> **Note:** On the test APK, Google Sign-In works because its signing key SHA-1/SHA-256 is registered in Firebase project `composite-scope-dg33w`. When publishing to Google Play, sign the `.aab` with **your own upload keystore** and register both your upload key and Play App Signing SHA-1/SHA-256 in Firebase Console.

## What's Inside

- **`android/`** — Native **Kotlin + Jetpack Compose + Material 3** Android app (`minSdk 24`, `targetSdk 35`):
  - Firebase Auth **Google Sign-In** + OkHttp ID-token interceptor & 10 MB cache
  - On-device EN/HI/UR (RTL) PNG poster renderer (`PosterRenderer.kt`) with Photo Picker compositing (`1080×1080`, `1080×1920`, `1200×628`) and Android share sheet
  - Adaptive launcher icons (`mipmap-anydpi-v26` + monochrome + `mipmap-*` PNGs)
  - Product catalogues & shareable links (`/c/:slug`), marketing copy assistant, CRM/customers/enquiries/orders, voice assistant (STT/TTS), JSON data export & permanent account deletion
  - `sign-release.sh` — local helper to create a private upload keystore outside Git, sign `app-release.aab`, and print SHA-1/SHA-256 for Firebase
- **`cloud-app/`** — Deployed **Google Cloud Run + Cloud Firestore (`dukaanai-db`, `asia-southeast1`) + Firebase Auth** backend & responsive web app (`server.js`, `firestore.rules`, `public/`).
- **`backend/`** — Full self-hosted **TypeScript + Node.js 22 + Fastify 5 + PostgreSQL 16** API (scrypt/JWT auth, `sharp`/Pango posters, PDFKit catalogues, Google Play Billing verification, RBAC admin APIs).
- **`admin-web/`** — Operations dashboard (`/admin/`) for the PostgreSQL backend.
- **`play-store-assets/`** — `ic_launcher_512.png`, `feature_graphic_1024x500.png`, and ready-to-paste Play Store copy (`STORE_LISTING.md`).
- **`docs/`** — Architecture, Setup, API Reference, Privacy Policy Draft, Data Safety Guide, Google Play Release Checklist, Deployment, Cost Estimation, and Security Review.

## Build & Test

### Android App (`android/`)
```bash
# Run JVM unit tests + build debug APK + unsigned Play Store AAB
cd android
gradle testDebugUnitTest assembleDebug bundleRelease --no-daemon

# Sign the Play Store AAB privately on your machine (never commit the .jks file)
./sign-release.sh app/build/outputs/bundle/release/app-release.aab
```

### Self-Hosted PostgreSQL Backend (`backend/`, optional)
See [docs/SETUP.md](docs/SETUP.md) for full details.
```bash
docker compose up -d postgres
cd backend && cp .env.example .env && npm install && npm run db:migrate && npm test
npm run dev
```

## Important Honest Notes (v1.1.0)
- **Sales Accuracy Disclaimer:** Dashboard totals and order summaries reflect information entered by the user and are not independently verified accounting, GST, or tax records.
- **AI Fallback Honesty:** No external LLM API key is configured on the live Cloud Run backend yet, so marketing text generation uses grounded template fallbacks clearly marked `isFallback: true` (no fabricated claims or discounts).
- **Starter Tier Sandbox:** The live Cloud Run service runs in a billing-free sandbox (`--max=1`); upgrade Google Cloud billing before scaling to high public Play Store traffic.
- **Legal Review Required:** Replace the bracketed entity and Grievance Officer placeholders in [docs/PRIVACY_POLICY.md](docs/PRIVACY_POLICY.md) (and review with counsel) before public Google Play launch.
- **GitHub Sync:** See [docs/PLAY_RELEASE_CHECKLIST.md](docs/PLAY_RELEASE_CHECKLIST.md) for the full submission checklist.
