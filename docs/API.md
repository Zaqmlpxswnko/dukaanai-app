# DukaanAI — REST API Reference

Base URL: `/api/v1` (except public HTML pages `/c/:slug`, `/b/:slug`, `/privacy`, and `/admin/`).

Authentication: `Authorization: Bearer <accessToken>` (15-minute HS256 JWT; refresh via `POST /api/v1/auth/refresh` with rotating opaque refresh tokens).

## Health
- `GET /api/v1/health` — Live DB connectivity check.

## Auth
- `POST /api/v1/auth/register` — `{ email, password, fullName, phone?, preferredLanguage, acceptedPrivacyPolicy: true, deviceLabel? }`
- `POST /api/v1/auth/login` — `{ email, password, deviceLabel? }`
- `POST /api/v1/auth/refresh` — `{ refreshToken }` (rotates token; reuse revokes all user sessions)
- `POST /api/v1/auth/logout` — `{ refreshToken? }`
- `POST /api/v1/auth/logout-all` *(auth)*
- `GET /api/v1/auth/me` *(auth)*
- `PATCH /api/v1/auth/preferences` *(auth)*
- `POST /api/v1/auth/change-password` *(auth)*

## Business, Uploads, Team & Referrals
- `POST /api/v1/business` *(auth)* — Create business profile (+ optional `referralCode`)
- `GET /api/v1/business` *(business)* — Profile + live entitlement
- `PATCH /api/v1/business` *(business)*
- `POST /api/v1/uploads/image` *(business, multipart `file`)* — JPEG/PNG/WebP magic-byte validated & EXIF stripped to WebP
- `GET /api/v1/business/team` *(business)*
- `POST /api/v1/business/team/invite` *(owner, plan-gated `max_staff`)*
- `DELETE /api/v1/business/team/:memberId` *(owner)*
- `GET /api/v1/referrals` *(business)*

## Dashboard & Analytics
- `GET /api/v1/dashboard` *(business)* — Totals, 14-day sales trend, recent customers, popular products, recent marketing, quota usage, explicit disclaimer
- `GET /api/v1/analytics?days=7|30|90` *(business)* — Gated to 7d on FREE plan, 30/90d on PRO/BUSINESS

## CRM Customers & Enquiries
- `GET /api/v1/customers?search=&limit=&offset=`
- `POST /api/v1/customers`
- `GET /api/v1/customers/:id`
- `PATCH /api/v1/customers/:id`
- `DELETE /api/v1/customers/:id`
- `GET /api/v1/enquiries?status=`
- `POST /api/v1/enquiries`
- `PATCH /api/v1/enquiries/:id`

## Orders & Reports
- `GET /api/v1/orders?status=&paymentStatus=&search=`
- `POST /api/v1/orders` — Itemized totals calculated server-side
- `GET /api/v1/orders/:id`
- `PATCH /api/v1/orders/:id`
- `DELETE /api/v1/orders/:id`
- `GET /api/v1/orders/export/csv` — Formula-injection-safe CSV download

## Catalogues & Products
- `GET /api/v1/catalogues`
- `POST /api/v1/catalogues` *(quota `max_catalogues`)*
- `GET /api/v1/catalogues/:id`
- `PATCH /api/v1/catalogues/:id`
- `DELETE /api/v1/catalogues/:id`
- `POST /api/v1/catalogues/:id/export-pdf` — Generates downloadable multi-page PDF
- `POST /api/v1/catalogues/:id/share`
- `GET /api/v1/products?catalogueId=&category=&search=`
- `POST /api/v1/products` *(quota `max_products`)*
- `POST /api/v1/products/bulk` *(up to 50 items)*
- `PATCH /api/v1/products/:id`
- `DELETE /api/v1/products/:id`

## AI Poster Generator
- `GET /api/v1/posters/templates?category=`
- `GET /api/v1/posters`
- `POST /api/v1/posters/generate` — Renders real PNG (EN/HI/UR), enforces quota, premium lock, and FREE watermark server-side
- `PATCH /api/v1/posters/:id` — Re-renders edited copy/colors without burning quota
- `POST /api/v1/posters/:id/share`
- `DELETE /api/v1/posters/:id`

## AI Marketing & Voice Assistant
- `GET /api/v1/marketing/history`
- `POST /api/v1/marketing/generate` — `whatsapp | instagram | product_description | festival_ad | business_description | campaign_ideas`; returns honest `meta.isFallback`
- `DELETE /api/v1/marketing/:id`
- `POST /api/v1/ai/voice-command` — Returns intent, spokenReply, and `requiresConfirmation: true` for mutating intents

## Subscriptions & Google Play Billing
- `GET /api/v1/subscriptions/plans` — Public configurable plans (no hardcoded client prices)
- `GET /api/v1/subscriptions/current` *(business)*
- `POST /api/v1/subscriptions/verify-google-play` *(owner)* — Verifies token server-side & prevents cross-business token reuse
- `POST /api/v1/subscriptions/rtdn` *(token header `x-rtdn-token`)* — Play Real-Time Developer Notification webhook

## Privacy & Support
- `GET /api/v1/privacy/policy`
- `GET /api/v1/privacy/export` *(auth)* — JSON portability archive
- `DELETE /api/v1/privacy/account` *(auth)* — Password + `"DELETE"` confirmation cascade
- `POST /api/v1/support/tickets` *(auth)*

## Admin Console (DB-verified `role = 'admin'` required)
- `GET /api/v1/admin/overview`
- `GET /api/v1/admin/users?search=`
- `PATCH /api/v1/admin/users/:id`
- `GET /api/v1/admin/plans`
- `PATCH /api/v1/admin/plans/:code`
- `GET /api/v1/admin/feature-flags`
- `PATCH /api/v1/admin/feature-flags/:key`
- `GET /api/v1/admin/tickets`
- `PATCH /api/v1/admin/tickets/:id`
- `GET /api/v1/admin/audit-logs`

## Public Web Pages
- `GET /c/:slug` — Shareable mobile-first product catalogue
- `GET /b/:slug` — Shareable business profile
- `GET /privacy` — Public privacy policy page
