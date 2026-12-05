import { formatToman, formatSize, unitLabel, parseSize, unitPrice } from '../core/normalize.js';
import { remaining } from '../core/deals.js';

// ---------- runtime (real extension, or demo data when opened as a plain page) ----------
const inExtension = typeof chrome !== 'undefined' && !!chrome.runtime?.id;
const send = inExtension ? (msg) => chrome.runtime.sendMessage(msg) : async (msg) => (await import('./demo.js')).handle(msg);
const store = {
  get: (k) => (inExtension ? chrome.storage.local.get(k) : Promise.resolve({})),
  set: (o) => (inExtension ? chrome.storage.local.set(o) : Promise.resolve()),
};

// ---------- static config ----------
const STORES = {
  grocery: [
    { id: 'snapp', name: 'اسنپ‌مارکت', color: '#3b82f6' },
    { id: 'snappfood', name: 'اسنپ‌فود', color: '#ec4899' },
    { id: 'okala', name: 'اکالا', color: '#e11d48' },
    { id: 'digikala', name: 'دیجی‌کالا', color: '#ef4444' },
    { id: 'digikalajet', name: 'دیجی‌کالا جت', color: '#f43f5e' },
  ],
  products: [
    { id: 'digikala', name: 'دیجی‌کالا', color: '#ef4444' },
    { id: 'technolife', name: 'تکنولایف', color: '#2563eb' },
  ],
};
const MODE = {
  grocery: {
    subtitle: 'سوپرمارکت‌های آنلاین',
    placeholder: 'نام کالاها را بنویسید (هر خط یک کالا)…\nمثلاً: 2 کیلو گوجه فرنگی',
    samples: [['🍊', 'نارنگی'], ['🥛', 'شیر کم‌چرب 1 لیتر'], ['🥚', 'تخم مرغ'], ['🍅', '2 کیلو گوجه فرنگی']],
  },
  products: {
    subtitle: 'دیجی‌کالا و تکنولایف',
    placeholder: 'نام کامل کالا، مثلاً:\nگوشی سامسونگ Galaxy A55 ظرفیت 256 گیگابایت رم 8',
    samples: [['📱', 'گوشی سامسونگ Galaxy A55 ظرفیت 256 گیگابایت رم 8 گیگابایت'], ['📱', 'گوشی شیائومی Redmi Note 14 Pro ظرفیت 256 گیگابایت رم 8 گیگابایت'], ['🎧', 'هدفون بی سیم اپل AirPods Pro 2']],
  },
};
const LOC_SOURCE = { snapp: 'اسنپ‌مارکت', manual: 'دستی', geo: 'موقعیت من', default: 'تهران' };
const OKALA_LOGIN = 'https://www.okala.com/';

// ---------- helpers ----------
const $ = (id) => document.getElementById(id);
const fa = (n) => Number(n).toLocaleString('fa-IR');
const params = new URLSearchParams(location.search);
const embedded = params.has('embedded');
if (embedded) document.body.classList.add('embedded');
else if (params.has('q') || !inExtension) document.body.classList.add('tab');

function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(n.style, v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) n.append(c);
  return n;
}
const svg = (path, cls = '') => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('fill', 'none');
  s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '2.4');
  if (cls) s.setAttribute('class', cls);
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('stroke-linecap', 'round');
  p.setAttribute('stroke-linejoin', 'round');
  p.setAttribute('d', path);
  s.append(p);
  return s;
};
const CHECK = 'M4.5 12.75l6 6 9-13.5';
const SPARK = 'M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z';

let toastTimer;
function toast(msg) {
  $('toastText').textContent = msg;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 2400);
}

// ---------- theme ----------
async function initTheme() {
  const { theme } = await store.get('theme');
  const dark = theme ? theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}
$('themeBtn').addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  store.set({ theme: next });
});
$('closeBtn').addEventListener('click', () => {
  if (embedded) parent.postMessage({ type: 'gc-close' }, '*');
  else window.close();
});

// ---------- state ----------
let mode = params.get('mode') === 'products' ? 'products' : 'grocery';
let status = { okalaLoggedIn: false, loc: null };

// The offer of the shop the user is looking at (Snappfood card / product page).
let ref = null;
try {
  ref = params.has('ref') ? JSON.parse(params.get('ref')) : null;
  if (ref && mode === 'grocery') {
    const size = parseSize(ref.size || ref.title);
    ref.sizeParsed = size.kind ? { kind: size.kind, value: size.value } : null;
    ref.unitPrice = unitPrice(ref.price, size);
  }
} catch {
  ref = null;
}

// ---------- header: location ----------
async function refreshStatus() {
  const st = await send({ type: 'getStatus' });
  if (!st?.ok) return;
  status = st;
  $('locText').textContent = LOC_SOURCE[st.loc.source] ?? 'تنظیم‌شده';
  $('lat').value = st.loc.lat;
  $('lng').value = st.loc.lng;
  renderChips();
}
$('locBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  $('locMenu').hidden = !$('locMenu').hidden;
});
$('locMenu').addEventListener('click', (e) => e.stopPropagation());
document.addEventListener('click', () => ($('locMenu').hidden = true));
$('saveLoc').addEventListener('click', async () => {
  const lat = parseFloat($('lat').value);
  const lng = parseFloat($('lng').value);
  if (!isFinite(lat) || !isFinite(lng)) return toast('مختصات معتبر نیست');
  await send({ type: 'setLocation', lat, lng, source: 'manual' });
  $('locMenu').hidden = true;
  toast('لوکیشن ذخیره شد');
  refreshStatus();
});
$('geoBtn').addEventListener('click', () => {
  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      await send({ type: 'setLocation', lat: pos.coords.latitude, lng: pos.coords.longitude, source: 'geo' });
      $('locMenu').hidden = true;
      toast('موقعیت فعلی شما ثبت شد');
      refreshStatus();
    },
    (err) => toast('دسترسی به موقعیت ممکن نشد: ' + err.message),
    { timeout: 10000 },
  );
});

// ---------- mode, chips, samples ----------
function setMode(m, { keepInput = false } = {}) {
  mode = m;
  store.set({ mode: m });
  for (const t of document.querySelectorAll('.tab')) t.setAttribute('aria-selected', String(t.dataset.mode === m));
  $('subtitle').textContent = MODE[m].subtitle;
  $('list').placeholder = MODE[m].placeholder;
  document.querySelector('.loc-wrap').style.display = m === 'grocery' ? '' : 'none';
  renderChips();
  renderSamples();
  if (!keepInput) {
    $('results').replaceChildren();
    store.get('last_' + m).then((o) => ($('list').value = o['last_' + m] ?? ''));
  }
}
for (const t of document.querySelectorAll('.tab')) t.addEventListener('click', () => setMode(t.dataset.mode));

function renderChips() {
  const chips = STORES[mode].map((s) => {
    if (s.id === 'okala' && !status.okalaLoggedIn)
      return el('a', { class: 'chip warn', href: OKALA_LOGIN, target: '_blank', title: 'برای اتصال به اکالا یک‌بار وارد شوید' }, el('span', { class: 'sdot', style: { background: 'var(--amber)' } }), 'اکالا • ورود');
    return el('span', { class: 'chip' }, el('span', { class: 'sdot', style: { background: s.color } }), s.name, svg(CHECK));
  });
  $('chips').replaceChildren(...chips);
}

function renderSamples() {
  const current = $('list').value.trim();
  const pills = MODE[mode].samples.map(([emoji, text]) => {
    const b = el('button', { type: 'button', class: 'sample' + (current === text ? ' on' : '') }, `${emoji} ${text.length > 22 ? text.slice(0, 20) + '…' : text}`);
    b.title = text;
    b.addEventListener('click', () => {
      $('list').value = text;
      renderSamples();
      run();
    });
    return b;
  });
  $('samples').replaceChildren(el('span', { class: 'lbl' }, 'پیشنهاد:'), ...pills);
}
$('clearBtn').addEventListener('click', () => {
  $('list').value = '';
  $('list').focus();
  renderSamples();
});

// ---------- result building blocks ----------
function banner({ headline, sub, savings, footLabel, footValue }) {
  return el(
    'div',
    { class: 'banner' },
    el(
      'div',
      { class: 'banner-top' },
      el('div', { class: 'banner-main' }, el('div', { class: 'spark' }, svg(SPARK)), el('div', {}, el('h3', {}, headline), sub ? el('div', { class: 'sub' }, sub) : null)),
      savings ? el('span', { class: 'save-pill' }, savings) : null,
    ),
    footLabel ? el('div', { class: 'banner-foot' }, el('span', {}, footLabel), el('b', {}, footValue)) : null,
  );
}

function header(title, badge) {
  return el('div', { class: 'r-head' }, el('h2', { title }, title), badge ? el('span', { class: 'badge' }, badge) : null);
}

const TONE_ICON = { flash: '⚡ ', party: '', promo: '', info: '' };
function dealLabel(d) {
  const left = d.endsAt ? remaining(d.endsAt) : null;
  return `${TONE_ICON[d.tone] ?? ''}${d.label}${left ? ` ⏱ ${left}` : ''}`;
}
/** Badges for special offers (شگفت‌انگیز، پارتی، تخفیف…); time-limited ones count down. */
function dealsRow(deals) {
  const live = (deals ?? []).filter((d) => (!d.endsAt || d.endsAt > Date.now()) && !/٪ تخفیف$/.test(d.label));
  if (!live.length) return null;
  return el('div', { class: 'deals' }, live.slice(0, 3).map((d) => el('span', { class: 'deal ' + d.tone, 'data-ends': d.endsAt ?? null, 'data-label': d.label, 'data-tone': d.tone }, dealLabel(d))));
}
function shipLine(delivery) {
  if (!delivery || delivery.fee == null) return null;
  return el('div', { class: 'o-ship' + (delivery.fee === 0 ? ' free' : '') }, delivery.fee === 0 ? '🚚 ارسال رایگان' : `🚚 هزینه‌ی ارسال: ${formatToman(delivery.fee)}`);
}
setInterval(() => {
  for (const n of document.querySelectorAll('.deal[data-ends]')) {
    const d = { endsAt: Number(n.dataset.ends), label: n.dataset.label, tone: n.dataset.tone };
    if (d.endsAt <= Date.now()) n.remove();
    else n.textContent = dealLabel(d);
  }
}, 30000);

/** One store card. o = { store, title, seller, subs[], amount, before, offPct, per, url, win, diffPct, deals[], delivery } */
const ARROW = 'M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25';

/** Open the product in its own shop (background resolves deep links, e.g. Snappfood). */
async function openOffer(o, btn) {
  if (!o.url) return;
  if (!inExtension) return window.open(o.url, '_blank', 'noopener');
  btn?.classList.add('busy');
  try {
    const r = await send({ type: 'openOffer', url: o.url, open: o.open });
    if (!r?.ok) window.open(o.url, '_blank', 'noopener');
  } finally {
    btn?.classList.remove('busy');
  }
}

function offerCard(o) {
  const cta = el('button', { type: 'button', class: 'cta-shop' + (o.win ? ' primary' : '') }, el('span', {}, `مشاهده و خرید در ${o.store.name}`), svg(ARROW));
  const card = el(
    'div',
    { class: 'offer' + (o.win ? ' win' : ''), role: 'link', tabindex: '0', title: `باز کردن در ${o.store.name}` },
    o.win ? el('div', { class: 'trophy' }, '🏆 بهترین قیمت') : null,
    el(
      'div',
      { class: 'o-row' },
      el(
        'div',
        { class: 'o-main' },
        el('div', { class: 'o-store' }, el('span', { class: 'sdot', style: { background: o.store.color } }), o.store.name),
        el('div', { class: 'o-title', title: o.title }, o.title),
        dealsRow(o.deals),
        o.seller ? el('div', { class: 'o-seller' }, '🏪 ', el('span', {}, 'فروشنده: '), el('b', {}, o.seller)) : null,
        ...o.subs.filter(Boolean).map((s) => el('div', { class: 'o-sub' }, s)),
        shipLine(o.delivery),
      ),
      el(
        'div',
        { class: 'o-price' },
        o.before && o.before > o.amount * 1.005 ? el('div', { class: 'was' }, fa(Math.round(o.before))) : null,
        el('div', { class: 'amt' }, fa(Math.round(o.amount)), ' ', el('small', {}, 'تومان')),
        o.per ? el('div', { class: 'per' }, o.per) : null,
        o.offPct >= 1 ? el('span', { class: 'off' }, `${fa(o.offPct)}٪ تخفیف`) : null,
        !o.win && o.diffPct > 0 ? el('span', { class: 'diff' }, `+${fa(o.diffPct)}٪`) : null,
      ),
    ),
    cta,
  );
  card.addEventListener('click', () => openOffer(o, cta));
  card.addEventListener('keydown', (e) => e.key === 'Enter' && openOffer(o, cta));
  return card;
}

function mutedCard(s, r) {
  if (r.code === 'auth') {
    return el(
      'div',
      { class: 'offer muted' },
      el(
        'div',
        { class: 'o-row', style: { alignItems: 'center' } },
        el('div', { class: 'o-main' }, el('div', { class: 'o-store' }, el('span', { class: 'sdot', style: { background: 'var(--amber)' } }), s.name), el('div', { class: 'o-msg' }, 'برای دیدن قیمت، یک‌بار وارد شوید')),
        el('a', { class: 'login-btn', href: OKALA_LOGIN, target: '_blank' }, `ورود به ${s.name}`),
      ),
    );
  }
  const msg = r.status === 'none' ? 'پیدا نشد' : r.message ?? 'خطا در دریافت قیمت';
  return el('div', { class: 'offer muted' }, el('div', { class: 'o-store' }, el('span', { class: 'sdot', style: { background: s.color } }), s.name), el('div', { class: 'o-msg' }, msg));
}

const pct = (a, b) => Math.max(0, Math.round(((a - b) / a) * 100));

// ---------- grocery rendering ----------
function groceryKey(it, r) {
  return it.byUnit && r.best.unitPrice != null ? r.best.unitPrice : r.cost;
}

function groceryCards(it) {
  const stores = STORES.grocery;
  const ok = stores.filter((s) => it.sources[s.id]?.status === 'ok').sort((a, b) => groceryKey(it, it.sources[a.id]) - groceryKey(it, it.sources[b.id]));
  const bad = stores.filter((s) => it.sources[s.id] && it.sources[s.id].status !== 'ok');
  const bestKey = ok.length ? groceryKey(it, it.sources[ok[0].id]) : 0;
  const cards = ok.map((s) => {
    const r = it.sources[s.id];
    const b = r.best;
    const pack = b.size ? `بسته ${formatSize(b.size)}${r.packs > 1 ? ` × ${fa(r.packs)}` : ''} — ${formatToman(b.price)}` : formatToman(b.price);
    const discounted = b.originalPrice > b.price;
    const unit = b.unitPrice != null ? `${unitLabel(b.size.kind)}: ${formatToman(b.unitPrice)}` : null;
    const min = r.minPack?.size && b.size && r.minPack.size.value < b.size.value ? `حداقل خرید: ${formatSize(r.minPack.size)} — ${formatToman(r.minPack.price)}` : b.size ? `حداقل خرید: ${formatSize(b.size)}` : null;
    const key = groceryKey(it, r);
    return offerCard({
      store: s,
      title: b.title,
      seller: b.store,
      subs: [pack, [unit, min].filter(Boolean).join(' • ')],
      amount: key,
      before: discounted ? (key * b.originalPrice) / b.price : null,
      offPct: discounted ? pct(b.originalPrice, b.price) : 0,
      per: it.byUnit && b.unitPrice != null ? unitLabel(b.size.kind) : it.qty ? `برای ${it.qty.kind === 'count' ? fa(it.qty.value) + ' عدد' : formatSize(it.qty)}` : null,
      url: b.url,
      open: b.open,
      win: s.id === ok[0].id,
      diffPct: bestKey ? Math.round(((key - bestKey) / bestKey) * 100) : 0,
      deals: b.deals,
      delivery: b.delivery,
    });
  });
  return [...cards, ...bad.map((s) => mutedCard(s, it.sources[s.id]))];
}

function groceryBanner(it) {
  const ok = STORES.grocery.filter((s) => it.sources[s.id]?.status === 'ok').sort((a, b) => groceryKey(it, it.sources[a.id]) - groceryKey(it, it.sources[b.id]));
  if (!ok.length) return null;
  const best = ok[0];
  const br = it.sources[best.id];
  const bestKey = groceryKey(it, br);
  const unitWord = it.byUnit && br.best.unitPrice != null ? ` (${unitLabel(br.best.size.kind)})` : '';

  if (ref) {
    // Compared with the shop the user is looking at.
    const comparable = ref.unitPrice != null && br.best.unitPrice != null && ref.sizeParsed?.kind === br.best.size?.kind;
    const mine = comparable ? ref.unitPrice : ref.price;
    const theirs = comparable ? br.best.unitPrice : br.best.price;
    const refText = `${ref.size ? ref.size + ' — ' : ''}${formatToman(ref.price)}`;
    if (theirs < mine * 0.98) {
      return banner({
        headline: `${fa(pct(mine, theirs))}٪ ارزون‌تر در ${best.name}`,
        sub: br.best.store || br.best.title,
        savings: comparable ? `${fa(Math.round(mine - theirs))} تومان${unitWord ? ' ' + unitLabel(br.best.size.kind) : ''} کمتر` : null,
        footLabel: `${ref.store || 'همین فروشگاه'}:`,
        footValue: refText,
      });
    }
    return banner({ headline: 'همین‌جا ارزون‌ترینه ✓', sub: ref.store, footLabel: `بهترین جای دیگر (${best.name}):`, footValue: formatToman(theirs) });
  }
  if (ok.length < 2) return banner({ headline: `فقط در ${best.name} پیدا شد`, sub: br.best.store || br.best.title });
  const secondKey = groceryKey(it, it.sources[ok[1].id]);
  return banner({
    headline: `${fa(pct(secondKey, bestKey))}٪ ارزون‌تر در ${best.name}`,
    sub: br.best.store || br.best.title,
    savings: `${fa(Math.round(secondKey - bestKey))} تومان صرفه‌جویی`,
    footLabel: `قیمت بعدی (${ok[1].name})${unitWord}:`,
    footValue: formatToman(secondKey),
  });
}

function renderGrocery({ items, totals, mixed }) {
  const out = [];
  if (items.length === 1) {
    const it = items[0];
    const okCount = Object.values(it.sources).filter((r) => r.status === 'ok').length;
    out.push(groceryBanner(it), header(it.raw, `${fa(okCount)} فروشگاه • ارزان‌ترین`), el('div', { class: 'cards' }, groceryCards(it)));
  } else {
    for (const it of items) {
      const okCount = Object.values(it.sources).filter((r) => r.status === 'ok').length;
      out.push(header(it.raw, `${fa(okCount)} فروشگاه`), el('div', { class: 'cards' }, groceryCards(it)));
    }
    const complete = STORES.grocery.filter((s) => totals[s.id] && totals[s.id].missing === 0).sort((a, b) => totals[a.id].sum - totals[b.id].sum);
    const t = el('div', { class: 'card totals' }, el('h3', {}, 'جمع سبد (بدون هزینه‌ی ارسال)'));
    for (const s of STORES.grocery) {
      const x = totals[s.id];
      if (!x) continue;
      t.append(
        el(
          'div',
          { class: 't-row' + (s.id === complete[0]?.id ? ' best' : '') },
          el('span', {}, el('span', { class: 'sdot', style: { background: s.color } }), s.name, x.missing ? el('span', { class: 'note' }, ` (${fa(x.missing)} قلم ناموجود)`) : null),
          el('span', {}, x.sum ? formatToman(x.sum) : '—'),
        ),
      );
    }
    t.append(el('div', { class: 't-row' }, el('span', {}, 'ترکیبی (هر قلم از ارزان‌ترین)'), el('span', {}, formatToman(mixed))));
    out.unshift(complete.length ? banner({ headline: `کل سبد: ارزان‌ترین ${complete[0].name}`, sub: `${fa(items.length)} قلم`, savings: formatToman(totals[complete[0].id].sum) }) : null);
    out.push(t);
  }
  $('results').replaceChildren(...out.filter(Boolean));
}

// ---------- products rendering ----------
function renderProduct(res) {
  const stores = STORES.products;
  const ok = stores.filter((s) => res.sources[s.id]?.status === 'ok').sort((a, b) => res.sources[a.id].offers[0].price - res.sources[b.id].offers[0].price);
  const bad = stores.filter((s) => res.sources[s.id] && res.sources[s.id].status !== 'ok');
  const out = [];
  if (ok.length) {
    const best = ok[0];
    const bp = res.sources[best.id].offers[0];
    const here = ref?.source && res.sources[ref.source]?.status === 'ok' ? res.sources[ref.source].offers[0] : null;
    if (here && ref.source !== best.id && bp.price < here.price) {
      out.push(banner({ headline: `${fa(pct(here.price, bp.price))}٪ ارزون‌تر در ${best.name}`, sub: bp.seller, savings: `${fa(Math.round(here.price - bp.price))} تومان صرفه‌جویی`, footLabel: 'قیمت همین سایت:', footValue: formatToman(here.price) }));
    } else if (here && ref.source === best.id) {
      out.push(banner({ headline: 'همین‌جا ارزون‌ترینه ✓', sub: bp.seller, footLabel: ok[1] ? `بعدی (${ok[1].name}):` : null, footValue: ok[1] ? formatToman(res.sources[ok[1].id].offers[0].price) : null }));
    } else if (ok.length > 1) {
      const second = res.sources[ok[1].id].offers[0];
      out.push(banner({ headline: `${fa(pct(second.price, bp.price))}٪ ارزون‌تر در ${best.name}`, sub: bp.seller, savings: `${fa(Math.round(second.price - bp.price))} تومان صرفه‌جویی`, footLabel: `قیمت بعدی (${ok[1].name}):`, footValue: formatToman(second.price) }));
    } else {
      out.push(banner({ headline: `فقط در ${best.name} پیدا شد`, sub: bp.seller }));
    }
  }
  out.push(header(res.title, `${fa(ok.length)} فروشگاه • همین مدل`));
  const bestPrice = ok.length ? res.sources[ok[0].id].offers[0].price : 0;
  const cards = ok.map((s) => {
    const offers = res.sources[s.id].offers;
    const o = offers[0];
    const more = offers.length > 1 ? `${fa(offers.length - 1)} پیشنهاد دیگر از ${formatToman(offers[1].price)}` : null;
    return offerCard({
      store: s,
      title: o.title,
      seller: o.seller,
      subs: [more, ref?.source === s.id ? '📍 همین سایت' : null],
      before: o.originalPrice > o.price ? o.originalPrice : null,
      offPct: o.originalPrice > o.price ? pct(o.originalPrice, o.price) : 0,
      deals: o.deals,
      delivery: o.delivery,
      amount: o.price,
      url: o.url,
      win: s.id === ok[0].id,
      diffPct: bestPrice ? Math.round(((o.price - bestPrice) / bestPrice) * 100) : 0,
    });
  });
  out.push(el('div', { class: 'cards' }, cards, bad.map((s) => mutedCard(s, res.sources[s.id]))));
  $('results').replaceChildren(...out.filter(Boolean));
}

// ---------- run ----------
async function run() {
  const text = $('list').value.trim();
  if (!text) return toast('اول نام کالا را بنویسید');
  store.set({ ['last_' + mode]: text });
  renderSamples();
  $('go').disabled = true;
  $('status').textContent = '';
  $('results').replaceChildren();
  $('skeleton').hidden = false;
  try {
    const res =
      mode === 'grocery'
        ? await send({ type: 'compare', lines: text.split('\n') })
        : await send({ type: 'compareProduct', title: text.split('\n')[0] });
    if (!res?.ok) throw new Error(res?.error ?? 'خطا');
    if (mode === 'grocery') renderGrocery(res.result);
    else renderProduct(res.result);
  } catch (e) {
    $('status').textContent = 'خطا: ' + e.message;
  } finally {
    $('skeleton').hidden = true;
    $('go').disabled = false;
    refreshStatus();
  }
}
$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  run();
});
$('list').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) run();
});

// ---------- init ----------
(async () => {
  await initTheme();
  if (!params.has('mode')) mode = (await store.get('mode')).mode ?? mode;
  setMode(mode, { keepInput: params.has('q') });
  if (!embedded) $('closeBtn').title = 'بستن پنجره';
  await refreshStatus();
  if (params.has('q')) {
    $('list').value = params.get('q');
    renderSamples();
    run();
  } else if (!inExtension) {
    $('list').value = MODE[mode].samples[0][1];
    run();
  }
})();
