import { formatSize, unitLabel, parseSize, unitPrice, normalizeText } from '../core/normalize.js';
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
    { id: 'snappshop', name: 'اسنپ‌شاپ', color: '#059669' },
  ],
};
const MODE = {
  grocery: {
    subtitle: 'سوپرمارکت‌های آنلاین',
    placeholder: 'نام کالاها را بنویسید (هر خط یک کالا)…\nمثلاً: 2 کیلو گوجه فرنگی',
    samples: [['🍊', 'نارنگی'], ['🥛', 'شیر کم‌چرب 1 لیتر'], ['🥚', 'تخم مرغ'], ['🍅', '2 کیلو گوجه فرنگی']],
  },
  products: {
    subtitle: 'دیجی‌کالا، تکنولایف و اسنپ‌شاپ',
    placeholder: 'نام کامل کالا، مثلاً:\nگوشی سامسونگ Galaxy A55 ظرفیت 256 گیگابایت رم 8',
    samples: [['📱', 'گوشی سامسونگ Galaxy A55 ظرفیت 256 گیگابایت رم 8 گیگابایت'], ['📱', 'گوشی شیائومی Redmi Note 14 Pro ظرفیت 256 گیگابایت رم 8 گیگابایت'], ['🎧', 'هدفون بی سیم اپل AirPods Pro 2']],
  },
};
const LOC_SOURCE = { snapp: 'اسنپ‌مارکت', manual: 'دستی', geo: 'موقعیت من', default: 'تهران' };
const OKALA_LOGIN = 'https://www.okala.com/';
/** Human reason why Okala isn't usable (from background okalaDiag). */
function okalaReason(d) {
  switch (d?.reason) {
    case 'never-seen':
      return 'یک‌بار okala.com را (در همین کروم) باز کنید';
    case 'no-token-on-site':
      return 'در okala.com وارد نشده‌اید';
    case 'expired':
      return 'ورود اکالا منقضی شده؛ okala.com را باز کنید تا تازه شود';
    case 'rejected':
      return `اکالا ورود را رد کرد${d.httpStatus ? ` (HTTP ${d.httpStatus})` : ''}؛ یک‌بار خارج و دوباره وارد شوید`;
    default:
      return 'برای دیدن قیمت، یک‌بار وارد شوید';
  }
}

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
      return el('a', { class: 'chip warn', href: OKALA_LOGIN, target: '_blank', title: okalaReason(status.okala) }, el('span', { class: 'sdot', style: { background: 'var(--amber)' } }), 'اکالا • ورود');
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
// Line icons (stroke 2) instead of emoji.
const ICON = {
  trophy: 'M16.5 18.75h-9m9 0a3 3 0 013 3h-15a3 3 0 013-3m9 0v-3.375c0-.621-.503-1.125-1.125-1.125h-.871M7.5 18.75v-3.375c0-.621.504-1.125 1.125-1.125h.872m5.007 0H9.497m5.007 0a7.454 7.454 0 01-.982-3.172M9.497 14.25a7.454 7.454 0 00.981-3.172M5.25 4.236c-.982.143-1.954.317-2.916.52A6.003 6.003 0 007.73 9.728M5.25 4.236V4.5c0 2.108.966 3.99 2.48 5.228M5.25 4.236V2.721C7.456 2.41 9.71 2.25 12 2.25c2.291 0 4.545.16 6.75.47v1.516M7.73 9.728a6.726 6.726 0 002.748 1.35m8.272-6.842V4.5c0 2.108-.966 3.99-2.48 5.228m2.48-5.492a46.32 46.32 0 012.916.52 6.003 6.003 0 01-5.395 4.972m0 0a6.726 6.726 0 01-2.749 1.35m0 0a6.772 6.772 0 01-3.044 0',
  store: 'M13.5 21v-7.5a.75.75 0 01.75-.75h3a.75.75 0 01.75.75V21m-4.5 0H2.36m11.14 0H18m0 0h3.64m-1.39 0V9.349m-16.5 11.65V9.35m0 0a3.001 3.001 0 003.75-.615A2.993 2.993 0 009.75 9.75c.896 0 1.7-.393 2.25-1.016a2.993 2.993 0 002.25 1.016c.896 0 1.7-.393 2.25-1.016a3.001 3.001 0 003.75.614m-16.5 0a3.004 3.004 0 01-.621-4.72L4.318 3.44A1.5 1.5 0 015.378 3h13.243a1.5 1.5 0 011.06.44l1.19 1.189a3 3 0 01-.621 4.72m-13.5 8.65h3.75a.75.75 0 00.75-.75V13.5a.75.75 0 00-.75-.75H6.75a.75.75 0 00-.75.75v3.75c0 .415.336.75.75.75z',
  truck: 'M8.25 18.75a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m3 0h6m-9 0H3.375a1.125 1.125 0 01-1.125-1.125V14.25m17.25 4.5a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m3 0h1.125c.621 0 1.129-.504 1.09-1.124a17.902 17.902 0 00-3.213-9.193 2.056 2.056 0 00-1.58-.86H14.25M16.5 18.75h-2.25m0-11.177v-.958c0-.568-.422-1.048-.987-1.106a48.554 48.554 0 00-10.026 0 1.106 1.106 0 00-.987 1.106v7.635m12-6.677v6.677m0 4.5v-4.5m0 0h-12',
  external: 'M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25',
  bolt: 'M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z',
  party: SPARK,
  clock: 'M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z',
  pin: 'M15 10.5a3 3 0 11-6 0 3 3 0 016 0z M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z',
};
const icon = (name, cls = 'ic') => {
  const n = svg(ICON[name], cls);
  n.setAttribute('stroke-width', '2');
  return n;
};
const toman = (n) => el('span', { class: 'money' }, el('b', {}, fa(Math.round(n))), ' ', el('small', {}, 'تومان'));
const stripEmoji = (t) => String(t).replace(/[\u{1F300}-\u{1FAFF}☀-➿]️?\s*/gu, '').trim();

/** Token similarity (Dice) between two titles, sizes and filler ignored → "۷۵٪ تطابق". */
function matchPct(a, b) {
  const toks = (t) => new Set(normalizeText(parseSize(t).rest).split(' ').filter((w) => w.length > 1 && !/^\d+$/.test(w) && !['و', 'با', 'وزن', 'مقدار', 'حجم', 'مدل'].includes(w)));
  const A = toks(a);
  const B = toks(b);
  if (!A.size || !B.size) return null;
  let common = 0;
  for (const w of A) if (B.has(w)) common++;
  return Math.round((200 * common) / (A.size + B.size));
}

function banner({ headline, sub, savings, footLabel, footValue, match }) {
  return el(
    'section',
    { class: 'banner' },
    el(
      'div',
      { class: 'banner-top' },
      el('div', { class: 'spark' }, icon('party')),
      el('div', { class: 'banner-text' }, el('h3', {}, headline), sub ? el('span', { class: 'banner-sub' }, sub) : null),
      savings ? el('span', { class: 'save-pill' }, savings) : null,
    ),
    footLabel
      ? el(
          'div',
          { class: 'banner-foot' },
          el('span', { class: 'bf-label' }, footLabel),
          el('span', { class: 'bf-right' }, match != null ? el('span', { class: 'match' }, `${fa(match)}٪ تطابق`) : null, footValue),
        )
      : null,
  );
}

// Sort switch: «ارزان‌ترین کالا» (item price) ↔ «با هزینه ارسال» (price + shipping).
let sortMode = 'item';
let lastRender = null;
store.get('sortMode').then((o) => (sortMode = o.sortMode === 'total' ? 'total' : 'item'));
function sortSwitch() {
  const b = (m, label) => {
    const btn = el('button', { type: 'button', role: 'tab', class: 'sw-btn', 'aria-selected': String(sortMode === m) }, label);
    btn.addEventListener('click', () => {
      if (sortMode === m) return;
      sortMode = m;
      store.set({ sortMode: m });
      lastRender?.();
    });
    return btn;
  };
  return el('div', { class: 'switch', role: 'tablist', 'aria-label': 'مرتب‌سازی' }, b('item', 'ارزان‌ترین کالا'), b('total', 'با هزینه ارسال'));
}
function header(title, count, withSwitch = true) {
  return el(
    'section',
    { class: 'r-head' },
    el('div', { class: 'r-title' }, el('h2', { title }, title), el('span', { class: 'r-count' }, `${fa(count)} فروشگاه`)),
    withSwitch ? sortSwitch() : null,
  );
}

function dealLabel(d) {
  const left = d.endsAt ? remaining(d.endsAt) : null;
  return `${stripEmoji(d.label)}${left ? ` · ${left}` : ''}`;
}
/** Special-offer badges for the card header (plain «٪ تخفیف» lives next to the price instead). */
function dealBadges(deals) {
  return (deals ?? [])
    .filter((d) => (!d.endsAt || d.endsAt > Date.now()) && !/٪ تخفیف$/.test(d.label))
    .slice(0, 2)
    .map((d) =>
      el(
        'span',
        { class: 'deal ' + d.tone, 'data-ends': d.endsAt ?? null, 'data-label': d.label },
        d.tone === 'flash' ? icon('bolt', 'ic xs') : d.tone === 'party' ? icon('party', 'ic xs') : null,
        el('span', { class: 'deal-t' }, dealLabel(d)),
      ),
    );
}
setInterval(() => {
  for (const n of document.querySelectorAll('.deal[data-ends]')) {
    const ends = Number(n.dataset.ends);
    if (ends <= Date.now()) n.remove();
    else n.querySelector('.deal-t').textContent = dealLabel({ endsAt: ends, label: n.dataset.label });
  }
}, 30000);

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

const pct = (a, b) => Math.max(0, Math.round(((a - b) / a) * 100));
const shownAmount = (row) => (sortMode === 'total' && row.total != null ? row.total : row.item);
/** Sort rows for the current mode; rows without a known shipping fee go last in «با هزینه ارسال». */
function sortRows(rows) {
  return [...rows].sort((a, b) => {
    if (sortMode === 'total' && (a.total == null) !== (b.total == null)) return a.total == null ? 1 : -1;
    return shownAmount(a) - shownAmount(b);
  });
}

/**
 * One store card in 4 compact layers: header (store, badges, diff) · body (title + seller | price)
 * · chips (pack / min purchase) · footer (shipping | «مشاهده و خرید»).
 * row = { store, title, seller, item, total, perItem, before, offPct, chips[], deals[], delivery, url, open, here }
 */
function offerCard(row, { win, diffPct, savings }) {
  const totalMode = sortMode === 'total' && row.total != null;
  const amount = shownAmount(row);
  const before = !totalMode && row.before && row.before > amount * 1.005 ? row.before : null;

  const head = el(
    'div',
    { class: 'c-head' },
    el(
      'div',
      { class: 'c-store' },
      el('span', { class: 'sdot', style: { background: row.store.color } }),
      el('span', { class: 'c-store-name' }, row.store.name),
      win ? el('span', { class: 'best-badge' }, icon('trophy', 'ic xs'), 'بهترین قیمت') : null,
      ...dealBadges(row.deals),
      row.here ? el('span', { class: 'here-badge' }, icon('pin', 'ic xs'), 'همین‌جا') : null,
    ),
    win
      ? savings > 0
        ? el('span', { class: 'diff good' }, `${fa(Math.round(savings))} ت ارزون‌تر`)
        : null
      : diffPct > 0
        ? el('span', { class: 'diff' }, `+${fa(diffPct)}٪`)
        : null,
  );

  const body = el(
    'div',
    { class: 'c-body' },
    el(
      'div',
      { class: 'c-main' },
      el('h3', { class: 'c-title', title: row.title }, row.title),
      row.seller ? el('div', { class: 'c-seller' }, icon('store', 'ic sm'), el('span', {}, row.seller)) : null,
    ),
    el(
      'div',
      { class: 'c-price' },
      before ? el('span', { class: 'was' }, fa(Math.round(before))) : null,
      toman(amount),
      el('span', { class: 'per' }, totalMode ? 'مجموع با ارسال' : sortMode === 'total' ? 'ارسال نامشخص' : row.perItem ?? ''),
      !totalMode && row.offPct >= 1 ? el('span', { class: 'off' }, `${fa(row.offPct)}٪ تخفیف`) : null,
    ),
  );

  const chips = row.chips.filter(Boolean);
  const chipRow = chips.length ? el('div', { class: 'c-chips' }, chips.map((c) => el('span', { class: 'chip-s' }, c))) : null;

  const fee = row.delivery?.fee;
  const cta = el('button', { type: 'button', class: 'buy' + (win ? ' primary' : '') }, el('span', {}, 'مشاهده و خرید'), icon('external', 'ic sm'));
  const foot = el(
    'div',
    { class: 'c-foot' },
    el(
      'span',
      { class: 'ship' + (fee === 0 ? ' free' : '') },
      icon('truck', 'ic sm'),
      fee == null ? el('span', { class: 'muted' }, 'ارسال: نامشخص') : fee === 0 ? el('span', {}, 'ارسال رایگان') : el('span', {}, 'ارسال: ', toman(fee)),
    ),
    cta,
  );

  const card = el('article', { class: 'offer' + (win ? ' win' : ''), role: 'link', tabindex: '0', title: `باز کردن در ${row.store.name}` }, el('div', { class: 'c-top' }, head, body, chipRow), foot);
  card.addEventListener('click', () => openOffer(row, cta));
  card.addEventListener('keydown', (e) => e.key === 'Enter' && openOffer(row, cta));
  return card;
}

function cardsFor(rows) {
  const sorted = sortRows(rows);
  const best = sorted[0] ? shownAmount(sorted[0]) : 0;
  const next = sorted[1] ? shownAmount(sorted[1]) : 0;
  return sorted.map((row, i) =>
    offerCard(row, {
      win: i === 0,
      diffPct: best ? Math.round(((shownAmount(row) - best) / best) * 100) : 0,
      savings: i === 0 && sorted[1] && (sortMode !== 'total' || sorted[1].total != null) ? next - best : 0,
    }),
  );
}

function mutedCard(s, r) {
  if (r.code === 'auth') {
    return el(
      'div',
      { class: 'offer muted' },
      el(
        'div',
        { class: 'm-row' },
        el('div', {}, el('div', { class: 'c-store' }, el('span', { class: 'sdot', style: { background: 'var(--amber)' } }), el('span', { class: 'c-store-name' }, s.name)), el('div', { class: 'o-msg' }, okalaReason(r.httpStatus ? { reason: 'rejected', httpStatus: r.httpStatus } : status.okala))),
        el('a', { class: 'login-btn', href: OKALA_LOGIN, target: '_blank' }, `ورود به ${s.name}`),
      ),
    );
  }
  const msg = r.status === 'none' ? 'پیدا نشد' : `${r.message ?? 'خطا در دریافت قیمت'}${r.httpStatus ? ` (HTTP ${r.httpStatus})` : ''}`;
  return el('div', { class: 'offer muted' }, el('div', { class: 'm-row' }, el('div', { class: 'c-store' }, el('span', { class: 'sdot', style: { background: s.color } }), el('span', { class: 'c-store-name' }, s.name)), el('span', { class: 'o-msg' }, msg)));
}

// ---------- grocery rendering ----------
function groceryKey(it, r) {
  return it.byUnit && r.best.unitPrice != null ? r.best.unitPrice : r.cost;
}

function groceryRows(it) {
  return STORES.grocery
    .filter((s) => it.sources[s.id]?.status === 'ok')
    .map((s) => {
      const r = it.sources[s.id];
      const b = r.best;
      const item = groceryKey(it, r);
      const fee = b.delivery?.fee;
      const discounted = b.originalPrice > b.price;
      const packChip = b.size ? `بسته ${formatSize(b.size)}${r.packs > 1 ? ` × ${fa(r.packs)}` : ''}: ${fa(Math.round(b.price * r.packs))} ت` : null;
      const minChip =
        r.minPack?.size && b.size && r.minPack.size.value < b.size.value
          ? `حداقل خرید: ${formatSize(r.minPack.size)} (${fa(Math.round(r.minPack.price))} ت)`
          : b.size
            ? `حداقل خرید: ${formatSize(b.size)}`
            : null;
      return {
        store: s,
        title: b.title,
        seller: b.store,
        item,
        total: fee == null ? null : r.cost + fee,
        perItem: it.byUnit && b.unitPrice != null ? unitLabel(b.size.kind) : it.qty ? `برای ${it.qty.kind === 'count' ? fa(it.qty.value) + ' عدد' : formatSize(it.qty)}` : '',
        before: discounted ? (item * b.originalPrice) / b.price : null,
        offPct: discounted ? pct(b.originalPrice, b.price) : 0,
        chips: [packChip, minChip],
        deals: b.deals,
        delivery: b.delivery,
        url: b.url,
        open: b.open,
      };
    });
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
    const footValue = toman(comparable ? ref.unitPrice : ref.price);
    const match = matchPct(ref.title || it.raw, br.best.title);
    if (theirs < mine * 0.98) {
      return banner({
        headline: `${fa(pct(mine, theirs))}٪ ارزون‌تر در ${best.name}`,
        sub: br.best.store || br.best.title,
        savings: comparable ? `${fa(Math.round(mine - theirs))} ت${unitWord ? ' ' + unitLabel(br.best.size.kind) : ''} کمتر` : null,
        footLabel: ref.store || 'همین فروشگاه',
        footValue,
        match,
      });
    }
    return banner({ headline: 'همین‌جا ارزون‌ترینه', sub: ref.store, footLabel: `بهترین جای دیگر: ${best.name}`, footValue: toman(theirs), match });
  }
  if (ok.length < 2) return banner({ headline: `فقط در ${best.name} پیدا شد`, sub: br.best.store || br.best.title });
  const second = it.sources[ok[1].id];
  const secondKey = groceryKey(it, second);
  return banner({
    headline: `${fa(pct(secondKey, bestKey))}٪ ارزون‌تر در ${best.name}`,
    sub: br.best.store || br.best.title,
    savings: `${fa(Math.round(secondKey - bestKey))} ت صرفه‌جویی`,
    footLabel: `${ok[1].name}${second.best.store ? ' · ' + second.best.store : ''}${unitWord}`,
    footValue: toman(secondKey),
    match: matchPct(br.best.title, second.best.title),
  });
}

function renderGrocery(result) {
  const { items, totals, mixed } = result;
  lastRender = () => renderGrocery(result);
  const out = [];
  if (items.length === 1) {
    const it = items[0];
    const rows = groceryRows(it);
    const bad = STORES.grocery.filter((s) => it.sources[s.id] && it.sources[s.id].status !== 'ok');
    out.push(groceryBanner(it), header(it.raw, rows.length), el('div', { class: 'cards' }, cardsFor(rows), bad.map((s) => mutedCard(s, it.sources[s.id]))));
  } else {
    items.forEach((it, i) => {
      const rows = groceryRows(it);
      out.push(header(it.raw, rows.length, i === 0), el('div', { class: 'cards' }, cardsFor(rows)));
    });
    const complete = STORES.grocery.filter((s) => totals[s.id] && totals[s.id].missing === 0).sort((a, b) => totals[a.id].sum - totals[b.id].sum);
    const t = el('section', { class: 'card totals' }, el('h3', {}, 'جمع سبد (بدون هزینه‌ی ارسال)'));
    for (const s of STORES.grocery) {
      const x = totals[s.id];
      if (!x) continue;
      t.append(
        el(
          'div',
          { class: 't-row' + (s.id === complete[0]?.id ? ' best' : '') },
          el('span', {}, el('span', { class: 'sdot', style: { background: s.color } }), s.name, x.missing ? el('span', { class: 'note' }, ` (${fa(x.missing)} قلم ناموجود)`) : null),
          x.sum ? toman(x.sum) : el('span', {}, '—'),
        ),
      );
    }
    t.append(el('div', { class: 't-row' }, el('span', {}, 'ترکیبی (هر قلم از ارزان‌ترین)'), toman(mixed)));
    out.unshift(complete.length ? banner({ headline: `کل سبد: ارزان‌ترین ${complete[0].name}`, sub: `${fa(items.length)} قلم`, savings: `${fa(Math.round(totals[complete[0].id].sum))} ت` }) : null);
    out.push(t);
  }
  $('results').replaceChildren(...out.filter(Boolean));
}

// ---------- products rendering ----------
function renderProduct(res) {
  lastRender = () => renderProduct(res);
  const stores = STORES.products;
  const ok = stores.filter((s) => res.sources[s.id]?.status === 'ok').sort((a, b) => res.sources[a.id].offers[0].price - res.sources[b.id].offers[0].price);
  const bad = stores.filter((s) => res.sources[s.id] && res.sources[s.id].status !== 'ok');
  const out = [];
  if (ok.length) {
    const best = ok[0];
    const bp = res.sources[best.id].offers[0];
    const here = ref?.source && res.sources[ref.source]?.status === 'ok' ? res.sources[ref.source].offers[0] : null;
    if (here && ref.source !== best.id && bp.price < here.price) {
      out.push(banner({ headline: `${fa(pct(here.price, bp.price))}٪ ارزون‌تر در ${best.name}`, sub: bp.seller, savings: `${fa(Math.round(here.price - bp.price))} ت صرفه‌جویی`, footLabel: 'همین سایت', footValue: toman(here.price), match: matchPct(here.title, bp.title) }));
    } else if (here && ref.source === best.id) {
      const nx = ok[1] && res.sources[ok[1].id].offers[0];
      out.push(banner({ headline: 'همین‌جا ارزون‌ترینه', sub: bp.seller, footLabel: ok[1] ? `بعدی: ${ok[1].name}` : null, footValue: nx ? toman(nx.price) : null, match: nx ? matchPct(bp.title, nx.title) : null }));
    } else if (ok.length > 1) {
      const second = res.sources[ok[1].id].offers[0];
      out.push(banner({ headline: `${fa(pct(second.price, bp.price))}٪ ارزون‌تر در ${best.name}`, sub: bp.seller, savings: `${fa(Math.round(second.price - bp.price))} ت صرفه‌جویی`, footLabel: ok[1].name, footValue: toman(second.price), match: matchPct(bp.title, second.title) }));
    } else {
      out.push(banner({ headline: `فقط در ${best.name} پیدا شد`, sub: bp.seller }));
    }
  }
  out.push(header(res.title, ok.length));
  const rows = ok.map((s) => {
    const offers = res.sources[s.id].offers;
    const o = offers[0];
    const fee = o.delivery?.fee;
    return {
      store: s,
      title: o.title,
      seller: o.seller,
      item: o.price,
      total: fee == null ? null : o.price + fee,
      perItem: '',
      before: o.originalPrice > o.price ? o.originalPrice : null,
      offPct: o.originalPrice > o.price ? pct(o.originalPrice, o.price) : 0,
      chips: [offers.length > 1 ? `${fa(offers.length - 1)} پیشنهاد دیگر از ${fa(Math.round(offers[1].price))} ت` : null],
      deals: o.deals,
      delivery: o.delivery,
      url: o.url,
      here: ref?.source === s.id,
    };
  });
  out.push(el('div', { class: 'cards' }, cardsFor(rows), bad.map((s) => mutedCard(s, res.sources[s.id]))));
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
  } else if (!inExtension && !params.has('blank')) {
    $('list').value = MODE[mode].samples[0][1];
    run();
  }
})();
