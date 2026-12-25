import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { hashPassword, verifyPassword } from '../src/utils/crypto.js';
import { csvCell, escapeHtml, formatInr } from '../src/utils/sanitize.js';
import { detectImageType, sanitizeUploadedImage } from '../src/storage/storageProvider.js';
import { renderPosterPng } from '../src/ai/services/posterService.js';
import { generateCataloguePdfBuffer } from '../src/ai/services/catalogueService.js';

test('scrypt password hashing verifies valid password and rejects invalid', async () => {
  const hash = await hashPassword('StrongPass#2026');
  assert.ok(hash.startsWith('scrypt$'));
  assert.equal(await verifyPassword('StrongPass#2026', hash), true);
  assert.equal(await verifyPassword('WrongPass', hash), false);
});

test('csvCell neutralizes formula injection prefixes', () => {
  assert.equal(csvCell('=SUM(A1:A5)'), `"'=SUM(A1:A5)"`);
  assert.equal(csvCell('+cmd|"/C calc"'), `"'+cmd|""/C calc"""`);
  assert.equal(csvCell('-100'), `"'-100"`);
  assert.equal(csvCell('@evil'), `"'@evil"`);
  assert.equal(csvCell('Normal Text'), `"Normal Text"`);
});

test('escapeHtml neutralizes script tags and quotes', () => {
  assert.equal(escapeHtml('<script>"x"</script>'), '&lt;script&gt;&quot;x&quot;&lt;/script&gt;');
  assert.ok(formatInr(19900).includes('199'));
});

test('image upload sanitizer rejects spoofed executable bytes and re-encodes valid PNG', async () => {
  const fake = Buffer.from('MZ\x90\x00not an image at all');
  assert.equal(detectImageType(fake), null);
  await assert.rejects(() => sanitizeUploadedImage(fake, 5 * 1024 * 1024));

  const validPng = await sharp({
    create: { width: 120, height: 120, channels: 4, background: { r: 15, g: 106, b: 81, alpha: 1 } },
  })
    .png()
    .toBuffer();

  assert.deepEqual(detectImageType(validPng), { mime: 'image/png', ext: 'png' });
  const cleaned = await sanitizeUploadedImage(validPng, 5 * 1024 * 1024);
  assert.equal(cleaned.mime, 'image/webp');
  assert.ok(cleaned.buffer.length > 0);
});

test('poster renderer generates valid PNGs in English, Hindi (Devanagari), and Urdu (RTL)', async () => {
  const palette = { bg: '#FAF8F4', surface: '#FFFFFF', primary: '#0F6A51', accent: '#C85A17', ink: '#171B19' };

  for (const lang of ['en', 'hi', 'ur'] as const) {
    const product = lang === 'hi' ? 'बासमती चावल 5 किलो' : lang === 'ur' ? 'باسمتی چاول 5 کلو' : 'Basmati Rice 5kg';
    const offer = lang === 'hi' ? 'त्यौहार विशेष' : lang === 'ur' ? 'خصوصی آفر' : 'Flat 10% Off';
    const buf = await renderPosterPng({
      businessName: 'Sharma Kirana',
      businessContact: '+91 9800000000',
      productName: product,
      priceText: '₹540',
      offerText: offer,
      headline: product,
      subheadline: lang === 'en' ? 'Fresh stock available today' : '',
      ctaText: '',
      language: lang,
      format: lang === 'ur' ? 'story' : lang === 'hi' ? 'landscape' : 'square',
      layoutStyle: 'editorial_split',
      palette,
      watermarked: true,
    });
    // Check PNG magic bytes
    assert.equal(buf[0], 0x89);
    assert.equal(buf[1], 0x50);
    assert.equal(buf[2], 0x4e);
    assert.equal(buf[3], 0x47);
    const meta = await sharp(buf).metadata();
    assert.ok((meta.width ?? 0) >= 1080);
  }
});

test('catalogue PDF generator produces valid multi-product PDF bytes', async () => {
  const pdf = await generateCataloguePdfBuffer({
    businessName: 'Test Store',
    businessPhone: '+919800000000',
    businessCity: 'Delhi',
    catalogueTitle: 'Weekend Collection',
    catalogueDescription: 'Accurate prices entered by store owner.',
    language: 'en',
    publicUrl: 'http://localhost:4000/c/test-cat',
    brandColor: '#0F6A51',
    watermarked: true,
    products: [
      {
        name: 'Cotton Kurta',
        description: 'Handloom breathable cotton',
        category: 'Apparel',
        pricePaise: 89900,
        mrpPaise: 109900,
        unit: 'piece',
        isAvailable: true,
      },
      {
        name: 'Silk Dupatta',
        description: 'Zari border',
        category: 'Apparel',
        pricePaise: 129900,
        mrpPaise: null,
        unit: 'piece',
        isAvailable: false,
      },
    ],
  });
  assert.equal(pdf.subarray(0, 4).toString('ascii'), '%PDF');
  assert.ok(pdf.length > 1000);
});
