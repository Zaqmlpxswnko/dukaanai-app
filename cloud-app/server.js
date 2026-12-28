import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const firebaseConfig = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'firebase-applet-config.json'), 'utf8'),
);

if (getApps().length === 0) {
  initializeApp({ projectId: firebaseConfig.projectId });
}

const adminAuth = getAuth();
const adminDb = getFirestore(getApps()[0], firebaseConfig.firestoreDatabaseId);

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

// Security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const SAFE_DOC_ID = /^[A-Za-z0-9_-]{1,128}$/;
const SAFE_SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;
const ALLOWED_CATEGORIES = ['kirana', 'clothing', 'electronics', 'bakery', 'restaurant', 'beauty', 'home_business', 'instagram_seller', 'independent', 'other'];
const ALLOWED_LANGS = ['en', 'hi', 'ur'];
const ALLOWED_ORDER_STATUS = ['pending', 'confirmed', 'packed', 'completed', 'cancelled'];
const POSTER_TEMPLATES = [
  { id: 'kirana_fresh', name: 'Fresh Daily Mart', category: 'kirana', festivalTag: null, palette: { bg: '#F4FBF6', surface: '#FFFFFF', primary: '#0F6A51', accent: '#C85A17', ink: '#13201A' } },
  { id: 'fest_diwali', name: 'Diwali Festive Lights', category: 'festival', festivalTag: 'diwali', palette: { bg: '#21120E', surface: '#311B14', primary: '#F59E0B', accent: '#B45309', ink: '#FFFBEB' } },
  { id: 'fest_eid', name: 'Eid Mubarak Classic', category: 'festival', festivalTag: 'eid', palette: { bg: '#0C231D', surface: '#13332B', primary: '#D4AF37', accent: '#C85A17', ink: '#F0FDF4' } },
  { id: 'clothing_atelier', name: 'Modern Boutique', category: 'clothing', festivalTag: null, palette: { bg: '#FAF5F0', surface: '#FFFFFF', primary: '#7C2D12', accent: '#B45309', ink: '#1E1714' } },
  { id: 'bakery_warm', name: 'Warm Oven Special', category: 'bakery', festivalTag: null, palette: { bg: '#FFF6ED', surface: '#FFFFFF', primary: '#9A3412', accent: '#D97706', ink: '#241610' } },
  { id: 'electronics_pro', name: 'Tech Showcase', category: 'electronics', festivalTag: null, palette: { bg: '#0F172A', surface: '#182235', primary: '#38BDF8', accent: '#F59E0B', ink: '#F1F5F9' } },
  { id: 'beauty_glow', name: 'Radiant Studio', category: 'beauty', festivalTag: null, palette: { bg: '#FDF2F4', surface: '#FFFFFF', primary: '#9F1239', accent: '#B45309', ink: '#261217' } },
];

function escapeHtml(input) {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function csvCell(value) {
  const str = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

function formatInr(paise) {
  const rupees = Number(paise || 0) / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: rupees % 1 === 0 ? 0 : 2,
  }).format(rupees);
}

function makeSlug(baseText) {
  const base = String(baseText || 'shop').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 36) || 'shop';
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base}-${suffix}`;
}

function computePaymentStatus(totalPaise, paidPaise) {
  if (paidPaise >= totalPaise) return 'paid';
  if (paidPaise > 0) return 'partial';
  return 'pending';
}

function getBaseUrl(req) {
  if (process.env.PUBLIC_BASE_URL) return process.env.PUBLIC_BASE_URL.replace(/\/+$/, '');
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.get('host') || 'localhost').split(',')[0].trim();
  return `${proto}://${host}`;
}

async function deleteRefsInChunks(refs) {
  for (let i = 0; i < refs.length; i += 450) {
    const batch = adminDb.batch();
    refs.slice(i, i + 450).forEach((r) => batch.delete(r));
    await batch.commit();
  }
}

async function requireFirebaseUser(req, res, next) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Please sign in with Google first.' } });
  }
  try {
    const decoded = await adminAuth.verifyIdToken(header.slice(7).trim());
    req.user = {
      uid: decoded.uid,
      email: decoded.email || '',
      name: decoded.name || decoded.email || 'Merchant',
    };
    return next();
  } catch {
    return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Invalid or expired sign-in token.' } });
  }
}

function buildFallbackMarketingCopy({ type, language, businessName, productName, priceText, offerText, festivalName, details, contact }) {
  const shop = String(businessName || 'Our Store').trim().slice(0, 120);
  const prod = String(productName || 'our latest products').trim().slice(0, 120);
  const price = String(priceText || '').trim().slice(0, 40);
  const offer = String(offerText || '').trim().slice(0, 80);
  const fest = String(festivalName || 'this festive season').trim().slice(0, 80);
  const extra = String(details || '').trim().slice(0, 400);
  const phone = String(contact || '').trim().slice(0, 24);

  if (language === 'hi') {
    const pLine = price ? `\nकीमत: ${price}` : '';
    const oLine = offer ? `\nऑफ़र: ${offer}` : '';
    const cLine = phone ? `\nसंपर्क / WhatsApp: ${phone}` : '';
    if (type === 'instagram') return `${prod} — अब ${shop} पर उपलब्ध!${pLine}${oLine}\n${extra || 'ऑर्डर या जानकारी के लिए DM करें।'}\n\n#ShopLocal #IndianSmallBusiness`;
    if (type === 'product_description') return `${prod}${price ? ` (${price})` : ''}। ${extra || `${shop} पर उपलब्ध।`}${offer ? ` ऑफ़र: ${offer}।` : ''} ऑर्डर करने के लिए संपर्क करें।`;
    if (type === 'festival_ad') return `${fest} की हार्दिक शुभकामनाएँ!\n${shop} की ओर से ${prod} उपलब्ध है।${pLine}${oLine}${cLine}`;
    if (type === 'business_description') return `${shop} — ${extra || 'गुणवत्तापूर्ण उत्पाद और सरल ग्राहक सेवा।'}${cLine}`;
    if (type === 'campaign_ideas') return `${shop} के लिए 3 व्यावहारिक सुझाव:\n1. WhatsApp स्टेटस पर ${prod} की साफ़ फ़ोटो और सही कीमत शेयर करें।\n2. अपने पब्लिक कैटलॉग का लिंक ग्राहकों को भेजें।\n3. नियमित ग्राहकों से पसंदीदा उत्पाद पूछकर स्टॉक अपडेट रखें।`;
    return `नमस्ते! ${shop} में आपका स्वागत है।\n\n${prod} अब उपलब्ध है।${pLine}${oLine}${extra ? `\n${extra}` : ''}${cLine}\n\nऑर्डर करने के लिए मैसेज करें।`;
  }

  if (language === 'ur') {
    const pLine = price ? `\nقیمت: ${price}` : '';
    const oLine = offer ? `\nآفر: ${offer}` : '';
    const cLine = phone ? `\nرابطہ / WhatsApp: ${phone}` : '';
    if (type === 'instagram') return `${prod} — اب ${shop} پر دستیاب!${pLine}${oLine}\n${extra || 'تفصیل کے لیے DM کریں۔'}\n\n#ShopLocal`;
    if (type === 'product_description') return `${prod}${price ? ` (${price})` : ''}۔ ${extra || `${shop} پر دستیاب۔`}${offer ? ` آفر: ${offer}۔` : ''}`;
    if (type === 'festival_ad') return `${fest} مبارک!\n${shop} کی جانب سے ${prod} دستیاب ہے۔${pLine}${oLine}${cLine}`;
    if (type === 'business_description') return `${shop} — ${extra || 'معیاری پروڈکٹس اور آسان رابطہ۔'}${cLine}`;
    if (type === 'campaign_ideas') return `${shop} کے لیے 3 عملی تجاویز:\n1. WhatsApp اسٹیٹس پر ${prod} کی تصویر اور درست قیمت شیئر کریں۔\n2. آن لائن کیٹلاگ لنک گاہکوں کو بھیجیں۔\n3. پرانے گاہکوں کو نئے اسٹاک سے آگاہ کریں۔`;
    return `السلام علیکم! ${shop} میں خوش آمدید۔\n\n${prod} اب دستیاب ہے۔${pLine}${oLine}${extra ? `\n${extra}` : ''}${cLine}\n\nآرڈر کے لیے میسج کریں۔`;
  }

  const pLine = price ? `\nPrice: ${price}` : '';
  const oLine = offer ? `\nOffer: ${offer}` : '';
  const cLine = phone ? `\nContact / WhatsApp: ${phone}` : '';
  if (type === 'instagram') return `${prod} — available now at ${shop}.${pLine}${oLine}\n${extra || 'DM us for availability and orders.'}\n\n#ShopLocal #IndianSmallBusiness`;
  if (type === 'product_description') return `${prod}${price ? ` — ${price}` : ''}. ${extra || `Available at ${shop}.`}${offer ? ` ${offer}.` : ''} Message us to order.`;
  if (type === 'festival_ad') return `Warm wishes for ${fest} from ${shop}!\n${prod} is available in store.${pLine}${oLine}${cLine}`;
  if (type === 'business_description') return `${shop}. ${extra || 'Browse our catalogue and reach out directly on WhatsApp for orders and availability.'}${cLine}`;
  if (type === 'campaign_ideas') return `3 practical ideas for ${shop}:\n1. Post ${prod} on WhatsApp Status with the exact price and a clear photo.\n2. Share your public catalogue link with repeat customers.\n3. Share a weekend or festival stock update with your contact number.`;
  return `Hello from ${shop}!\n\n${prod} is now available.${pLine}${oLine}${extra ? `\n${extra}` : ''}${cLine}\n\nReply to place your order or ask a question.`;
}

function parseVoiceCommand(transcript, language) {
  const t = String(transcript || '').trim().slice(0, 400);
  const numMatch = t.match(/\b(\d{1,3})\b/);
  const qty = numMatch ? Number(numMatch[1]) : 1;

  if (/(poster|पोस्टर|پوسٹر|banner)/i.test(t)) {
    const product = t.replace(/(create|make|generate|a|an|poster|for|my|new|पोस्टर|बनाओ|बनाएं|کے لیے|پوسٹر|بنائیں)/gi, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
    return {
      intent: 'create_poster',
      requiresConfirmation: true,
      suggestedTab: 'posters',
      suggestedActionRoute: 'poster_generator',
      extracted: { productName: product },
      spokenReply: language === 'hi'
        ? `मैं "${product || 'आपके उत्पाद'}" का पोस्टर खोलने वाला हूँ। आगे बढ़ने से पहले कृपया पुष्टि करें।`
        : language === 'ur'
          ? `میں "${product || 'آپ کے پروڈکٹ'}" کا پوسٹر کھولنے والا ہوں۔ براہ کرم تصدیق کریں۔`
          : `I can open the Poster Studio for "${product || 'your product'}". Please confirm before proceeding.`,
    };
  }
  if (/(add|product|catalogue|catalog|कैटलॉग|کیٹلاگ)/i.test(t)) {
    return {
      intent: 'add_products',
      requiresConfirmation: true,
      suggestedTab: 'catalogue',
      suggestedActionRoute: 'catalogue_manager',
      extracted: { quantity: qty },
      spokenReply: language === 'hi'
        ? `आप कैटलॉग में ${qty} उत्पाद जोड़ना चाहते हैं। कृपया आगे बढ़ने से पहले पुष्टि करें।`
        : language === 'ur'
          ? `آپ کیٹلاگ میں ${qty} پروڈکٹ شامل کرنا چاہتے ہیں۔ براہ کرم تصدیق کریں۔`
          : `You asked to add ${qty} product(s) to your catalogue. Please confirm before opening Catalogue Manager.`,
    };
  }
  if (/(message|whatsapp|caption|promo|मैसेज|संदेश|پیغام)/i.test(t)) {
    return {
      intent: 'write_message',
      requiresConfirmation: false,
      suggestedTab: 'marketing',
      suggestedActionRoute: 'marketing_assistant',
      extracted: { topic: t },
      spokenReply: language === 'hi'
        ? 'मैं आपके लिए प्रचार संदेश तैयार करने के लिए मार्केटिंग असिस्टेंट खोल रहा हूँ।'
        : language === 'ur'
          ? 'میں آپ کے لیے مارکیٹنگ اسسٹنٹ کھول رہا ہوں۔'
          : 'Opening the Marketing Assistant to draft your promotional message.',
    };
  }
  if (/(pending|order|payment|ऑर्डर|पेंडिंग|آرڈر)/i.test(t)) {
    return {
      intent: 'show_pending_orders',
      requiresConfirmation: false,
      suggestedTab: 'orders',
      suggestedActionRoute: 'orders_pending',
      extracted: {},
      spokenReply: language === 'hi'
        ? 'आपके पेंडिंग ऑर्डर दिखा रहा हूँ।'
        : language === 'ur'
          ? 'آپ کے زیر التواء آرڈرز دکھا رہا ہوں۔'
          : 'Opening your Orders & Pending Dues view.',
    };
  }
  return {
    intent: 'unknown',
    requiresConfirmation: false,
    suggestedTab: 'dashboard',
    suggestedActionRoute: 'dashboard',
    extracted: {},
    spokenReply: language === 'hi'
      ? 'कृपया फिर कहें, जैसे: "नए जूतों का पोस्टर बनाओ" या "मेरे पेंडिंग ऑर्डर दिखाओ"।'
      : language === 'ur'
        ? 'براہ کرم دوبارہ کہیں، جیسے: "نئے جوتوں کا پوسٹر بنائیں" یا "آرڈرز دکھائیں"۔'
        : 'Try saying: "Create a poster for my new shoes", "Write a promo message", or "Show my pending orders".',
  };
}

// Public SDK config & health
app.get('/firebase-config.json', (_req, res) => {
  res.json(firebaseConfig);
});

app.get('/api/v1/health', (_req, res) => {
  res.json({ status: 'ok', service: 'dukaanai', version: '1.1.0', timestamp: new Date().toISOString() });
});

app.get('/api/v1/privacy/policy', (_req, res) => {
  res.json({
    effectiveDate: '2026-12-25',
    title: 'DukaanAI Privacy Policy',
    summary: [
      'We store only the business profile, catalogues, products, customers, enquiries, orders, posters, and marketing copy you create.',
      'We never access contacts, SMS, call logs, or background location.',
      'Sales summaries reflect user-entered records and are not independently verified.',
      'You can export your data as JSON or delete all your records anytime.',
    ],
  });
});

// Configurable plans endpoint (no hardcoded client prices)
app.get('/api/v1/subscriptions/plans', (_req, res) => {
  res.json({
    billingMode: 'google_play',
    disclosure: 'Prices are managed via Google Play Console. Review final pricing and renewal terms before confirming.',
    plans: [
      {
        code: 'FREE',
        displayName: 'Free',
        description: 'Everything needed to start your digital shop.',
        priceLabel: 'Free',
        highlights: ['On-device PNG poster creator', 'Shareable web product catalogues', 'Customers, enquiries & order tracking', 'EN / HI / UR grounded marketing copy'],
      },
    ],
  });
});

// Auth identity & business profile
app.get('/api/v1/auth/me', requireFirebaseUser, async (req, res) => {
  const bizSnap = await adminDb.collection('businesses').doc(req.user.uid).get();
  res.json({
    user: { uid: req.user.uid, email: req.user.email, fullName: req.user.name, hasBusiness: bizSnap.exists },
    business: bizSnap.exists ? { id: bizSnap.id, ...bizSnap.data() } : null,
  });
});

async function saveBusinessHandler(req, res) {
  const uid = req.user.uid;
  const bizRef = adminDb.collection('businesses').doc(uid);
  const existing = await bizRef.get();
  const prev = existing.exists ? existing.data() : null;

  const name = String(req.body?.name ?? prev?.name ?? '').trim().slice(0, 120);
  if (name.length < 2) {
    return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Business name must be at least 2 characters.' } });
  }
  const category = ALLOWED_CATEGORIES.includes(req.body?.category) ? req.body.category : (prev?.category || 'kirana');
  const defaultLanguage = ALLOWED_LANGS.includes(req.body?.defaultLanguage) ? req.body.defaultLanguage : (prev?.defaultLanguage || 'en');
  const brandColor = /^#[0-9A-Fa-f]{6}$/.test(req.body?.brandColor || '') ? req.body.brandColor : (prev?.brandColor || '#0F6A51');
  const phone = String(req.body?.phone ?? req.body?.whatsapp ?? prev?.phone ?? '').trim().slice(0, 24);
  const whatsapp = String(req.body?.whatsapp ?? phone ?? prev?.whatsapp ?? '').trim().slice(0, 24);
  const city = String(req.body?.city ?? prev?.city ?? '').trim().slice(0, 80);
  const description = String(req.body?.description ?? prev?.description ?? '').trim().slice(0, 500);
  const now = new Date().toISOString();

  const data = {
    ownerId: uid,
    name,
    slug: prev?.slug || makeSlug(name),
    category,
    description,
    phone,
    whatsapp,
    city,
    brandColor,
    defaultLanguage,
    createdAt: prev?.createdAt || now,
    updatedAt: now,
  };
  await bizRef.set(data);
  res.status(existing.exists ? 200 : 201).json({ business: { id: uid, ...data } });
}

app.get('/api/v1/business', requireFirebaseUser, async (req, res) => {
  const snap = await adminDb.collection('businesses').doc(req.user.uid).get();
  if (!snap.exists) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Business profile not set up yet.' } });
  res.json({ business: { id: snap.id, ...snap.data() } });
});
app.post('/api/v1/business', requireFirebaseUser, saveBusinessHandler);
app.put('/api/v1/business', requireFirebaseUser, saveBusinessHandler);
app.patch('/api/v1/business', requireFirebaseUser, saveBusinessHandler);

// Dashboard & Analytics
app.get('/api/v1/dashboard', requireFirebaseUser, async (req, res) => {
  const uid = req.user.uid;
  const [bizSnap, ordersSnap, custSnap, prodSnap, posterSnap, mktSnap] = await Promise.all([
    adminDb.collection('businesses').doc(uid).get(),
    adminDb.collection('orders').where('ownerId', '==', uid).get(),
    adminDb.collection('customers').where('ownerId', '==', uid).get(),
    adminDb.collection('products').where('ownerId', '==', uid).get(),
    adminDb.collection('posters').where('ownerId', '==', uid).get(),
    adminDb.collection('marketingCopies').where('ownerId', '==', uid).get(),
  ]);

  const orders = ordersSnap.docs.map((d) => d.data());
  const activeOrders = orders.filter((o) => o.status !== 'cancelled');
  const recordedSalesPaise = activeOrders.reduce((s, o) => s + Number(o.totalPaise || 0), 0);
  const pendingPaymentPaise = activeOrders.reduce((s, o) => s + Math.max(Number(o.totalPaise || 0) - Number(o.paidPaise || 0), 0), 0);
  const pendingOrders = activeOrders.filter((o) => ['pending', 'confirmed', 'packed'].includes(o.status)).length;

  const salesTrend = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - i);
    const day = d.toISOString().slice(0, 10);
    const matching = activeOrders.filter((o) => String(o.createdAt).startsWith(day));
    salesTrend.push({
      day,
      ordersCount: matching.length,
      salesPaise: matching.reduce((s, o) => s + Number(o.totalPaise || 0), 0),
    });
  }

  const productTotals = new Map();
  for (const o of activeOrders) {
    const key = String(o.itemName || 'Item');
    const prev = productTotals.get(key) || { productName: key, totalQty: 0, revenuePaise: 0 };
    prev.totalQty += Number(o.quantity || 0);
    prev.revenuePaise += Number(o.totalPaise || 0);
    productTotals.set(key, prev);
  }
  const popularProducts = Array.from(productTotals.values()).sort((a, b) => b.revenuePaise - a.revenuePaise).slice(0, 5);

  const recentCustomers = custSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, 5);

  const recentMarketing = [
    ...mktSnap.docs.map((d) => ({ id: d.id, kind: 'copy', label: String(d.data().type || 'copy').replace(/_/g, ' '), language: d.data().language || 'en', createdAt: d.data().createdAt })),
    ...posterSnap.docs.map((d) => ({ id: d.id, kind: 'poster', label: `Poster: ${d.data().productName}`, language: d.data().language || 'en', createdAt: d.data().createdAt })),
  ].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 6);

  res.json({
    disclaimer: 'Recorded sales and order summaries reflect entries made by you and are not independently verified.',
    business: bizSnap.exists ? { id: bizSnap.id, ...bizSnap.data() } : null,
    metrics: {
      totalOrders: activeOrders.length,
      pendingOrders,
      recordedSalesPaise,
      pendingPaymentPaise,
      totalCustomers: custSnap.size,
      totalProducts: prodSnap.size,
    },
    salesTrend,
    popularProducts,
    recentCustomers,
    recentMarketingActivity: recentMarketing,
  });
});

app.get('/api/v1/analytics', requireFirebaseUser, async (req, res) => {
  const days = [7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
  const uid = req.user.uid;
  const [ordersSnap, catSnap] = await Promise.all([
    adminDb.collection('orders').where('ownerId', '==', uid).get(),
    adminDb.collection('catalogues').where('ownerId', '==', uid).get(),
  ]);
  const orders = ordersSnap.docs.map((d) => d.data());
  const active = orders.filter((o) => o.status !== 'cancelled');
  const daily = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - i);
    const day = d.toISOString().slice(0, 10);
    const matching = active.filter((o) => String(o.createdAt).startsWith(day));
    daily.push({ day, ordersCount: matching.length, salesPaise: matching.reduce((s, o) => s + Number(o.totalPaise || 0), 0) });
  }
  const byPay = new Map();
  for (const o of active) {
    const k = o.paymentStatus || 'pending';
    const cur = byPay.get(k) || { paymentStatus: k, count: 0, amountPaise: 0 };
    cur.count += 1;
    cur.amountPaise += Number(o.totalPaise || 0);
    byPay.set(k, cur);
  }
  res.json({
    disclaimer: 'Analytics reflect entries made by you and are not independently verified financial records.',
    days,
    daily,
    paymentBreakdown: Array.from(byPay.values()),
    cataloguesCount: catSnap.size,
  });
});

// Customers & Enquiries
app.get('/api/v1/customers', requireFirebaseUser, async (req, res) => {
  const q = String(req.query.search || '').trim().toLowerCase();
  const snap = await adminDb.collection('customers').where('ownerId', '==', req.user.uid).get();
  let rows = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  if (q) rows = rows.filter((c) => String(c.name || '').toLowerCase().includes(q) || String(c.phone || '').toLowerCase().includes(q));
  res.json({ customers: rows });
});

app.post('/api/v1/customers', requireFirebaseUser, async (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 120);
  if (!name) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Customer name is required.' } });
  const data = {
    ownerId: req.user.uid,
    name,
    phone: String(req.body?.phone || '').trim().slice(0, 24),
    notes: String(req.body?.notes || '').trim().slice(0, 500),
    createdAt: new Date().toISOString(),
  };
  const ref = await adminDb.collection('customers').add(data);
  res.status(201).json({ customer: { id: ref.id, ...data } });
});

app.delete('/api/v1/customers/:id', requireFirebaseUser, async (req, res) => {
  const id = String(req.params.id || '');
  if (!SAFE_DOC_ID.test(id)) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Invalid ID.' } });
  const ref = adminDb.collection('customers').doc(id);
  const snap = await ref.get();
  if (!snap.exists || snap.data().ownerId !== req.user.uid) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Customer not found.' } });
  await ref.delete();
  res.json({ ok: true });
});

app.get('/api/v1/enquiries', requireFirebaseUser, async (req, res) => {
  const snap = await adminDb.collection('enquiries').where('ownerId', '==', req.user.uid).get();
  const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  res.json({ enquiries: rows });
});

app.post('/api/v1/enquiries', requireFirebaseUser, async (req, res) => {
  const contactName = String(req.body?.contactName || '').trim().slice(0, 120);
  const message = String(req.body?.message || '').trim().slice(0, 1000);
  if (!contactName || !message) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Name and message are required.' } });
  const channel = ['whatsapp', 'walk_in', 'instagram', 'phone', 'catalogue', 'other'].includes(req.body?.channel) ? req.body.channel : 'whatsapp';
  const data = { ownerId: req.user.uid, contactName, channel, message, status: 'open', createdAt: new Date().toISOString() };
  const ref = await adminDb.collection('enquiries').add(data);
  res.status(201).json({ enquiry: { id: ref.id, ...data } });
});

// Orders
app.get('/api/v1/orders', requireFirebaseUser, async (req, res) => {
  const statusFilter = String(req.query.status || '').trim();
  const snap = await adminDb.collection('orders').where('ownerId', '==', req.user.uid).get();
  let rows = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const active = rows.filter((o) => o.status !== 'cancelled');
  const summary = {
    totalOrders: active.length,
    pendingOrders: active.filter((o) => ['pending', 'confirmed', 'packed'].includes(o.status)).length,
    pendingPaymentPaise: active.reduce((s, o) => s + Math.max(Number(o.totalPaise || 0) - Number(o.paidPaise || 0), 0), 0),
    recordedSalesPaise: active.reduce((s, o) => s + Number(o.totalPaise || 0), 0),
    disclaimer: 'Recorded sales reflect entries made by you and are not independently verified.',
  };
  if (ALLOWED_ORDER_STATUS.includes(statusFilter)) rows = rows.filter((o) => o.status === statusFilter);
  res.json({ orders: rows, summary });
});

app.post('/api/v1/orders', requireFirebaseUser, async (req, res) => {
  const customerName = String(req.body?.customerName || '').trim().slice(0, 120);
  const itemName = String(req.body?.itemName || '').trim().slice(0, 160);
  const quantity = Math.max(1, Math.min(10000, parseInt(req.body?.quantity, 10) || 1));
  const unitPricePaise = Math.max(0, Math.min(100000000, Math.round(Number(req.body?.unitPricePaise || 0))));
  if (!customerName || !itemName) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Customer and item names are required.' } });
  const totalPaise = quantity * unitPricePaise;
  const paidPaise = Math.min(totalPaise, Math.max(0, Math.round(Number(req.body?.paidPaise || 0))));
  const paymentStatus = computePaymentStatus(totalPaise, paidPaise);
  const status = paymentStatus === 'paid' ? 'completed' : 'pending';
  const data = {
    ownerId: req.user.uid,
    orderNumber: 'DK-' + crypto.randomBytes(3).toString('hex').toUpperCase(),
    customerName,
    itemName,
    quantity,
    unitPricePaise,
    totalPaise,
    paidPaise,
    status,
    paymentStatus,
    notes: String(req.body?.notes || '').trim().slice(0, 500),
    createdAt: new Date().toISOString(),
  };
  const ref = await adminDb.collection('orders').add(data);
  res.status(201).json({ order: { id: ref.id, ...data } });
});

app.patch('/api/v1/orders/:id', requireFirebaseUser, async (req, res) => {
  const id = String(req.params.id || '');
  if (!SAFE_DOC_ID.test(id)) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Invalid ID.' } });
  const ref = adminDb.collection('orders').doc(id);
  const snap = await ref.get();
  if (!snap.exists || snap.data().ownerId !== req.user.uid) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Order not found.' } });
  const prev = snap.data();
  if (prev.status === 'cancelled') return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Cancelled orders cannot be modified.' } });

  let paidPaise = Number(prev.paidPaise || 0);
  if (req.body?.paymentStatus === 'paid') paidPaise = Number(prev.totalPaise || 0);
  else if (typeof req.body?.paidPaise === 'number') paidPaise = Math.max(paidPaise, Math.min(Number(prev.totalPaise || 0), Math.round(req.body.paidPaise)));
  const status = ALLOWED_ORDER_STATUS.includes(req.body?.status) ? req.body.status : prev.status;
  const paymentStatus = computePaymentStatus(Number(prev.totalPaise || 0), paidPaise);
  const patch = { status, paidPaise, paymentStatus };
  await ref.update(patch);
  res.json({ order: { id, ...prev, ...patch } });
});

app.delete('/api/v1/orders/:id', requireFirebaseUser, async (req, res) => {
  const id = String(req.params.id || '');
  if (!SAFE_DOC_ID.test(id)) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Invalid ID.' } });
  const ref = adminDb.collection('orders').doc(id);
  const snap = await ref.get();
  if (!snap.exists || snap.data().ownerId !== req.user.uid) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Order not found.' } });
  await ref.delete();
  res.json({ ok: true });
});

// Catalogues (atomic slug reservation) & Products
app.get('/api/v1/catalogues', requireFirebaseUser, async (req, res) => {
  const baseUrl = getBaseUrl(req);
  const [catSnap, prodSnap] = await Promise.all([
    adminDb.collection('catalogues').where('ownerId', '==', req.user.uid).get(),
    adminDb.collection('products').where('ownerId', '==', req.user.uid).get(),
  ]);
  const counts = new Map();
  prodSnap.docs.forEach((d) => {
    const cid = d.data().catalogueId;
    counts.set(cid, (counts.get(cid) || 0) + 1);
  });
  const catalogues = catSnap.docs
    .map((d) => {
      const data = d.data();
      return { id: d.id, ...data, productCount: counts.get(d.id) || 0, publicUrl: `${baseUrl}/c/${encodeURIComponent(data.slug)}` };
    })
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  res.json({ catalogues });
});

app.get('/api/v1/catalogues/:id', requireFirebaseUser, async (req, res) => {
  const id = String(req.params.id || '');
  if (!SAFE_DOC_ID.test(id)) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Invalid ID.' } });
  const snap = await adminDb.collection('catalogues').doc(id).get();
  if (!snap.exists || snap.data().ownerId !== req.user.uid) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Catalogue not found.' } });
  const prods = await adminDb.collection('products').where('ownerId', '==', req.user.uid).where('catalogueId', '==', id).get();
  const data = snap.data();
  res.json({
    catalogue: { id: snap.id, ...data, publicUrl: `${getBaseUrl(req)}/c/${encodeURIComponent(data.slug)}` },
    products: prods.docs.map((d) => ({ id: d.id, ...d.data() })),
  });
});

app.post('/api/v1/catalogues', requireFirebaseUser, async (req, res) => {
  const title = String(req.body?.title || '').trim().slice(0, 120);
  const description = String(req.body?.description || '').trim().slice(0, 500);
  const language = ALLOWED_LANGS.includes(req.body?.language) ? req.body.language : 'en';
  const isPublished = Boolean(req.body?.isPublished ?? true);
  if (title.length < 2) {
    return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Catalogue title must be at least 2 characters.' } });
  }
  const createdAt = new Date().toISOString();
  const catRef = adminDb.collection('catalogues').doc();

  for (let attempt = 0; attempt < 3; attempt++) {
    const slug = makeSlug(title);
    const slugRef = adminDb.collection('catalogueSlugs').doc(slug);
    const docData = { ownerId: req.user.uid, title, slug, description, language, isPublished, createdAt };
    try {
      await adminDb.runTransaction(async (tx) => {
        const existing = await tx.get(slugRef);
        if (existing.exists) {
          const e = new Error('COLLISION');
          e.code = 'COLLISION';
          throw e;
        }
        tx.set(slugRef, { ownerId: req.user.uid, catalogueId: catRef.id, createdAt });
        tx.set(catRef, docData);
      });
      return res.status(201).json({
        id: catRef.id,
        catalogue: { id: catRef.id, ...docData, productCount: 0, publicUrl: `${getBaseUrl(req)}/c/${encodeURIComponent(slug)}` },
      });
    } catch (err) {
      if (err.code !== 'COLLISION') {
        return res.status(500).json({ error: { code: 'CATALOGUE_ERROR', message: 'Could not create catalogue.' } });
      }
    }
  }
  return res.status(409).json({ error: { code: 'SLUG_CONFLICT', message: 'Please retry creating your catalogue.' } });
});

app.patch('/api/v1/catalogues/:id', requireFirebaseUser, async (req, res) => {
  const id = String(req.params.id || '');
  if (!SAFE_DOC_ID.test(id)) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Invalid ID.' } });
  const ref = adminDb.collection('catalogues').doc(id);
  const snap = await ref.get();
  if (!snap.exists || snap.data().ownerId !== req.user.uid) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Catalogue not found.' } });
  const prev = snap.data();
  const patch = {
    title: req.body?.title !== undefined ? String(req.body.title).trim().slice(0, 120) || prev.title : prev.title,
    description: req.body?.description !== undefined ? String(req.body.description).trim().slice(0, 500) : prev.description,
    isPublished: typeof req.body?.isPublished === 'boolean' ? req.body.isPublished : prev.isPublished,
  };
  await ref.update(patch);
  res.json({ catalogue: { id, ...prev, ...patch, publicUrl: `${getBaseUrl(req)}/c/${encodeURIComponent(prev.slug)}` } });
});

app.delete('/api/v1/catalogues/:id', requireFirebaseUser, async (req, res) => {
  const id = String(req.params.id || '').trim();
  if (!SAFE_DOC_ID.test(id)) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Invalid catalogue ID.' } });
  const catRef = adminDb.collection('catalogues').doc(id);
  try {
    await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(catRef);
      if (!snap.exists) {
        const err = new Error('Catalogue not found.');
        err.statusCode = 404;
        throw err;
      }
      const cat = snap.data();
      if (cat.ownerId !== req.user.uid) {
        const err = new Error('Forbidden');
        err.statusCode = 403;
        throw err;
      }
      const slugRef = adminDb.collection('catalogueSlugs').doc(cat.slug);
      const slugSnap = await tx.get(slugRef);
      if (slugSnap.exists && slugSnap.data().catalogueId === id && slugSnap.data().ownerId === req.user.uid) {
        tx.delete(slugRef);
      }
      tx.delete(catRef);
    });
    const prods = await adminDb.collection('products').where('ownerId', '==', req.user.uid).where('catalogueId', '==', id).get();
    await deleteRefsInChunks(prods.docs.map((d) => d.ref));
    return res.json({ ok: true });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: { code: 'CATALOGUE_DELETE_ERROR', message: err.message } });
  }
});

app.get('/api/v1/products', requireFirebaseUser, async (req, res) => {
  const cid = String(req.query.catalogueId || '');
  let q = adminDb.collection('products').where('ownerId', '==', req.user.uid);
  if (cid && SAFE_DOC_ID.test(cid)) q = q.where('catalogueId', '==', cid);
  const snap = await q.get();
  res.json({ products: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
});

app.post('/api/v1/products', requireFirebaseUser, async (req, res) => {
  const catalogueId = String(req.body?.catalogueId || '');
  if (!SAFE_DOC_ID.test(catalogueId)) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Valid catalogueId required.' } });
  const catSnap = await adminDb.collection('catalogues').doc(catalogueId).get();
  if (!catSnap.exists || catSnap.data().ownerId !== req.user.uid) {
    return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Catalogue not found or not owned by you.' } });
  }
  const name = String(req.body?.name || '').trim().slice(0, 140);
  if (!name) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Product name required.' } });
  const data = {
    ownerId: req.user.uid,
    catalogueId,
    name,
    description: String(req.body?.description || '').trim().slice(0, 600),
    category: String(req.body?.category || 'General').trim().slice(0, 60) || 'General',
    pricePaise: Math.max(0, Math.min(100000000, Math.round(Number(req.body?.pricePaise || 0)))),
    unit: String(req.body?.unit || 'piece').trim().slice(0, 30) || 'piece',
    isAvailable: Boolean(req.body?.isAvailable ?? true),
    createdAt: new Date().toISOString(),
  };
  const ref = await adminDb.collection('products').add(data);
  res.status(201).json({ product: { id: ref.id, ...data } });
});

app.delete('/api/v1/products/:id', requireFirebaseUser, async (req, res) => {
  const id = String(req.params.id || '');
  if (!SAFE_DOC_ID.test(id)) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Invalid ID.' } });
  const ref = adminDb.collection('products').doc(id);
  const snap = await ref.get();
  if (!snap.exists || snap.data().ownerId !== req.user.uid) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Product not found.' } });
  await ref.delete();
  res.json({ ok: true });
});

// Posters metadata (PNG rendered natively on Android/Canvas for instant EN/HI/UR quality)
app.get('/api/v1/posters/templates', requireFirebaseUser, (_req, res) => {
  res.json({ templates: POSTER_TEMPLATES });
});

app.get('/api/v1/posters', requireFirebaseUser, async (req, res) => {
  const snap = await adminDb.collection('posters').where('ownerId', '==', req.user.uid).get();
  const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  res.json({ posters: rows });
});

app.post('/api/v1/posters', requireFirebaseUser, async (req, res) => {
  const templateId = String(req.body?.templateId || 'kirana_fresh');
  const validTpl = POSTER_TEMPLATES.some((t) => t.id === templateId) ? templateId : 'kirana_fresh';
  const productName = String(req.body?.productName || '').trim().slice(0, 80);
  const priceText = String(req.body?.priceText || '').trim().slice(0, 32);
  if (!productName || !priceText) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Product name and price required.' } });
  const data = {
    ownerId: req.user.uid,
    productName,
    priceText,
    offerText: String(req.body?.offerText || '').trim().slice(0, 40),
    headline: String(req.body?.headline || '').trim().slice(0, 80),
    templateId: validTpl,
    language: ALLOWED_LANGS.includes(req.body?.language) ? req.body.language : 'en',
    format: ['square', 'story', 'landscape'].includes(req.body?.format) ? req.body.format : 'square',
    createdAt: new Date().toISOString(),
  };
  const ref = await adminDb.collection('posters').add(data);
  res.status(201).json({ poster: { id: ref.id, ...data } });
});

app.delete('/api/v1/posters/:id', requireFirebaseUser, async (req, res) => {
  const id = String(req.params.id || '');
  if (!SAFE_DOC_ID.test(id)) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Invalid ID.' } });
  const ref = adminDb.collection('posters').doc(id);
  const snap = await ref.get();
  if (!snap.exists || snap.data().ownerId !== req.user.uid) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Poster not found.' } });
  await ref.delete();
  res.json({ ok: true });
});

// Marketing copy
app.get('/api/v1/marketing/history', requireFirebaseUser, async (req, res) => {
  const snap = await adminDb.collection('marketingCopies').where('ownerId', '==', req.user.uid).get();
  const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 40);
  res.json({ items: rows });
});

app.post('/api/v1/marketing/generate', requireFirebaseUser, async (req, res) => {
  const {
    type = 'whatsapp',
    language = 'en',
    businessName = '',
    productName = '',
    priceText = '',
    offerText = '',
    festivalName = '',
    details = '',
    contact = '',
  } = req.body || {};

  const allowedTypes = ['whatsapp', 'instagram', 'product_description', 'festival_ad', 'business_description', 'campaign_ideas'];
  const safeType = allowedTypes.includes(type) ? type : 'whatsapp';
  const safeLang = ALLOWED_LANGS.includes(language) ? language : 'en';

  const outputText = buildFallbackMarketingCopy({
    type: safeType, language: safeLang, businessName, productName, priceText, offerText, festivalName, details, contact,
  });

  const record = {
    ownerId: req.user.uid,
    type: safeType,
    language: safeLang,
    productName: String(productName).slice(0, 120),
    priceText: String(priceText).slice(0, 40),
    offerText: String(offerText).slice(0, 80),
    outputText: outputText.slice(0, 3000),
    isFallback: true,
    createdAt: new Date().toISOString(),
  };

  const docRef = await adminDb.collection('marketingCopies').add(record);
  res.status(201).json({
    id: docRef.id,
    item: { id: docRef.id, ...record },
    meta: {
      isFallback: true,
      provider: 'local-template',
      fallbackReason: 'Generated using verified grounded local templates. Never invents fake discounts or claims.',
    },
  });
});

app.post('/api/v1/ai/voice-command', requireFirebaseUser, (req, res) => {
  const transcript = String(req.body?.transcript || '').trim();
  const language = ALLOWED_LANGS.includes(req.body?.language) ? req.body.language : 'en';
  if (transcript.length < 2) {
    return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Please provide a command transcript.' } });
  }
  res.json(parseVoiceCommand(transcript, language));
});

app.post('/api/v1/support/tickets', requireFirebaseUser, async (req, res) => {
  const subject = String(req.body?.subject || '').trim().slice(0, 150);
  const message = String(req.body?.message || '').trim().slice(0, 2000);
  if (subject.length < 3 || message.length < 5) {
    return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Please enter subject and message.' } });
  }
  const ref = await adminDb.collection('supportTickets').add({
    ownerId: req.user.uid,
    email: req.user.email,
    subject,
    message,
    status: 'open',
    createdAt: new Date().toISOString(),
  });
  res.status(201).json({ id: ref.id, ok: true });
});

// Exports & Privacy Deletion (chunked <= 450 per Firestore batch limit)
async function exportOrdersCsvHandler(req, res) {
  const snap = await adminDb.collection('orders').where('ownerId', '==', req.user.uid).get();
  const header = ['Order Number', 'Customer', 'Item', 'Qty', 'Unit Price (INR)', 'Total (INR)', 'Paid (INR)', 'Order Status', 'Payment Status', 'Created At'].map(csvCell).join(',');
  const rows = snap.docs
    .map((d) => d.data())
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .map((o) => [
      o.orderNumber, o.customerName, o.itemName, o.quantity,
      (Number(o.unitPricePaise || 0) / 100).toFixed(2),
      (Number(o.totalPaise || 0) / 100).toFixed(2),
      (Number(o.paidPaise || 0) / 100).toFixed(2),
      o.status, o.paymentStatus, o.createdAt,
    ].map(csvCell).join(','));

  const csv = [
    csvCell('NOTE: Recorded sales reflect entries made by you and are not independently verified.'),
    header,
    ...rows,
  ].join('\n');

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="dukaanai-orders-report.csv"');
  res.send(csv);
}
app.get('/api/v1/export/orders-csv', requireFirebaseUser, exportOrdersCsvHandler);
app.get('/api/v1/orders/export/csv', requireFirebaseUser, exportOrdersCsvHandler);

app.get('/api/v1/export/json', requireFirebaseUser, async (req, res) => {
  const uid = req.user.uid;
  const collections = ['catalogues', 'products', 'customers', 'enquiries', 'orders', 'posters', 'marketingCopies'];
  const bizSnap = await adminDb.collection('businesses').doc(uid).get();
  const out = {
    exportedAt: new Date().toISOString(),
    disclaimer: 'All records reflect data entered by you in DukaanAI.',
    business: bizSnap.exists ? bizSnap.data() : null,
  };
  for (const name of collections) {
    const snap = await adminDb.collection(name).where('ownerId', '==', uid).get();
    out[name] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="dukaanai-data-export.json"');
  res.send(JSON.stringify(out, null, 2));
});

app.delete('/api/v1/account/data', requireFirebaseUser, async (req, res) => {
  if (req.body?.confirmText !== 'DELETE') {
    return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Type DELETE to confirm.' } });
  }
  const uid = req.user.uid;
  const collections = ['catalogues', 'catalogueSlugs', 'products', 'customers', 'enquiries', 'orders', 'posters', 'marketingCopies'];
  const refs = [adminDb.collection('businesses').doc(uid)];
  for (const name of collections) {
    const snap = await adminDb.collection(name).where('ownerId', '==', uid).get();
    snap.docs.forEach((d) => refs.push(d.ref));
  }
  await deleteRefsInChunks(refs);
  res.json({ ok: true });
});

// Shareable public product catalogue rendered server-side via exact slug reservation lookup
app.get('/c/:slug', async (req, res) => {
  const slug = String(req.params.slug || '').trim().toLowerCase();
  if (!SAFE_SLUG.test(slug)) {
    return res.status(404).type('text/html').send('<!doctype html><html><head><title>Not Found</title></head><body style="font-family:system-ui;padding:48px;text-align:center;"><h1>Catalogue not found</h1></body></html>');
  }
  const slugDoc = await adminDb.collection('catalogueSlugs').doc(slug).get();
  if (!slugDoc.exists) {
    return res.status(404).type('text/html').send('<!doctype html><html><head><title>Not Found</title></head><body style="font-family:system-ui;padding:48px;text-align:center;"><h1>Catalogue not found</h1><p>This catalogue is private or does not exist.</p></body></html>');
  }
  const { catalogueId, ownerId } = slugDoc.data();
  const catDoc = await adminDb.collection('catalogues').doc(catalogueId).get();
  if (!catDoc.exists) {
    return res.status(404).type('text/html').send('<!doctype html><html><head><title>Not Found</title></head><body style="font-family:system-ui;padding:48px;text-align:center;"><h1>Catalogue not found</h1></body></html>');
  }
  const cat = catDoc.data();
  if (cat.ownerId !== ownerId || !cat.isPublished) {
    return res.status(404).type('text/html').send('<!doctype html><html><head><title>Not Found</title></head><body style="font-family:system-ui;padding:48px;text-align:center;"><h1>Catalogue not found</h1><p>This catalogue is private or does not exist.</p></body></html>');
  }
  const bizDoc = await adminDb.collection('businesses').doc(cat.ownerId).get();
  const biz = bizDoc.exists ? bizDoc.data() : { name: 'DukaanAI Store', brandColor: '#0F6A51' };
  const prodSnap = await adminDb.collection('products').where('ownerId', '==', cat.ownerId).where('catalogueId', '==', catDoc.id).get();
  const products = prodSnap.docs.map((d) => d.data());
  const accent = /^#[0-9A-Fa-f]{6}$/.test(biz.brandColor || '') ? biz.brandColor : '#0F6A51';
  const waDigits = String(biz.whatsapp || biz.phone || '').replace(/[^\d]/g, '');
  const dir = cat.language === 'ur' ? 'rtl' : 'ltr';

  const cardsHtml = products.length
    ? products.map((p) => {
        const waMsg = encodeURIComponent(`Hi ${biz.name}, I'm interested in ${p.name} (${formatInr(p.pricePaise)}/${p.unit}).`);
        return `<article style="background:#fff;border:1px solid #e4dfd5;border-radius:14px;padding:16px;display:flex;flex-direction:column;gap:8px;">
          <strong>${escapeHtml(p.name)}</strong>
          ${p.description ? `<p style="margin:0;color:#5d6660;font-size:.92rem;">${escapeHtml(p.description)}</p>` : ''}
          <div style="margin-top:auto;display:flex;justify-content:space-between;align-items:baseline;">
            <span style="font-weight:700;color:${accent};font-size:1.15rem;">${escapeHtml(formatInr(p.pricePaise))}</span>
            <span style="color:#5d6660;font-size:.86rem;">per ${escapeHtml(p.unit)}</span>
          </div>
          ${!p.isAvailable ? '<span style="color:#b42318;font-weight:600;font-size:.85rem;">Out of stock</span>' : waDigits ? `<a href="https://wa.me/${waDigits}?text=${waMsg}" target="_blank" rel="noopener noreferrer" style="text-align:center;background:${accent};color:#fff;padding:10px;border-radius:10px;text-decoration:none;font-weight:600;">Order on WhatsApp</a>` : ''}
        </article>`;
      }).join('')
    : '<p style="color:#5d6660;">No products published in this catalogue yet.</p>';

  res.type('text/html; charset=utf-8').send(`<!doctype html>
<html lang="${escapeHtml(cat.language || 'en')}" dir="${dir}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(cat.title)} — ${escapeHtml(biz.name)}</title></head>
<body style="margin:0;font-family:system-ui,-apple-system,'Noto Sans','Noto Sans Devanagari','Noto Naskh Arabic',sans-serif;background:#faf8f4;color:#171c19;">
  <main style="max-width:920px;margin:0 auto;padding:20px 16px 56px;">
    <header style="background:${accent};color:#fff;border-radius:18px;padding:26px 24px;margin-bottom:22px;">
      <h1 style="margin:0 0 6px;">${escapeHtml(cat.title)}</h1>
      <p style="margin:0;opacity:.92;">${escapeHtml(biz.name)}${biz.city ? ` • ${escapeHtml(biz.city)}` : ''}</p>
      ${cat.description ? `<p style="margin:10px 0 0;opacity:.9;">${escapeHtml(cat.description)}</p>` : ''}
    </header>
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:14px;">${cardsHtml}</div>
    <footer style="text-align:center;margin-top:36px;color:#5d6660;font-size:.85rem;">Prices and availability entered by ${escapeHtml(biz.name)}. Catalogue created with DukaanAI.</footer>
  </main>
</body></html>`);
});

app.get('/privacy', (_req, res) => {
  res.type('text/html; charset=utf-8').send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>DukaanAI — Privacy Policy &amp; Data Deletion</title>
  <style>
    body{font-family:system-ui,-apple-system,sans-serif;background:#faf8f4;color:#171c19;max-width:780px;margin:0 auto;padding:32px 18px 64px;line-height:1.6}
    h1{color:#0f6a51;margin-bottom:4px}
    h2{color:#0f6a51;font-size:1.15rem;margin-top:26px;margin-bottom:6px}
    .meta{color:#5d6660;font-size:.92rem;margin-bottom:22px}
    .card{background:#fff;border:1px solid #e2ddd2;border-radius:14px;padding:16px 18px;margin:18px 0}
    a{color:#0f6a51;font-weight:600}
  </style>
</head>
<body>
  <h1>DukaanAI Privacy Policy</h1>
  <p class="meta">Effective Date: December 28, 2026 &bull; App ID: com.dukaanai.app (v1.1.0)</p>

  <p>DukaanAI helps small business owners create promotional posters, publish mobile product catalogues, and record customer orders. We collect only what is needed to run the app for your shop.</p>

  <h2>1. Information We Collect</h2>
  <ul>
    <li><strong>Google Sign-In (Firebase Authentication):</strong> Your name, email address, and Google account identifier. DukaanAI never receives or stores your Google password.</li>
    <li><strong>Business &amp; Store Records (Cloud Firestore):</strong> Shop profile, optional phone/WhatsApp number, products, prices, catalogues, poster metadata, customers, enquiries, orders, and marketing copies you choose to enter.</li>
    <li><strong>Photos:</strong> Selected images via the Android Photo Picker are processed on your device to render posters; DukaanAI does not scan your full photo gallery.</li>
    <li><strong>Voice Input:</strong> Microphone access (<code>RECORD_AUDIO</code>) is requested only when you tap the Voice Assistant button to transcribe your command using your device&rsquo;s speech service.</li>
    <li><strong>Operational Counters:</strong> Non-advertising request timestamps, error codes, and usage counts used for quota enforcement, security, and reliability.</li>
  </ul>

  <h2>2. Permissions &amp; Data We Do Not Collect</h2>
  <p>DukaanAI does <strong>not</strong> access contacts, SMS messages, call logs, or background GPS location, and we <strong>never sell</strong> personal or customer data to third parties or advertisers.</p>

  <h2>3. Security &amp; Sales Accuracy Notice</h2>
  <p>Traffic is encrypted in transit over HTTPS, and server-verified Firebase ID tokens isolate each business&rsquo;s records from other accounts (public catalogue links expose only published catalogue details and products). Sales dashboards and totals reflect information entered by the user and are not independently verified accounting, GST, or tax records.</p>

  <h2>4. AI Generation Notice</h2>
  <p>When an external AI provider is configured server-side, only the prompt needed to draft your marketing text is sent (API keys are never shipped in the app, and customer phone numbers/emails are excluded). Otherwise, DukaanAI uses clearly labeled template fallbacks.</p>

  <div class="card" id="delete-account">
    <h2 style="margin-top:0">5. Export &amp; Permanent Account Deletion</h2>
    <p><strong>Export:</strong> Inside DukaanAI, open <em>More &rarr; Settings &amp; Privacy &rarr; Export My Data</em> to download a JSON copy of your business records.</p>
    <p><strong>Delete in the app:</strong> Open <em>More &rarr; Settings &amp; Privacy &rarr; Delete Account Permanently</em> and confirm while signed in. Your shop profile, products, catalogues, posters, customers, enquiries, orders, and marketing copies are permanently removed from Cloud Firestore.</p>
    <p style="margin-bottom:0"><strong>Can&rsquo;t access the app?</strong> Email your DukaanAI support/Grievance Officer contact listed on the Google Play Store page from your signed-in Google email with the subject <em>&ldquo;DukaanAI Account Deletion Request&rdquo;</em> for removal within 7 days of verification.</p>
  </div>

  <p><a href="/">&larr; Back to DukaanAI</a></p>
</body>
</html>`);
});

app.use(express.static(path.join(__dirname, 'public')));
app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const port = Number(process.env.PORT || 8080);
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
app.listen(port, host, () => {
  console.log(`DukaanAI running at http://localhost:${process.env.PORT || 8080}`);
});
