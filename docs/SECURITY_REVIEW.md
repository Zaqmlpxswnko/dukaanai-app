# DukaanAI — Security Review & Hardening Summary

## Controls Implemented & Verified

| Domain | Control | Verified? |
|---|---|---|
| Passwords | Node `crypto.scrypt` with random 16-byte per-user salt & `timingSafeEqual` | Yes (unit test) |
| Sessions | 15-min HS256 JWT + opaque rotating refresh tokens stored SHA-256 hashed; reuse revokes all sessions | Yes (API test) |
| Multi-tenant IDOR | All customer/order/catalogue/product/poster/marketing queries filter strictly by `business_id` | Yes (API test) |
| Admin RBAC | Every `/api/v1/admin/*` route re-checks `users.role === 'admin'` and `is_active` in PostgreSQL | Yes (API test) |
| AI Secret Hygiene | Zero LLM keys in Android codebase; all keys env-only on backend | Yes |
| File Upload Safety | Magic-byte MIME verification (JPEG/PNG/WebP), size limit, sharp decode & WebP re-encode (strips EXIF & blocks polyglots), path traversal guard | Yes (unit + API test) |
| Injection Defense | 100% parameterized SQL (`pg`), Zod validation on inputs, `escapeHtml`/`escapeXml` on public HTML & SVG posters, CSV formula neutralization (`=`, `+`, `-`, `@`) | Yes (unit + API test) |
| Billing Integrity | Pricing/limits/watermarks/premium locks enforced server-side; `mock_sandbox` rejected in `NODE_ENV=production`; cross-business token reuse blocked (`409`) | Yes (API test) |
| Android Transport & Storage | HTTPS-only `network_security_config.xml` (except localhost/emulator), `allowBackup="false"`, `EncryptedSharedPreferences`, redacted HTTP logging | Yes |
| Privacy & DPDP | Minimal permissions (`INTERNET`, `ACCESS_NETWORK_STATE`, `RECORD_AUDIO` only on mic tap), Photo Picker (no storage perms), JSON export, password-confirmed account deletion cascade | Yes (API test) |

## Remaining Pre-Launch Hardening Items (Before Public Scale)
1. **Strict CSP header** via Nginx/Caddy/Cloudflare for `/admin/` and public `/c/:slug` pages.
2. **External email verification & password reset flow** (requires transactional SMTP/SES/Resend integration).
3. **Google Sign-In ID token verification** if social login is enabled.
4. **Redis-backed distributed rate limiting** if running multiple backend replicas behind a load balancer.
5. **Independent penetration test** before handling large paid merchant volumes.
6. **Note on `npm audit`:** `backend/package.json` depends on `pdfkit@0.15.2` / transitive deps which triggered npm warnings — review & upgrade transitive packages before production launch.
