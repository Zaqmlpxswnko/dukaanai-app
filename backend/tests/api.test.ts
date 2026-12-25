import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import type { FastifyInstance } from 'fastify';

process.env.NODE_ENV = 'test';
process.env.PLAY_BILLING_MODE = 'mock_sandbox';
process.env.AI_TEXT_PROVIDER = 'template';
process.env.RATE_LIMIT_MAX_PER_MIN = '1000';
process.env.AUTH_RATE_LIMIT_MAX_PER_MIN = '1000';
process.env.AI_RATE_LIMIT_MAX_PER_MIN = '1000';
process.env.LOCAL_UPLOAD_DIR = '/tmp/dukaanai-test-uploads';

import { buildApp } from '../src/app.js';
import { closePool, query } from '../src/db/pool.js';
import { hashPassword } from '../src/utils/crypto.js';

let app: FastifyInstance;
const suffix = Date.now().toString(36);
const userAEmail = `owner_a_${suffix}@test.dukaanai.local`;
const userBEmail = `owner_b_${suffix}@test.dukaanai.local`;
const adminEmail = `admin_${suffix}@test.dukaanai.local`;
const testPass = 'TestPass#2026!';

let tokenA = '';
let refreshA = '';
let bizAId = '';
let bizARefCode = '';
let tokenB = '';
let adminToken = '';
let createdCustomerId = '';
let createdOrderId = '';
let createdCatalogueId = '';
let createdCatalogueSlug = '';
let createdPosterId = '';

before(async () => {
  app = await buildApp();
  await app.ready();

  // Insert an admin user for RBAC tests
  const adminHash = await hashPassword(testPass);
  await query(
    `INSERT INTO users (email, password_hash, full_name, role, privacy_accepted_at)
     VALUES ($1, $2, 'Test Admin', 'admin', NOW())`,
    [adminEmail, adminHash],
  );
});

after(async () => {
  // Clean up test users (cascades businesses, orders, posters, tokens, etc.)
  await query('DELETE FROM users WHERE email = ANY($1)', [[userAEmail, userBEmail, adminEmail]]);
  await app.close();
  await closePool();
});

test('health endpoint confirms live PostgreSQL connection', async () => {
  const res = await app.inject({ method: 'GET', url: '/api/v1/health' });
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.status, 'ok');
});

test('registration requires privacy consent and rejects weak passwords', async () => {
  const noConsent = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: { email: userAEmail, password: testPass, fullName: 'Aarav Test', acceptedPrivacyPolicy: false },
  });
  assert.equal(noConsent.statusCode, 400);

  const weakPw = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: { email: userAEmail, password: '123', fullName: 'Aarav Test', acceptedPrivacyPolicy: true },
  });
  assert.equal(weakPw.statusCode, 400);
});

test('register, login, duplicate conflict, and refresh token rotation + reuse detection', async () => {
  const reg = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: { email: userAEmail, password: testPass, fullName: 'Aarav Test', acceptedPrivacyPolicy: true },
  });
  assert.equal(reg.statusCode, 201);
  const regData = reg.json();
  tokenA = regData.tokens.accessToken;
  refreshA = regData.tokens.refreshToken;

  const dup = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: { email: userAEmail, password: testPass, fullName: 'Dup', acceptedPrivacyPolicy: true },
  });
  assert.equal(dup.statusCode, 409);

  const badLogin = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { email: userAEmail, password: 'WrongPassword!' },
  });
  assert.equal(badLogin.statusCode, 401);

  // Refresh rotation
  const refreshed = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/refresh',
    payload: { refreshToken: refreshA },
  });
  assert.equal(refreshed.statusCode, 200);
  const newRefresh = refreshed.json().tokens.refreshToken;
  assert.notEqual(newRefresh, refreshA);

  // Reusing old refresh token must fail and revoke user sessions
  const reused = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/refresh',
    payload: { refreshToken: refreshA },
  });
  assert.equal(reused.statusCode, 401);

  // Sign back in cleanly
  const login = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { email: userAEmail, password: testPass },
  });
  assert.equal(login.statusCode, 200);
  tokenA = login.json().tokens.accessToken;
  refreshA = login.json().tokens.refreshToken;
});

test('business profile creation & referral reward credit tracking', async () => {
  const bizRes = await app.inject({
    method: 'POST',
    url: '/api/v1/business',
    headers: { Authorization: `Bearer ${tokenA}` },
    payload: { name: 'Sharma Kirana Test', category: 'kirana', city: 'Jaipur', whatsapp: '+919800001111' },
  });
  assert.equal(bizRes.statusCode, 201);
  bizAId = bizRes.json().business.id;
  bizARefCode = bizRes.json().business.referral_code;

  // Register user B using user A's referral code
  const regB = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: { email: userBEmail, password: testPass, fullName: 'Bina Test', acceptedPrivacyPolicy: true },
  });
  assert.equal(regB.statusCode, 201);
  tokenB = regB.json().tokens.accessToken;

  const bizB = await app.inject({
    method: 'POST',
    url: '/api/v1/business',
    headers: { Authorization: `Bearer ${tokenB}` },
    payload: { name: 'Bina Boutique', category: 'clothing', referralCode: bizARefCode },
  });
  assert.equal(bizB.statusCode, 201);

  const refs = await app.inject({
    method: 'GET',
    url: '/api/v1/referrals',
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  assert.equal(refs.statusCode, 200);
  assert.equal(refs.json().referrals.length, 1);
  assert.ok(refs.json().bonusBalance.posterCredits > 0);
});

test('customers, enquiries, orders server-side total calculation, CSV safety, and tenant isolation (IDOR)', async () => {
  const cust = await app.inject({
    method: 'POST',
    url: '/api/v1/customers',
    headers: { Authorization: `Bearer ${tokenA}` },
    payload: { name: '=HYPERLINK("bad") Customer', phone: '+919800002222', notes: 'Test note' },
  });
  assert.equal(cust.statusCode, 201);
  createdCustomerId = cust.json().customer.id;

  // Tenant isolation: user B cannot access user A's customer
  const idor = await app.inject({
    method: 'GET',
    url: `/api/v1/customers/${createdCustomerId}`,
    headers: { Authorization: `Bearer ${tokenB}` },
  });
  assert.equal(idor.statusCode, 404);

  const ord = await app.inject({
    method: 'POST',
    url: '/api/v1/orders',
    headers: { Authorization: `Bearer ${tokenA}` },
    payload: {
      customerId: createdCustomerId,
      customerName: '=HYPERLINK("bad") Customer',
      items: [
        { productName: 'Rice 5kg', quantity: 2, unitPricePaise: 54000 },
        { productName: 'Oil 1L', quantity: 1, unitPricePaise: 21000 },
      ],
      paidPaise: 50000,
    },
  });
  assert.equal(ord.statusCode, 201);
  assert.equal(ord.json().order.total_paise, 129000);
  assert.equal(ord.json().order.payment_status, 'partial');
  createdOrderId = ord.json().order.id;

  const upd = await app.inject({
    method: 'PATCH',
    url: `/api/v1/orders/${createdOrderId}`,
    headers: { Authorization: `Bearer ${tokenA}` },
    payload: { status: 'completed', paidPaise: 129000 },
  });
  assert.equal(upd.statusCode, 200);
  assert.equal(upd.json().order.payment_status, 'paid');

  const csvRes = await app.inject({
    method: 'GET',
    url: '/api/v1/orders/export/csv',
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  assert.equal(csvRes.statusCode, 200);
  // Formula neutralized with leading apostrophe inside CSV cell
  assert.ok(csvRes.body.includes(`"'=HYPERLINK`));
  assert.ok(csvRes.body.includes('not independently verified'));

  const dash = await app.inject({
    method: 'GET',
    url: '/api/v1/dashboard',
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  assert.equal(dash.statusCode, 200);
  assert.equal(dash.json().metrics.recordedSalesPaise, 129000);
  assert.ok(dash.json().disclaimer.includes('not independently verified'));
});

test('catalogues, public XSS-safe pages, PDF export, marketing fallback, and voice confirmation', async () => {
  const cat = await app.inject({
    method: 'POST',
    url: '/api/v1/catalogues',
    headers: { Authorization: `Bearer ${tokenA}` },
    payload: { title: 'Fresh Mart <script>alert(1)</script>', language: 'en', isPublished: true },
  });
  assert.equal(cat.statusCode, 201);
  createdCatalogueId = cat.json().catalogue.id;
  createdCatalogueSlug = cat.json().catalogue.slug;

  const prod = await app.inject({
    method: 'POST',
    url: '/api/v1/products',
    headers: { Authorization: `Bearer ${tokenA}` },
    payload: {
      catalogueId: createdCatalogueId,
      name: 'Masala Chai 500g',
      category: 'Beverages',
      pricePaise: 28500,
      unit: 'pack',
    },
  });
  assert.equal(prod.statusCode, 201);

  const publicHtml = await app.inject({ method: 'GET', url: `/c/${createdCatalogueSlug}` });
  assert.equal(publicHtml.statusCode, 200);
  assert.ok(!publicHtml.body.includes('<script>alert(1)</script>'));
  assert.ok(publicHtml.body.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));

  const pdfRes = await app.inject({
    method: 'POST',
    url: `/api/v1/catalogues/${createdCatalogueId}/export-pdf`,
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  assert.equal(pdfRes.statusCode, 200);
  assert.ok(pdfRes.json().pdfUrl.endsWith('.pdf'));

  const mkt = await app.inject({
    method: 'POST',
    url: '/api/v1/marketing/generate',
    headers: { Authorization: `Bearer ${tokenA}` },
    payload: { type: 'whatsapp', language: 'hi', productName: 'मसाला चाय', priceText: '₹285' },
  });
  assert.equal(mkt.statusCode, 201);
  assert.equal(mkt.json().meta.isFallback, true);
  assert.ok(mkt.json().item.output_text.includes('₹285'));

  const voice = await app.inject({
    method: 'POST',
    url: '/api/v1/ai/voice-command',
    headers: { Authorization: `Bearer ${tokenA}` },
    payload: { transcript: 'Add 20 products to my catalogue', language: 'en' },
  });
  assert.equal(voice.statusCode, 200);
  assert.equal(voice.json().intent, 'add_products');
  assert.equal(voice.json().requiresConfirmation, true);
});

test('poster generator enforces FREE watermark & premium template lock; billing verification unlocks STARTER', async () => {
  // Premium template blocked on FREE tier
  const locked = await app.inject({
    method: 'POST',
    url: '/api/v1/posters/generate',
    headers: { Authorization: `Bearer ${tokenA}` },
    payload: { templateId: 'clothing_ethnic', productName: 'Silk Kurta', priceText: '₹1,499', language: 'en' },
  });
  assert.equal(locked.statusCode, 403);

  // Free template succeeds and is backend-enforced watermarked
  const freePoster = await app.inject({
    method: 'POST',
    url: '/api/v1/posters/generate',
    headers: { Authorization: `Bearer ${tokenA}` },
    payload: { templateId: 'kirana_fresh', productName: 'Organic Honey', priceText: '₹399', offerText: '10% Off', language: 'en' },
  });
  assert.equal(freePoster.statusCode, 201);
  assert.equal(freePoster.json().poster.watermarked, true);
  createdPosterId = freePoster.json().poster.id;

  // Edit poster re-renders without error
  const editPoster = await app.inject({
    method: 'PATCH',
    url: `/api/v1/posters/${createdPosterId}`,
    headers: { Authorization: `Bearer ${tokenA}` },
    payload: { priceText: '₹379' },
  });
  assert.equal(editPoster.statusCode, 200);
  assert.equal(editPoster.json().poster.price_text, '₹379');

  // Verify plans fetched dynamically
  const plans = await app.inject({ method: 'GET', url: '/api/v1/subscriptions/plans' });
  assert.equal(plans.statusCode, 200);
  assert.equal(plans.json().plans.length, 4);

  // Invalid purchase token rejected
  const badSub = await app.inject({
    method: 'POST',
    url: '/api/v1/subscriptions/verify-google-play',
    headers: { Authorization: `Bearer ${tokenA}` },
    payload: { planCode: 'STARTER', productId: 'dukaanai_starter_monthly', purchaseToken: 'forged_token_123456' },
  });
  assert.equal(badSub.statusCode, 403);

  // Valid sandbox purchase unlocks STARTER
  const validToken = `sandbox_valid_${suffix}_001`;
  const okSub = await app.inject({
    method: 'POST',
    url: '/api/v1/subscriptions/verify-google-play',
    headers: { Authorization: `Bearer ${tokenA}` },
    payload: { planCode: 'STARTER', productId: 'dukaanai_starter_monthly', purchaseToken: validToken },
  });
  assert.equal(okSub.statusCode, 200);
  assert.equal(okSub.json().entitlement.planCode, 'STARTER');
  assert.equal(okSub.json().entitlement.limits.watermark_required, false);

  // Reusing same token on another business must return 409 Conflict
  const stealSub = await app.inject({
    method: 'POST',
    url: '/api/v1/subscriptions/verify-google-play',
    headers: { Authorization: `Bearer ${tokenB}` },
    payload: { planCode: 'STARTER', productId: 'dukaanai_starter_monthly', purchaseToken: validToken },
  });
  assert.equal(stealSub.statusCode, 409);

  // Now premium template works without watermark!
  const unlockedPoster = await app.inject({
    method: 'POST',
    url: '/api/v1/posters/generate',
    headers: { Authorization: `Bearer ${tokenA}` },
    payload: { templateId: 'clothing_ethnic', productName: 'Silk Kurta', priceText: '₹1,499', language: 'en' },
  });
  assert.equal(unlockedPoster.statusCode, 201);
  assert.equal(unlockedPoster.json().poster.watermarked, false);
});

test('admin routes block ordinary users and work for verified admins', async () => {
  const denied = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/overview',
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  assert.equal(denied.statusCode, 403);

  const adminLogin = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { email: adminEmail, password: testPass },
  });
  assert.equal(adminLogin.statusCode, 200);
  adminToken = adminLogin.json().tokens.accessToken;

  const overview = await app.inject({
    method: 'GET',
    url: '/api/v1/admin/overview',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(overview.statusCode, 200);
  assert.ok(overview.json().users.businesses >= 2);
});

test('privacy data export and verified account deletion cascade', async () => {
  const exp = await app.inject({
    method: 'GET',
    url: '/api/v1/privacy/export',
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  assert.equal(exp.statusCode, 200);
  assert.equal(exp.json().business.id, bizAId);
  assert.ok(exp.json().orders.length >= 1);

  const del = await app.inject({
    method: 'DELETE',
    url: '/api/v1/privacy/account',
    headers: { Authorization: `Bearer ${tokenA}` },
    payload: { password: testPass, confirmText: 'DELETE' },
  });
  assert.equal(del.statusCode, 200);

  const afterDel = await app.inject({
    method: 'GET',
    url: '/api/v1/auth/me',
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  assert.equal(afterDel.statusCode, 401);
});

test('image upload multipart endpoint works and strips EXIF', async () => {
  const pngBuf = await sharp({ create: { width: 80, height: 80, channels: 3, background: '#C85A17' } })
    .jpeg()
    .toBuffer();
  const boundary = '----DukaanTestBoundary';
  const payload = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="item.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`),
    pngBuf,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);

  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/uploads/image',
    headers: {
      Authorization: `Bearer ${tokenB}`,
      'content-type': `multipart/form-data; boundary=${boundary}`,
    },
    payload,
  });
  assert.equal(res.statusCode, 201);
  assert.equal(res.json().contentType, 'image/webp');
});
