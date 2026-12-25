import type { FastifyInstance } from 'fastify';
import { query } from '../../db/pool.js';
import { escapeHtml, formatInr, safeHexColor } from '../../utils/sanitize.js';
import { isFeatureEnabled } from '../../middleware/auth.js';

function sharedStyles(accent: string): string {
  return `
    :root { --accent: ${accent}; --bg: #faf8f4; --surface: #ffffff; --ink: #171b19; --muted: #5f6662; --line: #e6e2d8; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, 'Noto Sans', 'Noto Sans Devanagari', 'Noto Naskh Arabic', sans-serif; background: var(--bg); color: var(--ink); line-height: 1.5; }
    .wrap { max-width: 960px; margin: 0 auto; padding: 20px 16px 64px; }
    header.hero { background: var(--accent); color: #fff; border-radius: 18px; padding: 28px 24px; margin-bottom: 24px; }
    header.hero h1 { margin: 0 0 8px; font-size: clamp(1.5rem, 3.5vw, 2.2rem); letter-spacing: -0.02em; }
    header.hero p { margin: 0; opacity: 0.92; max-width: 64ch; }
    .meta { margin-top: 14px; display: flex; flex-wrap: wrap; gap: 10px; font-size: 0.9rem; opacity: 0.95; }
    .btn { display: inline-flex; align-items: center; gap: 6px; padding: 10px 16px; border-radius: 10px; text-decoration: none; font-weight: 600; font-size: 0.92rem; transition: opacity .15s ease; }
    .btn-primary { background: var(--accent); color: #fff; }
    .btn-light { background: #fff; color: var(--accent); }
    .btn:hover { opacity: 0.9; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 16px; }
    .card { background: var(--surface); border: 1px solid var(--line); border-radius: 14px; overflow: hidden; display: flex; flex-direction: column; }
    .thumb { width: 100%; height: 190px; object-fit: cover; background: #efebe3; display: flex; align-items: center; justify-content: center; color: var(--accent); font-size: 2.5rem; font-weight: 700; }
    .card-body { padding: 14px; display: flex; flex-direction: column; flex: 1; gap: 8px; }
    .cat-title { margin: 28px 0 12px; font-size: 1rem; letter-spacing: 0.06em; text-transform: uppercase; color: var(--accent); }
    .price { font-size: 1.15rem; font-weight: 700; color: var(--accent); font-variant-numeric: tabular-nums; }
    .muted { color: var(--muted); font-size: 0.9rem; }
    .out { color: #b91c1c; font-weight: 600; font-size: 0.85rem; }
    footer { text-align: center; margin-top: 40px; padding-top: 20px; border-top: 1px solid var(--line); color: var(--muted); font-size: 0.85rem; }
    .empty { padding: 48px 20px; text-align: center; background: var(--surface); border: 1px solid var(--line); border-radius: 14px; color: var(--muted); }
  `;
}

export async function publicPagesRoutes(app: FastifyInstance): Promise<void> {
  // Shareable mobile-friendly public catalogue page
  app.get('/c/:slug', async (request, reply) => {
    if (!(await isFeatureEnabled('public_catalogues_enabled'))) {
      return reply.code(503).type('text/html').send('<h1>Catalogue viewing is temporarily unavailable.</h1>');
    }
    const { slug } = request.params as { slug: string };
    const catRes = await query<{
      id: string;
      business_id: string;
      title: string;
      description: string;
      language: 'en' | 'hi' | 'ur';
      is_published: boolean;
      pdf_url: string | null;
      biz_name: string;
      biz_slug: string;
      biz_phone: string | null;
      biz_whatsapp: string | null;
      biz_city: string | null;
      brand_color: string;
      watermark_required: boolean;
    }>(
      `SELECT c.id, c.business_id, c.title, c.description, c.language, c.is_published, c.pdf_url,
              b.name AS biz_name, b.slug AS biz_slug, b.phone AS biz_phone, b.whatsapp AS biz_whatsapp,
              b.city AS biz_city, b.brand_color,
              COALESCE((p.limits_json->>'watermark_required')::boolean, TRUE) AS watermark_required
       FROM catalogues c
       JOIN businesses b ON b.id = c.business_id
       LEFT JOIN subscriptions s ON s.business_id = b.id
       LEFT JOIN subscription_plans p ON p.code = s.plan_code
       WHERE c.slug = $1 AND c.is_published = TRUE`,
      [slug],
    );

    const cat = catRes.rows[0];
    if (!cat) {
      return reply.code(404).type('text/html').send(`<!doctype html><html><head><title>Catalogue Not Found</title></head><body style="font-family:system-ui;padding:48px;text-align:center;"><h1>Catalogue not found</h1><p>This catalogue may be private or no longer available.</p></body></html>`);
    }

    await query('UPDATE catalogues SET view_count = view_count + 1 WHERE id = $1', [cat.id]).catch(() => {});

    const productsRes = await query<{
      name: string;
      description: string;
      category: string;
      price_paise: number;
      unit: string;
      image_urls: string[];
      is_available: boolean;
    }>(
      `SELECT name, description, category, price_paise, unit, image_urls, is_available
       FROM products WHERE catalogue_id = $1 AND business_id = $2
       ORDER BY category ASC, sort_order ASC, created_at DESC`,
      [cat.id, cat.business_id],
    );

    const grouped = new Map<string, typeof productsRes.rows>();
    for (const p of productsRes.rows) {
      const k = p.category || 'General';
      if (!grouped.has(k)) grouped.set(k, []);
      grouped.get(k)!.push(p);
    }

    const accent = safeHexColor(cat.brand_color);
    const waDigits = (cat.biz_whatsapp || cat.biz_phone || '').replace(/[^\d]/g, '');
    const dir = cat.language === 'ur' ? 'rtl' : 'ltr';

    let sectionsHtml = '';
    if (productsRes.rows.length === 0) {
      sectionsHtml = `<div class="empty">No products have been added to this catalogue yet.</div>`;
    } else {
      for (const [category, items] of grouped.entries()) {
        const cards = items
          .map((item) => {
            const img = Array.isArray(item.image_urls) ? item.image_urls[0] : null;
            const safeImg = img && /^https?:\/\/|^\/uploads\//.test(img) ? escapeHtml(img) : '';
            const priceLabel = escapeHtml(formatInr(item.price_paise));
            const waText = encodeURIComponent(`Hi ${cat.biz_name}, I'm interested in ${item.name} (${formatInr(item.price_paise)}/${item.unit}).`);
            return `
              <article class="card">
                ${safeImg ? `<img class="thumb" src="${safeImg}" alt="${escapeHtml(item.name)}" loading="lazy">` : `<div class="thumb">${escapeHtml((item.name[0] || 'P').toUpperCase())}</div>`}
                <div class="card-body">
                  <strong>${escapeHtml(item.name)}</strong>
                  ${item.description ? `<p class="muted" style="margin:0;">${escapeHtml(item.description)}</p>` : ''}
                  <div style="margin-top:auto;display:flex;align-items:baseline;justify-content:space-between;gap:8px;">
                    <span class="price">${priceLabel}</span>
                    <span class="muted">per ${escapeHtml(item.unit)}</span>
                  </div>
                  ${!item.is_available ? `<span class="out">Currently out of stock</span>` : waDigits ? `<a class="btn btn-primary" style="justify-content:center;" href="https://wa.me/${waDigits}?text=${waText}" target="_blank" rel="noopener">Order on WhatsApp</a>` : ''}
                </div>
              </article>
            `;
          })
          .join('');
        sectionsHtml += `<h2 class="cat-title">${escapeHtml(category)}</h2><div class="grid">${cards}</div>`;
      }
    }

    const html = `<!doctype html>
<html lang="${cat.language}" dir="${dir}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${escapeHtml(cat.title)} — ${escapeHtml(cat.biz_name)}</title>
  <meta name="description" content="${escapeHtml(cat.description || `Browse products and prices from ${cat.biz_name}.`)}">
  <style>${sharedStyles(accent)}</style>
</head>
<body>
  <main class="wrap">
    <header class="hero">
      <h1>${escapeHtml(cat.title)}</h1>
      <p><a href="/b/${encodeURIComponent(cat.biz_slug)}" style="color:#fff;text-decoration:underline;">${escapeHtml(cat.biz_name)}</a>${cat.biz_city ? ` • ${escapeHtml(cat.biz_city)}` : ''}</p>
      ${cat.description ? `<p style="margin-top:8px;">${escapeHtml(cat.description)}</p>` : ''}
      <div class="meta">
        ${waDigits ? `<a class="btn btn-light" href="https://wa.me/${waDigits}" target="_blank" rel="noopener">Message on WhatsApp</a>` : ''}
        ${cat.pdf_url && /^https?:\/\/|^\/uploads\//.test(cat.pdf_url) ? `<a class="btn btn-light" href="${escapeHtml(cat.pdf_url)}" target="_blank" rel="noopener">Download PDF</a>` : ''}
      </div>
    </header>
    ${sectionsHtml}
    <footer>
      Prices and availability are entered by ${escapeHtml(cat.biz_name)}. Please confirm before payment.
      ${cat.watermark_required ? `<br>Catalogue created with <strong>DukaanAI</strong>.` : ''}
    </footer>
  </main>
</body>
</html>`;

    return reply.type('text/html; charset=utf-8').send(html);
  });

  // Shareable business profile page
  app.get('/b/:slug', async (request, reply) => {
    const { slug } = request.params as { slug: string };
    const bizRes = await query<{
      id: string;
      name: string;
      category: string;
      description: string;
      phone: string | null;
      whatsapp: string | null;
      city: string | null;
      state: string | null;
      brand_color: string;
      default_language: 'en' | 'hi' | 'ur';
    }>(
      `SELECT id, name, category, description, phone, whatsapp, city, state, brand_color, default_language
       FROM businesses WHERE slug = $1`,
      [slug],
    );
    const biz = bizRes.rows[0];
    if (!biz) {
      return reply.code(404).type('text/html').send('<h1>Business profile not found</h1>');
    }

    const cats = await query<{ title: string; slug: string; description: string; product_count: number }>(
      `SELECT c.title, c.slug, c.description,
              (SELECT COUNT(*)::int FROM products p WHERE p.catalogue_id = c.id) AS product_count
       FROM catalogues c WHERE c.business_id = $1 AND c.is_published = TRUE ORDER BY c.updated_at DESC`,
      [biz.id],
    );

    const accent = safeHexColor(biz.brand_color);
    const waDigits = (biz.whatsapp || biz.phone || '').replace(/[^\d]/g, '');
    const catCards = cats.rows
      .map(
        (c) => `
          <a href="/c/${encodeURIComponent(c.slug)}" class="card" style="text-decoration:none;color:inherit;">
            <div class="card-body">
              <strong style="font-size:1.05rem;">${escapeHtml(c.title)}</strong>
              <p class="muted" style="margin:0;">${escapeHtml(c.description || `${c.product_count} products`)}</p>
              <span class="price" style="font-size:0.9rem;margin-top:auto;">View ${c.product_count} item(s) →</span>
            </div>
          </a>`,
      )
      .join('');

    const html = `<!doctype html>
<html lang="${biz.default_language}" dir="${biz.default_language === 'ur' ? 'rtl' : 'ltr'}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${escapeHtml(biz.name)} — Store Profile</title>
  <meta name="description" content="${escapeHtml(biz.description || `${biz.name} product catalogues and contact details.`)}">
  <style>${sharedStyles(accent)}</style>
</head>
<body>
  <main class="wrap">
    <header class="hero">
      <h1>${escapeHtml(biz.name)}</h1>
      <p>${escapeHtml(biz.category.replace(/_/g, ' '))}${biz.city ? ` • ${escapeHtml(biz.city)}` : ''}${biz.state ? `, ${escapeHtml(biz.state)}` : ''}</p>
      ${biz.description ? `<p style="margin-top:10px;">${escapeHtml(biz.description)}</p>` : ''}
      <div class="meta">
        ${waDigits ? `<a class="btn btn-light" href="https://wa.me/${waDigits}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
        ${biz.phone ? `<a class="btn btn-light" href="tel:${escapeHtml(biz.phone)}">Call Store</a>` : ''}
      </div>
    </header>
    <h2 class="cat-title">Published Catalogues</h2>
    ${cats.rows.length ? `<div class="grid">${catCards}</div>` : `<div class="empty">No public catalogues published yet.</div>`}
    <footer>Business profile page powered by DukaanAI. Details are provided by the store owner.</footer>
  </main>
</body>
</html>`;
    return reply.type('text/html; charset=utf-8').send(html);
  });

  // Public Privacy Policy & Data Safety page (required for Google Play listing!)
  app.get('/privacy', async (_request, reply) => {
    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>DukaanAI Privacy Policy & Data Safety</title>
  <style>${sharedStyles('#0F6A51')}</style>
</head>
<body>
  <main class="wrap">
    <header class="hero">
      <h1>DukaanAI Privacy Policy</h1>
      <p>Effective Date: December 25, 2026 • Clear, minimal data practices for Indian small businesses.</p>
    </header>
    <section class="card" style="padding:24px;gap:12px;">
      <h2 style="margin:0;">1. Data We Collect</h2>
      <p class="muted" style="margin:0;">We collect only what you enter to operate DukaanAI: email, name, hashed password, business profile, products, posters, customer records, orders, and marketing requests.</p>
      <h2 style="margin:12px 0 0;">2. Permissions We Do Not Abuse</h2>
      <p class="muted" style="margin:0;">DukaanAI does NOT access your phone contacts, SMS messages, call logs, or background GPS location. Image picking uses the Android Photo Picker, and microphone access is requested only when you tap the Voice Assistant.</p>
      <h2 style="margin:12px 0 0;">3. Security & AI Processing</h2>
      <p class="muted" style="margin:0;">All AI API keys remain on our backend servers and are never included in the Android app. Passwords are hashed using scrypt and sessions use rotating refresh tokens. Uploaded images are validated and re-encoded to strip EXIF metadata.</p>
      <h2 style="margin:12px 0 0;">4. Accuracy Notice</h2>
      <p class="muted" style="margin:0;">Sales dashboards, totals, and reports reflect data entered by the user and are not independently verified accounting records.</p>
      <h2 style="margin:12px 0 0;">5. Your Rights (Export & Delete)</h2>
      <p class="muted" style="margin:0;">Inside Settings &amp; Privacy, you can export your complete account data as JSON or permanently delete your account and all associated records at any time.</p>
    </section>
  </main>
</body>
</html>`;
    return reply.type('text/html; charset=utf-8').send(html);
  });
}
