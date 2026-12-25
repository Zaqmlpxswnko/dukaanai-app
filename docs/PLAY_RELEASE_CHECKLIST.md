# DukaanAI — Google Play Release Checklist

## 1. Signing & Build Configuration
- [ ] Generate a production upload keystore outside source control (`keytool -genkey -v -keystore dukaanai-upload.jks ...`).
- [ ] Enable **Play App Signing** in Google Play Console.
- [ ] Supply `DUKAANAI_KEYSTORE_PATH`, `DUKAANAI_KEYSTORE_PASSWORD`, `DUKAANAI_KEY_ALIAS`, `DUKAANAI_KEY_PASSWORD`, and `DUKAANAI_API_BASE_URL` (HTTPS) via CI secrets.
- [ ] Run `gradle bundleRelease` to build the signed `.aab` with R8 minification and resource shrinking enabled.
- [ ] Test the release build (NOT debug) on both a recent Android 14/15 device and a low-RAM Android 9/10 device.

## 2. Backend & Billing Readiness
- [ ] Deploy backend with `NODE_ENV=production`, HTTPS `PUBLIC_BASE_URL`, `PLAY_BILLING_MODE=google_play`, strong 48-byte `JWT_ACCESS_SECRET` & `JWT_REFRESH_PEPPER`, and `STORAGE_PROVIDER=s3`.
- [ ] Configure Google Play Console subscription products matching `subscription_plans.play_product_id` (`dukaanai_starter_monthly`, `dukaanai_pro_monthly`, `dukaanai_business_monthly`) and base plans.
- [ ] Upload Google Play Service Account JSON to backend secret manager (`GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`).
- [ ] Configure RTDN Pub/Sub push webhook pointing to `https://<api>/api/v1/subscriptions/rtdn` with `x-rtdn-token`.
- [ ] Test purchase, grace period, cancellation, expiry downgrade, and duplicate-token rejection using Play license testers.

## 3. Store Listing & Compliance
- [ ] Legal review of `docs/PRIVACY_POLICY.md` and host live at `https://<domain>/privacy`.
- [ ] Complete Data Safety section using `docs/DATA_SAFETY.md` (declare account deletion path).
- [ ] Upload 512×512 hi-res icon, 1024×500 feature graphic, and real screenshots in English, Hindi, and Urdu.
- [ ] Complete Content Rating (IARC) questionnaire and Target Audience declaration (Adults / business owners, 18+).
- [ ] Ensure no misleading claims, fake reviews, or unverified sales assertions appear in store copy.

## 4. Rollout & Monitoring
- [ ] Launch to **Internal Testing** → **Closed Testing** → **Staged Production Rollout** (5% → 20% → 50% → 100%).
- [ ] Monitor crashes (Android Vitals), API 5xx errors, AI latency/spend in `/admin/`, and support tickets.
