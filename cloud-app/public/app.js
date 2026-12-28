import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js';
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged,
} from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-auth.js';
import {
  getFirestore, collection, doc, getDoc, setDoc, addDoc, updateDoc, deleteDoc,
  query, where, onSnapshot,
} from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js';

// Normalize 127.0.0.1 -> localhost so Firebase Auth popup domains match cleanly
const standaloneUrl = new URL(window.location.href);
if (standaloneUrl.hostname === '127.0.0.1') {
  standaloneUrl.hostname = 'localhost';
  window.location.replace(standaloneUrl.toString());
}

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const fmtInr = (paise) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: paise % 100 === 0 ? 0 : 2 }).format(Number(paise || 0) / 100);
const slugify = (s) => (s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 36) || 'shop') + '-' + Math.random().toString(36).slice(2, 7);

const I18N = {
  en: { tagline: 'Create. Sell. Grow.', home: 'Home', posters: 'Poster Studio', marketing: 'Marketing Copy', catalogue: 'Catalogues', orders: 'Orders & CRM', settings: 'Settings & Privacy' },
  hi: { tagline: 'बनाएं। बेचें। बढ़ें।', home: 'होम', posters: 'पोस्टर स्टूडियो', marketing: 'मार्केटिंग कॉपी', catalogue: 'कैटलॉग', orders: 'ऑर्डर व ग्राहक', settings: 'सेटिंग्स व गोपनीयता' },
  ur: { tagline: 'بنائیں۔ بیچیں۔ بڑھیں۔', home: 'ہوم', posters: 'پوسٹر اسٹوڈیو', marketing: 'مارکیٹنگ کاپی', catalogue: 'کیٹلاگ', orders: 'آرڈرز اور گاہک', settings: 'سیٹنگز اور پرائیویسی' },
};

const TEMPLATES = {
  kirana_fresh: { bg: '#F4FBF6', surface: '#FFFFFF', primary: '#0F6A51', accent: '#C85A17', ink: '#13201A' },
  fest_diwali: { bg: '#21120E', surface: '#311B14', primary: '#F59E0B', accent: '#B45309', ink: '#FFFBEB' },
  fest_eid: { bg: '#0C231D', surface: '#13332B', primary: '#D4AF37', accent: '#C85A17', ink: '#F0FDF4' },
  clothing_atelier: { bg: '#FAF5F0', surface: '#FFFFFF', primary: '#7C2D12', accent: '#B45309', ink: '#1E1714' },
  bakery_warm: { bg: '#FFF6ED', surface: '#FFFFFF', primary: '#9A3412', accent: '#D97706', ink: '#241610' },
  electronics_pro: { bg: '#0F172A', surface: '#182235', primary: '#38BDF8', accent: '#F59E0B', ink: '#F1F5F9' },
  beauty_glow: { bg: '#FDF2F4', surface: '#FFFFFF', primary: '#9F1239', accent: '#B45309', ink: '#261217' },
};

const state = {
  lang: localStorage.getItem('dukaan_lang') || 'en',
  theme: localStorage.getItem('dukaan_theme') || 'light',
  user: null,
  business: null,
  bizLoaded: false,
  catalogues: [],
  products: [],
  customers: [],
  orders: [],
  posters: [],
  unsubs: [],
  posterImg: null,
  lastVoiceAction: null,
};

let app, auth, db;
const OperationType = { CREATE: 'create', UPDATE: 'update', DELETE: 'delete', LIST: 'list', GET: 'get', WRITE: 'write' };

function handleFirestoreError(error, operationType, path) {
  const u = auth?.currentUser;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: { userId: u?.uid, email: u?.email, emailVerified: u?.emailVerified },
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  showAlert(`Could not complete ${operationType} on ${path}: ${errInfo.error}`);
}

let toastTimer;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
}

function showAlert(htmlMsg, isHtml = false) {
  const el = $('alert-banner');
  if (isHtml) el.innerHTML = htmlMsg;
  else el.textContent = htmlMsg;
  el.hidden = false;
}

function clearAlert() {
  $('alert-banner').hidden = true;
}

function applyTheme(theme) {
  state.theme = theme;
  document.documentElement.dataset.theme = theme;
  localStorage.setItem('dukaan_theme', theme);
  $('theme-btn').textContent = theme === 'dark' ? 'Light' : 'Dark';
}

function applyLang(lang) {
  state.lang = lang;
  localStorage.setItem('dukaan_lang', lang);
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ur' ? 'rtl' : 'ltr';
  const t = I18N[lang] || I18N.en;
  $('i18n-tagline').textContent = t.tagline;
  $('nav-dashboard').textContent = t.home;
  $('nav-posters').textContent = t.posters;
  $('nav-marketing').textContent = t.marketing;
  $('nav-catalogue').textContent = t.catalogue;
  $('nav-orders').textContent = t.orders;
  $('nav-settings').textContent = t.settings;
  document.querySelectorAll('[data-lang]').forEach((b) => b.classList.toggle('active', b.dataset.lang === lang));
  renderPosterCanvas();
}

function switchView(view) {
  document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  document.querySelectorAll('.view').forEach((s) => { s.hidden = s.id !== `view-${view}`; });
  if (view === 'posters') renderPosterCanvas();
  if (view === 'dashboard') renderDashboard();
}

async function ensureSignedIn() {
  if (auth.currentUser) return auth.currentUser;
  try {
    const provider = new GoogleAuthProvider();
    const res = await signInWithPopup(auth, provider);
    clearAlert();
    return res.user;
  } catch (err) {
    const code = err?.code || '';
    if (window.self !== window.top || ['auth/popup-blocked', 'auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/unauthorized-domain'].includes(code)) {
      showAlert(`Sign-in popup could not open (${esc(code || 'blocked')}). <a href="${esc(standaloneUrl.toString())}" target="_blank" rel="noopener noreferrer" style="color:inherit;text-decoration:underline;font-weight:700;">Open in Browser to Sign In</a>`, true);
    } else {
      showAlert(`Sign-in failed: ${err?.message || code}`);
    }
    return null;
  }
}

async function authedFetch(url, opts = {}) {
  const user = await ensureSignedIn();
  if (!user) throw new Error('Sign in cancelled');
  const idToken = await user.getIdToken();
  const headers = { ...(opts.headers || {}), Authorization: `Bearer ${idToken}` };
  if (opts.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
  const res = await fetch(url, { ...opts, headers });
  if (!res.ok) {
    const j = await res.json().catch(() => ({}));
    throw new Error(j.error?.message || `HTTP ${res.status}`);
  }
  return res;
}

function clearSubscriptions() {
  state.unsubs.forEach((fn) => { try { fn(); } catch {} });
  state.unsubs = [];
}

function attachRealtimeListeners(user) {
  clearSubscriptions();
  state.bizLoaded = false;

  getDoc(doc(db, 'businesses', user.uid))
    .then((snap) => {
      if (snap.exists()) {
        state.business = snap.data();
        $('dash-shop-title').textContent = state.business.name;
        $('b-name').value = state.business.name || '';
        $('b-cat').value = state.business.category || 'kirana';
        $('b-color').value = state.business.brandColor || '#0F6A51';
        $('b-phone').value = state.business.whatsapp || state.business.phone || '';
        $('b-city').value = state.business.city || '';
        $('b-desc').value = state.business.description || '';
        renderPosterCanvas();
      }
      state.bizLoaded = true;
    })
    .catch((err) => {
      state.bizLoaded = true;
      handleFirestoreError(err, OperationType.GET, `businesses/${user.uid}`);
    });

  const bindList = (colName, assign) => {
    const q = query(collection(db, colName), where('ownerId', '==', user.uid));
    const unsub = onSnapshot(q, (snap) => {
      assign(snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))));
      renderAll();
    }, (err) => handleFirestoreError(err, OperationType.LIST, colName));
    state.unsubs.push(unsub);
  };

  bindList('catalogues', (rows) => { state.catalogues = rows; });
  bindList('products', (rows) => { state.products = rows; });
  bindList('customers', (rows) => { state.customers = rows; });
  bindList('orders', (rows) => { state.orders = rows; });
  bindList('posters', (rows) => { state.posters = rows; });
}

function renderAll() {
  renderDashboard();
  renderCatalogues();
  renderOrdersAndCustomers();
  $('posters-saved').textContent = state.posters.length ? `${state.posters.length} poster(s) saved to your account.` : '';
}

function renderDashboard() {
  const activeOrders = state.orders.filter((o) => o.status !== 'cancelled');
  const salesPaise = activeOrders.reduce((s, o) => s + Number(o.totalPaise || 0), 0);
  const duesPaise = activeOrders.reduce((s, o) => s + Math.max(Number(o.totalPaise || 0) - Number(o.paidPaise || 0), 0), 0);
  const openCount = activeOrders.filter((o) => ['pending', 'confirmed', 'packed'].includes(o.status)).length;

  $('kpi-sales').textContent = fmtInr(salesPaise);
  $('kpi-orders-sub').textContent = `${activeOrders.length} orders`;
  $('kpi-dues').textContent = fmtInr(duesPaise);
  $('kpi-pending-sub').textContent = `${openCount} open orders`;
  $('kpi-customers').textContent = String(state.customers.length);
  $('kpi-products').textContent = String(state.products.length);

  // 14-day Canvas chart
  const canvas = $('sales-chart');
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  const buckets = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const sum = activeOrders.filter((o) => String(o.createdAt).startsWith(key)).reduce((a, b) => a + Number(b.totalPaise || 0), 0);
    buckets.push({ key, sum });
  }
  const maxV = Math.max(1, ...buckets.map((b) => b.sum));
  const primary = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim() || '#0F6A51';
  const track = getComputedStyle(document.documentElement).getPropertyValue('--surface-alt').trim() || '#F2EFE8';
  const slot = W / buckets.length;
  buckets.forEach((b, idx) => {
    const x = idx * slot + slot * 0.2;
    const bw = slot * 0.6;
    ctx.fillStyle = track;
    ctx.fillRect(x, 12, bw, H - 36);
    if (b.sum > 0) {
      const h = Math.max(6, (b.sum / maxV) * (H - 36));
      ctx.fillStyle = primary;
      ctx.fillRect(x, H - 24 - h, bw, h);
    }
  });
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--muted').trim() || '#5D6660';
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillText(buckets[0].key.slice(5), 6, H - 6);
  ctx.fillText(buckets[buckets.length - 1].key.slice(5), W - 46, H - 6);

  if (!state.user) {
    $('dash-recent-orders').textContent = 'Sign in with Google when you save your first order, product, or poster.';
  } else if (!state.orders.length) {
    $('dash-recent-orders').textContent = 'No orders recorded yet. Head to Orders & CRM to add your first sale.';
  } else {
    $('dash-recent-orders').innerHTML = `<table><thead><tr><th>Order</th><th>Customer</th><th>Item</th><th>Total</th><th>Status</th></tr></thead><tbody>${state.orders.slice(0, 5).map((o) => `<tr><td>${esc(o.orderNumber)}</td><td>${esc(o.customerName)}</td><td>${esc(o.itemName)} ×${o.quantity}</td><td><strong>${esc(fmtInr(o.totalPaise))}</strong></td><td><span class="badge">${esc(o.status)}</span></td></tr>`).join('')}</tbody></table>`;
  }
}

function contrastInk(hex) {
  const c = hex.replace('#', '');
  const lum = (0.2126 * parseInt(c.slice(0, 2), 16) + 0.7152 * parseInt(c.slice(2, 4), 16) + 0.0722 * parseInt(c.slice(4, 6), 16)) / 255;
  return lum > 0.52 ? '#171B19' : '#FFFFFF';
}

function renderPosterCanvas() {
  const canvas = $('poster-canvas');
  if (!canvas) return;
  const format = $('p-format').value || 'square';
  const dims = format === 'story' ? [1080, 1920] : format === 'landscape' ? [1200, 628] : [1080, 1080];
  canvas.width = dims[0]; canvas.height = dims[1];
  const [W, H] = dims;
  const ctx = canvas.getContext('2d');
  const pal = TEMPLATES[$('p-template').value] || TEMPLATES.kirana_fresh;
  const bizName = state.business?.name || 'Your Shop Name';
  const product = $('p-name').value.trim() || 'Premium Basmati Rice 5kg';
  const price = $('p-price').value.trim() || '₹540';
  const offer = $('p-offer').value.trim();
  const headline = $('p-headline').value.trim() || product;
  const sub = $('p-sub').value.trim() || 'Available now at our store';
  const isRtl = state.lang === 'ur';
  ctx.direction = isRtl ? 'rtl' : 'ltr';

  ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = pal.primary; ctx.fillRect(0, 0, W, 14);

  const isLand = format === 'landscape';
  const box = isLand ? { x: 64, y: 84, w: 460, h: 460 } : format === 'story' ? { x: 96, y: 380, w: 888, h: 780 } : { x: 110, y: 244, w: 860, h: 470 };

  // Photo or clean monogram frame
  ctx.save();
  ctx.beginPath(); ctx.roundRect(box.x, box.y, box.w, box.h, 28); ctx.clip();
  if (state.posterImg) {
    const img = state.posterImg;
    const scale = Math.max(box.w / img.width, box.h / img.height);
    const dw = img.width * scale, dh = img.height * scale;
    ctx.drawImage(img, box.x + (box.w - dw) / 2, box.y + (box.h - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = pal.surface; ctx.fillRect(box.x, box.y, box.w, box.h);
    ctx.fillStyle = pal.primary + '22';
    ctx.beginPath(); ctx.arc(box.x + box.w / 2, box.y + box.h / 2, Math.min(box.w, box.h) * 0.25, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = pal.primary; ctx.font = 'bold 120px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText((product.charAt(0) || 'D').toUpperCase(), box.x + box.w / 2, box.y + box.h / 2);
  }
  ctx.restore();
  ctx.strokeStyle = pal.primary + '33'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(box.x, box.y, box.w, box.h, 28); ctx.stroke();

  if (offer) {
    const px = box.x + 24, py = box.y + 24;
    ctx.fillStyle = pal.accent;
    ctx.beginPath(); ctx.roundRect(px, py, 270, 56, 28); ctx.fill();
    ctx.fillStyle = contrastInk(pal.accent);
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(offer.slice(0, 22), px + 135, py + 29);
  }

  ctx.textBaseline = 'alphabetic';
  if (isLand) {
    const cx = 860;
    ctx.textAlign = 'center';
    ctx.fillStyle = pal.primary; ctx.font = 'bold 26px system-ui, sans-serif'; ctx.fillText(bizName, cx, 132);
    ctx.fillStyle = pal.ink; ctx.font = 'bold 44px system-ui, sans-serif'; ctx.fillText(headline.slice(0, 26), cx, 232);
    ctx.fillStyle = pal.ink + 'CC'; ctx.font = '24px system-ui, sans-serif'; ctx.fillText(product.slice(0, 36), cx, 290);
    ctx.fillStyle = pal.primary; ctx.font = 'bold 64px system-ui, sans-serif'; ctx.fillText(price, cx, 398);
    ctx.fillStyle = pal.primary; ctx.beginPath(); ctx.roundRect(cx - 210, 444, 420, 64, 16); ctx.fill();
    ctx.fillStyle = contrastInk(pal.primary); ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText(state.lang === 'hi' ? 'अभी ऑर्डर करें' : state.lang === 'ur' ? 'ابھی آرڈر کریں' : 'Order Now', cx, 485);
  } else {
    const isStory = format === 'story';
    ctx.textAlign = 'start';
    ctx.fillStyle = pal.primary; ctx.font = `bold ${isStory ? 34 : 28}px system-ui, sans-serif`;
    ctx.fillText(bizName, 92, isStory ? 128 : 94);
    ctx.textAlign = 'center';
    ctx.fillStyle = pal.ink; ctx.font = `bold ${isStory ? 54 : 44}px system-ui, sans-serif`;
    ctx.fillText(headline.slice(0, 28), W / 2, isStory ? 250 : 178);
    ctx.fillStyle = pal.primary; ctx.font = `bold ${isStory ? 92 : 76}px system-ui, sans-serif`;
    ctx.fillText(price, W / 2, isStory ? 1310 : 828);
    ctx.fillStyle = pal.ink; ctx.font = `600 ${isStory ? 32 : 25}px system-ui, sans-serif`;
    ctx.fillText(product.slice(0, 36), W / 2, isStory ? 1365 : 872);
    ctx.fillStyle = pal.ink + 'AA'; ctx.font = `${isStory ? 26 : 21}px system-ui, sans-serif`;
    ctx.fillText(sub.slice(0, 46), W / 2, isStory ? 1420 : 914);
    const btnY = isStory ? 1540 : 950;
    ctx.fillStyle = pal.primary; ctx.beginPath(); ctx.roundRect(190, btnY, W - 380, isStory ? 86 : 68, 18); ctx.fill();
    ctx.fillStyle = contrastInk(pal.primary); ctx.font = `bold ${isStory ? 30 : 25}px system-ui, sans-serif`;
    ctx.fillText(state.lang === 'hi' ? 'अभी ऑर्डर करें' : state.lang === 'ur' ? 'ابھی آرڈر کریں' : 'Order Now', W / 2, btnY + (isStory ? 52 : 43));
  }

  ctx.textAlign = 'right';
  ctx.fillStyle = pal.ink + '88'; ctx.font = '600 18px system-ui, sans-serif';
  ctx.fillText('Made with DukaanAI', W - 28, H - 24);
}

function renderCatalogues() {
  const select = $('pr-cat');
  select.innerHTML = state.catalogues.length
    ? state.catalogues.map((c) => `<option value="${esc(c.id)}">${esc(c.title)}</option>`).join('')
    : '<option value="">Create a catalogue first</option>';

  const list = $('catalogues-list');
  if (!state.catalogues.length) {
    list.innerHTML = '<div class="card muted">No catalogues created yet. Create your first catalogue above to get a shareable public link.</div>';
    return;
  }
  list.innerHTML = state.catalogues.map((c) => {
    const items = state.products.filter((p) => p.catalogueId === c.id);
    const pubUrl = `${window.location.origin}/c/${encodeURIComponent(c.slug)}`;
    return `<article class="card stack">
      <div class="row-between">
        <div><strong>${esc(c.title)}</strong> <span class="badge">${c.isPublished ? 'Published' : 'Draft'}</span><div class="muted small">${esc(c.description || '')}</div></div>
        <div class="row-gap">
          <a href="${esc(pubUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary small-btn">Open Link</a>
          <button class="btn btn-ghost small-btn" data-copy-link="${esc(pubUrl)}" type="button">Copy Link</button>
          <button class="btn btn-danger small-btn" data-del-cat="${esc(c.id)}" type="button">Delete</button>
        </div>
      </div>
      ${items.length ? `<table><thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Action</th></tr></thead><tbody>${items.map((p) => `<tr><td>${esc(p.name)}</td><td>${esc(p.category)}</td><td><strong>${esc(fmtInr(p.pricePaise))}</strong> / ${esc(p.unit)}</td><td><button class="btn btn-ghost small-btn" data-del-prod="${esc(p.id)}" type="button">Remove</button></td></tr>`).join('')}</tbody></table>` : '<div class="muted small">No products in this catalogue yet.</div>'}
    </article>`;
  }).join('');

  list.querySelectorAll('[data-copy-link]').forEach((b) => b.addEventListener('click', () => {
    navigator.clipboard?.writeText(b.dataset.copyLink);
    toast('Catalogue link copied');
  }));
  list.querySelectorAll('[data-del-cat]').forEach((b) => b.addEventListener('click', async () => {
    try {
      await authedFetch(`/api/v1/catalogues/${encodeURIComponent(b.dataset.delCat)}`, { method: 'DELETE' });
      toast('Catalogue removed');
    } catch (err) { showAlert(err.message); }
  }));
  list.querySelectorAll('[data-del-prod]').forEach((b) => b.addEventListener('click', async () => {
    try { await deleteDoc(doc(db, 'products', b.dataset.delProd)); toast('Product removed'); }
    catch (err) { handleFirestoreError(err, OperationType.DELETE, `products/${b.dataset.delProd}`); }
  }));
}

function renderOrdersAndCustomers() {
  if (!state.orders.length) {
    $('orders-table').textContent = 'No orders recorded yet.';
  } else {
    $('orders-table').innerHTML = `<table><thead><tr><th>Order</th><th>Customer</th><th>Item</th><th>Total</th><th>Paid</th><th>Status</th><th>Actions</th></tr></thead><tbody>${state.orders.map((o) => `<tr>
      <td>${esc(o.orderNumber)}</td><td>${esc(o.customerName)}</td><td>${esc(o.itemName)} ×${o.quantity}</td>
      <td><strong>${esc(fmtInr(o.totalPaise))}</strong></td><td>${esc(fmtInr(o.paidPaise))}</td>
      <td><span class="badge ${o.paymentStatus !== 'paid' ? 'badge-warn' : ''}">${esc(o.status)} / ${esc(o.paymentStatus)}</span></td>
      <td class="row-gap">
        ${o.paymentStatus !== 'paid' && o.status !== 'cancelled' ? `<button class="btn btn-secondary small-btn" data-mark-paid="${esc(o.id)}" data-total="${o.totalPaise}" type="button">Mark Paid</button>` : ''}
        <button class="btn btn-ghost small-btn" data-del-ord="${esc(o.id)}" type="button">Delete</button>
      </td></tr>`).join('')}</tbody></table>`;
    $('orders-table').querySelectorAll('[data-mark-paid]').forEach((b) => b.addEventListener('click', async () => {
      try {
        await updateDoc(doc(db, 'orders', b.dataset.markPaid), { status: 'completed', paymentStatus: 'paid', paidPaise: Number(b.dataset.total) });
        toast('Order marked paid');
      } catch (err) { handleFirestoreError(err, OperationType.UPDATE, `orders/${b.dataset.markPaid}`); }
    }));
    $('orders-table').querySelectorAll('[data-del-ord]').forEach((b) => b.addEventListener('click', async () => {
      try { await deleteDoc(doc(db, 'orders', b.dataset.delOrd)); toast('Order deleted'); }
      catch (err) { handleFirestoreError(err, OperationType.DELETE, `orders/${b.dataset.delOrd}`); }
    }));
  }

  if (!state.customers.length) {
    $('customers-list').textContent = 'No customers saved yet.';
  } else {
    $('customers-list').innerHTML = `<table><thead><tr><th>Name</th><th>Phone</th><th>Note</th><th></th></tr></thead><tbody>${state.customers.map((c) => `<tr><td><strong>${esc(c.name)}</strong></td><td>${esc(c.phone || '—')}</td><td class="muted">${esc(c.notes || '')}</td><td><button class="btn btn-ghost small-btn" data-del-cust="${esc(c.id)}" type="button">Remove</button></td></tr>`).join('')}</tbody></table>`;
    $('customers-list').querySelectorAll('[data-del-cust]').forEach((b) => b.addEventListener('click', async () => {
      try { await deleteDoc(doc(db, 'customers', b.dataset.delCust)); toast('Customer removed'); }
      catch (err) { handleFirestoreError(err, OperationType.DELETE, `customers/${b.dataset.delCust}`); }
    }));
  }
}

async function boot() {
  const cfg = await fetch('/firebase-config.json').then((r) => r.json());
  app = initializeApp(cfg);
  auth = getAuth(app);
  db = getFirestore(app, cfg.firestoreDatabaseId);

  onAuthStateChanged(auth, (user) => {
    state.user = user;
    if (user) {
      $('auth-slot').innerHTML = `<div class="small muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(user.displayName || user.email)}</div><button id="signout-btn" class="btn btn-ghost small-btn full" type="button">Sign Out</button>`;
      $('signout-btn').addEventListener('click', async () => { clearSubscriptions(); await signOut(auth); });
      attachRealtimeListeners(user);
    } else {
      clearSubscriptions();
      state.business = null; state.bizLoaded = false; state.catalogues = []; state.products = []; state.customers = []; state.orders = []; state.posters = [];
      $('dash-shop-title').textContent = 'Your Shop Dashboard';
      $('auth-slot').innerHTML = '<button id="google-signin-btn" class="btn btn-primary full" type="button">Sign in with Google</button>';
      $('google-signin-btn').addEventListener('click', ensureSignedIn);
      renderAll();
    }
  });

  // UI listeners
  document.querySelectorAll('.nav-btn').forEach((b) => b.addEventListener('click', () => switchView(b.dataset.view)));
  document.querySelectorAll('[data-jump]').forEach((b) => b.addEventListener('click', () => switchView(b.dataset.jump)));
  document.querySelectorAll('[data-lang]').forEach((b) => b.addEventListener('click', () => applyLang(b.dataset.lang)));
  $('theme-btn').addEventListener('click', () => applyTheme(state.theme === 'dark' ? 'light' : 'dark'));

  // Poster inputs live re-render
  ['p-name', 'p-price', 'p-offer', 'p-headline', 'p-sub', 'p-template', 'p-format'].forEach((id) => $(id).addEventListener('input', renderPosterCanvas));
  $('p-photo').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => { state.posterImg = img; renderPosterCanvas(); };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
  $('p-download').addEventListener('click', () => {
    renderPosterCanvas();
    const link = document.createElement('a');
    link.download = `dukaanai-poster-${Date.now()}.png`;
    link.href = $('poster-canvas').toDataURL('image/png');
    link.click();
    toast('Poster PNG downloaded');
  });
  $('poster-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    renderPosterCanvas();
    const user = await ensureSignedIn(); if (!user) return;
    try {
      await addDoc(collection(db, 'posters'), {
        ownerId: user.uid,
        productName: $('p-name').value.trim().slice(0, 80),
        priceText: $('p-price').value.trim().slice(0, 32),
        offerText: $('p-offer').value.trim().slice(0, 40),
        headline: $('p-headline').value.trim().slice(0, 80),
        templateId: $('p-template').value,
        language: state.lang,
        format: $('p-format').value,
        createdAt: new Date().toISOString(),
      });
      toast('Poster saved! Click Download PNG to share.');
    } catch (err) { handleFirestoreError(err, OperationType.CREATE, 'posters'); }
  });

  // Marketing assistant
  $('mkt-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await authedFetch('/api/v1/marketing/generate', {
        method: 'POST',
        body: JSON.stringify({
          type: $('m-type').value,
          language: state.lang,
          businessName: state.business?.name || '',
          productName: $('m-product').value.trim(),
          priceText: $('m-price').value.trim(),
          offerText: $('m-offer').value.trim(),
          festivalName: $('m-festival').value.trim(),
          details: $('m-details').value.trim(),
          contact: state.business?.whatsapp || state.business?.phone || '',
        }),
      });
      const data = await res.json();
      $('m-output').value = data.item.outputText;
      $('m-meta').textContent = data.meta.fallbackReason || 'Generated successfully.';
      toast('Marketing copy generated');
    } catch (err) { showAlert(err.message); }
  });
  $('m-copy').addEventListener('click', () => {
    if ($('m-output').value) { navigator.clipboard?.writeText($('m-output').value); toast('Copied to clipboard'); }
  });
  $('m-whatsapp').addEventListener('click', () => {
    const txt = $('m-output').value;
    if (txt) window.open(`https://wa.me/?text=${encodeURIComponent(txt)}`, '_blank', 'noopener');
  });

  // Business profile
  $('biz-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const user = await ensureSignedIn(); if (!user) return;
    if (!state.bizLoaded) {
      try {
        const snap = await getDoc(doc(db, 'businesses', user.uid));
        if (snap.exists()) state.business = snap.data();
        state.bizLoaded = true;
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `businesses/${user.uid}`);
        return;
      }
    }
    const name = $('b-name').value.trim();
    const data = {
      ownerId: user.uid,
      name,
      slug: state.business?.slug || slugify(name),
      category: $('b-cat').value,
      brandColor: $('b-color').value,
      phone: $('b-phone').value.trim(),
      whatsapp: $('b-phone').value.trim(),
      city: $('b-city').value.trim(),
      description: $('b-desc').value.trim(),
      defaultLanguage: state.lang,
      createdAt: state.business?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    try {
      await setDoc(doc(db, 'businesses', user.uid), data);
      state.business = data;
      $('dash-shop-title').textContent = data.name;
      renderPosterCanvas();
      toast('Business profile saved');
    } catch (err) { handleFirestoreError(err, OperationType.WRITE, `businesses/${user.uid}`); }
  });

  // Catalogues & products (creation goes through server transaction to reserve unique public slug)
  $('cat-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = $('c-title').value.trim();
    try {
      await authedFetch('/api/v1/catalogues', {
        method: 'POST',
        body: JSON.stringify({
          title,
          description: $('c-desc').value.trim(),
          language: state.lang,
          isPublished: $('c-pub').checked,
        }),
      });
      e.target.reset(); $('c-pub').checked = true;
      toast('Catalogue created');
    } catch (err) { showAlert(err.message); }
  });
  $('prod-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const user = await ensureSignedIn(); if (!user) return;
    const catalogueId = $('pr-cat').value;
    if (!catalogueId) { toast('Create a catalogue first'); return; }
    const pricePaise = Math.round(Number($('pr-price').value) * 100);
    try {
      await addDoc(collection(db, 'products'), {
        ownerId: user.uid,
        catalogueId,
        name: $('pr-name').value.trim(),
        category: $('pr-category').value.trim() || 'General',
        description: $('pr-desc').value.trim(),
        pricePaise,
        unit: $('pr-unit').value.trim() || 'piece',
        isAvailable: true,
        createdAt: new Date().toISOString(),
      });
      e.target.reset(); $('pr-unit').value = 'piece'; $('pr-category').value = 'General';
      toast('Product added');
    } catch (err) { handleFirestoreError(err, OperationType.CREATE, 'products'); }
  });
  $('cat-print-btn').addEventListener('click', () => window.print());

  // Orders & customers
  $('order-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const user = await ensureSignedIn(); if (!user) return;
    const quantity = Math.max(1, parseInt($('o-qty').value, 10) || 1);
    const unitPricePaise = Math.round(Number($('o-price').value) * 100);
    const totalPaise = quantity * unitPricePaise;
    const paidPaise = Math.min(totalPaise, Math.max(0, Math.round(Number($('o-paid').value || 0) * 100)));
    const paymentStatus = paidPaise >= totalPaise ? 'paid' : paidPaise > 0 ? 'partial' : 'pending';
    try {
      await addDoc(collection(db, 'orders'), {
        ownerId: user.uid,
        orderNumber: 'DK-' + Date.now().toString(36).toUpperCase().slice(-6),
        customerName: $('o-cust').value.trim(),
        itemName: $('o-item').value.trim(),
        quantity,
        unitPricePaise,
        totalPaise,
        paidPaise,
        status: paymentStatus === 'paid' ? 'completed' : 'pending',
        paymentStatus,
        createdAt: new Date().toISOString(),
      });
      e.target.reset(); $('o-qty').value = '1'; $('o-paid').value = '0';
      toast('Order saved');
    } catch (err) { handleFirestoreError(err, OperationType.CREATE, 'orders'); }
  });
  $('cust-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const user = await ensureSignedIn(); if (!user) return;
    try {
      await addDoc(collection(db, 'customers'), {
        ownerId: user.uid,
        name: $('cu-name').value.trim(),
        phone: $('cu-phone').value.trim(),
        notes: $('cu-notes').value.trim(),
        createdAt: new Date().toISOString(),
      });
      e.target.reset();
      toast('Customer saved');
    } catch (err) { handleFirestoreError(err, OperationType.CREATE, 'customers'); }
  });

  // Exports & deletion
  const downloadAuthed = async (url, filename) => {
    try {
      const res = await authedFetch(url);
      const blob = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = filename; a.click();
    } catch (err) { showAlert(err.message); }
  };
  $('export-csv-btn').addEventListener('click', () => downloadAuthed('/api/v1/export/orders-csv', 'dukaanai-orders-report.csv'));
  $('export-json-btn').addEventListener('click', () => downloadAuthed('/api/v1/export/json', 'dukaanai-data-export.json'));
  $('delete-data-btn').addEventListener('click', async () => {
    const confirmText = prompt('Type DELETE to permanently remove all your business records:');
    if (confirmText !== 'DELETE') return;
    try {
      await authedFetch('/api/v1/account/data', { method: 'DELETE', body: JSON.stringify({ confirmText: 'DELETE' }) });
      toast('All your records have been deleted.');
    } catch (err) { showAlert(err.message); }
  });

  // Voice assistant modal
  $('voice-open-btn').addEventListener('click', () => { $('voice-modal').hidden = false; $('voice-result').hidden = true; $('voice-confirm-row').hidden = true; });
  $('voice-close-btn').addEventListener('click', () => { $('voice-modal').hidden = true; });
  $('voice-mic-btn').addEventListener('click', () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { toast('Speech input unavailable in this browser — type your command instead.'); return; }
    const rec = new SR();
    rec.lang = state.lang === 'hi' ? 'hi-IN' : state.lang === 'ur' ? 'ur-IN' : 'en-IN';
    rec.onresult = (ev) => { $('voice-input').value = ev.results[0][0].transcript; };
    rec.start();
  });
  $('voice-run-btn').addEventListener('click', async () => {
    const transcript = $('voice-input').value.trim();
    if (!transcript) return;
    try {
      const res = await authedFetch('/api/v1/ai/voice-command', { method: 'POST', body: JSON.stringify({ transcript, language: state.lang }) });
      const data = await res.json();
      state.lastVoiceAction = data;
      $('voice-result').textContent = data.spokenReply + (data.requiresConfirmation ? ' (Please confirm before proceeding.)' : '');
      $('voice-result').hidden = false;
      $('voice-confirm-row').hidden = false;
      if ('speechSynthesis' in window) {
        const u = new SpeechSynthesisUtterance(data.spokenReply);
        u.lang = state.lang === 'hi' ? 'hi-IN' : state.lang === 'ur' ? 'ur-IN' : 'en-IN';
        speechSynthesis.speak(u);
      }
    } catch (err) { showAlert(err.message); }
  });
  $('voice-confirm-btn').addEventListener('click', () => {
    $('voice-modal').hidden = true;
    const act = state.lastVoiceAction;
    if (act?.suggestedTab) switchView(act.suggestedTab);
    if (act?.extracted?.productName) { $('p-name').value = act.extracted.productName; renderPosterCanvas(); }
  });

  applyTheme(state.theme);
  applyLang(state.lang);
}

boot().catch((err) => showAlert(`Failed to initialize app: ${err.message}`));
