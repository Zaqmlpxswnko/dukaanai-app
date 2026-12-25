# DukaanAI — Privacy Policy (Draft)

> **Important:** Have qualified legal counsel review and tailor this draft (adding your registered entity name, physical address, and Grievance Officer contact under India's Digital Personal Data Protection Act, 2023) before publishing on Google Play.

**Effective Date:** December 25, 2026

## 1. Information We Collect
- **Account information:** Name, email address, optional phone number, preferred language, and securely hashed password (`scrypt`).
- **Business & store content:** Shop name, category, city/address, product photos, prices, catalogues, posters, customer records, enquiries, and orders you voluntarily enter.
- **Technical & usage logs:** Privacy-conscious operational events (e.g. poster generated, feature used), AI token counts, latency, and hashed IP addresses for abuse prevention and security auditing.

## 2. Permissions & Data We Do NOT Collect
DukaanAI does **not** access your:
- Contact list
- SMS messages
- Call logs
- Background GPS location
- Full photo gallery (we use the system Android Photo Picker for selected images only)

Microphone access (`RECORD_AUDIO`) is requested **only** when you tap the Voice Assistant button and is used solely to transcribe your command.

## 3. How We Use Information
- To render promotional posters, generate marketing copy, create shareable catalogues/PDFs, and track orders/customers.
- To verify subscriptions via Google Play Billing and enforce plan quotas.
- To prevent fraud, rate-limit abuse, and maintain service reliability.

We **never sell** your personal or customer data to third parties or data brokers.

## 4. Third-Party Processors
- **Hosting & Database:** Managed cloud infrastructure & PostgreSQL database.
- **Object Storage:** S3-compatible encrypted storage for uploaded photos and generated posters/PDFs.
- **AI Providers:** When configured on our server, prompts needed to fulfill your marketing/voice request are sent server-side (API keys are never exposed in the app). No customer phone numbers or emails are sent to AI providers.
- **Google Play Billing:** Handles subscription payments directly; DukaanAI never receives your card or UPI credentials.

## 5. Data Security
- TLS/HTTPS encrypted transport enforced in production.
- Encrypted local token storage (`EncryptedSharedPreferences`) on Android.
- Rotating refresh tokens stored as SHA-256 hashes server-side.
- Uploaded images validated by magic bytes and re-encoded to strip EXIF metadata.

## 6. Accuracy Notice
Sales dashboards, totals, and reports reflect information entered by the user and are not independently verified accounting or tax records.

## 7. Your Rights (Access, Export & Deletion)
- **Export:** Download a complete JSON copy of your account and business records via *Settings & Privacy → Export My Data*.
- **Delete:** Permanently delete your account and cascading business records via *Settings & Privacy → Delete Account Permanently* (requires password confirmation).
