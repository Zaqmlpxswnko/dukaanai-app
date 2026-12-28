# DukaanAI — Google Play Release Checklist (v1.1.0)

## 1. Signing & Build Configuration
- [x] Adaptive launcher icons (`mipmap-anydpi-v26` + legacy `mipmap-*` PNGs) and Android 13+ monochrome icon included.
- [x] R8 minification & resource shrinking enabled (`isMinifyEnabled = true`, `isShrinkResources = true`).
- [x] Live HTTPS Cloud Run API configured (`https://dukaanai-724246615111.asia-southeast1.run.app/`).
- [x] Play Store 512×512 icon & 1024×500 feature graphic created in `play-store-assets/`.
- [x] Privacy Policy & Data Safety docs updated for v1.1.0 (Firebase Auth + Firestore + Cloud Run).
- [ ] Run `./android/sign-release.sh` on your computer to generate `dukaanai-upload.jks` (never commit to Git) and sign `app-release.aab`.
- [ ] Enroll in **Play App Signing** in Google Play Console when creating the app (`com.dukaanai.app`).
- [ ] Add **both** your upload key SHA-1/SHA-256 and **Play App Signing** SHA-1/SHA-256 (from Play Console → Setup → App integrity) to Firebase Console → Project settings → `com.dukaanai.app` (`composite-scope-dg33w`).

## 2. Backend & Scaling Readiness
- [x] Live Cloud Run service deployed (`asia-southeast1`) with Firebase ID token verification & Firestore Security Rules released (independently re-audited **4/5**).
- [x] Live Privacy Policy & Account Deletion page hosted at `https://dukaanai-724246615111.asia-southeast1.run.app/privacy`.
- [ ] Before high public traffic, upgrade Google Cloud billing beyond the Starter Tier free sandbox (`--max=1`) and configure auto-scaling + monitoring alerts.
- [ ] (Optional) Configure an external LLM API key server-side (currently grounded local templates with `isFallback: true`).
- [ ] (Optional, for paid plans) Configure Google Play Console subscription SKUs (`dukaanai_starter_monthly`, `dukaanai_pro_monthly`, `dukaanai_business_monthly`), service account verification, and RTDN Pub/Sub webhook.

## 3. Store Listing & Compliance
- [ ] Replace bracketed placeholders in `docs/PRIVACY_POLICY.md` (legal name, address, Grievance Officer email under DPDP Act 2023) after legal review and redeploy `/privacy`.
- [ ] Fill out Data Safety using `docs/DATA_SAFETY.md` and link `https://dukaanai-724246615111.asia-southeast1.run.app/privacy` for both Privacy Policy and Account Deletion URL.
- [ ] Upload `play-store-assets/ic_launcher_512.png`, `play-store-assets/feature_graphic_1024x500.png`, and at least 2 real phone screenshots captured on a device/emulator (see `play-store-assets/STORE_LISTING.md` for copy).
- [ ] Complete Content Rating (IARC), Target Audience (18+ business owners), and App Access declarations (note Google Sign-In required).

## 4. Rollout & Verification
- [ ] Upload signed `app-release-signed.aab` to **Internal Testing** first and verify on a real Android phone: Google Sign-In, poster creation & share, catalogue link `/c/:slug`, Voice Assistant mic permission/STT, export JSON, and account deletion.
- [ ] Promote through **Closed Testing** (if required for new personal Play accounts: 12+ testers for 14 days) → **Staged Production Rollout**.
- [ ] Monitor Android Vitals, Cloud Run logs, and Firestore usage quotas.
