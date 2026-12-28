# DukaanAI — Privacy Policy (Draft for v1.1.0)

> **Important:** Have qualified legal counsel review and complete the bracketed placeholders (your registered business/developer name, postal address, support email, and Grievance Officer contact under India's Digital Personal Data Protection Act, 2023) before public Google Play launch.

**Effective Date:** December 28, 2026

## 1. Who We Are
DukaanAI is operated by **[Developer / Company Name]**, **[City, State, India]**.
Contact / Grievance Officer: **[support@yourdomain.com]**

## 2. Information We Collect
- **Google Account Authentication (Firebase Authentication):** Name, email address, and Google account identifier when you sign in with Google. DukaanAI does **not** receive or store your Google password.
- **Business & Store Content (Cloud Firestore):** Shop name, category, city/address, optional phone/WhatsApp number, product listings, prices, catalogues, poster metadata, customer records, enquiries, orders, and marketing copies you choose to create.
- **Selected Photos:** Images you pick via the Android Photo Picker are used on-device to render promotional posters and are not scanned across your gallery.
- **Voice Input:** Microphone access (`RECORD_AUDIO`) is requested only when you tap the Voice Assistant button to transcribe your command via the device's speech recognition service.
- **Technical & Usage Counters:** Non-advertising operational logs (request timestamps, error codes, feature usage counts, quota tracking) for reliability, security, and abuse prevention.

## 3. Permissions & Data We Do NOT Collect
DukaanAI does **not** access or collect:
- Your phone contact list
- SMS messages
- Call logs
- Background GPS location
- Your full photo gallery

## 4. How We Use Information
- To authenticate your account and isolate your shop's records from other businesses.
- To render promotional posters on your device, build shareable mobile catalogues (`/c/:slug`), manage customers/orders, and generate marketing copy.
- To enforce plan limits, maintain security, and respond to support requests.

We **never sell** your personal or customer data to third parties or advertisers.

## 5. Third-Party Infrastructure
- **Google Cloud Run & Cloud Firestore (`asia-southeast1`):** Hosts the backend API and stores your business records securely.
- **Firebase Authentication:** Manages Google Sign-In and issues short-lived ID tokens verified on every API call.
- **AI Providers (when configured server-side):** When an external AI provider is enabled on the backend, only the prompt needed to draft your marketing text is sent server-side (API keys are never embedded in the app). Customer phone numbers and emails are not sent to AI providers. When no external AI provider is configured, DukaanAI uses grounded on-device/server templates clearly marked as template fallback.

## 6. Security & Accuracy Notice
- All API traffic uses HTTPS encrypted transport (`network_security_config.xml` blocks cleartext HTTP in production).
- Firestore Security Rules restrict access strictly to the authenticated business owner (public catalogue links expose only published catalogue details and products).
- **Important Notice:** Sales totals, dashboards, and summaries reflect information entered manually by the user and are not independently verified accounting, GST, or tax records.

## 7. Data Export & Permanent Account Deletion
- **Export Your Data:** Inside the app, go to **More → Settings & Privacy → Export My Data** to download a JSON copy of your records.
- **Delete Your Account Permanently:** Inside the app, go to **More → Settings & Privacy → Delete Account Permanently** and confirm while signed in. This permanently removes your business profile, products, catalogues, posters, customers, enquiries, orders, and marketing copies from Cloud Firestore.
- **Web Deletion Request:** If you cannot access the app, email **[support@yourdomain.com]** from your signed-in Google email address with the subject **"DukaanAI Account Deletion Request"**. Account data is permanently deleted within 7 days of verification.
