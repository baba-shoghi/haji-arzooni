import { formatToman, formatSize, unitLabel, parseSize, unitPrice } from '../core/normalize.js';

const STORES = [
  { id: 'snapp', name: 'اسنپ‌مارکت', home: 'https://snapp.market/' },
  { id: 'snappfood', name: 'اسنپ‌فود', home: 'https://snappfood.ir/' },
  { id: 'okala', name: 'اکالا', home: 'https://www.okala.com/' },
  { id: 'digikala', name: 'دیجی‌کالا', home: 'https://www.digikala.com/supermarket/' },
];
const nameOf = Object.fromEntries(STORES.map((s) => [s.id, s.name]));

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
if (params.has('embedded')) document.body.classList.add('embedded');
else if (params.has('q')) document.body.classList.add('tab');

// The offer of the shop the user is looking at (from the Snappfood card / product page).
let ref = null;
try {
  ref = params.has('ref') ? JSON.parse(params.get('ref')) : null;
  if (ref) {
    const size = parseSize(ref.size || ref.title);
    ref.sizeParsed = size.kind ? size : null;
    ref.unitPrice = unitPrice(ref.price, size);
  }
} catch {
  ref = null;
}

const send = (msg) => chrome.runtime.sendMessage(msg);

function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v;
    else n.setAttribute(k, v);
  }
  for (const c of children) if (c != null) n.append(c);
  return n;
}

// ---- location ----
const LOC_SOURCE = { snapp: 'از اسنپ‌مارکت', manual: 'دستی', geo: 'موقعیت فعلی', default: 'تهران (پیش‌فرض)' };

async function refreshStatus() {
  const st = await send({ type: 'getStatus' });
  if (!st?.ok) return;
  $('locText').textContent = LOC_SOURCE[st.loc.source] ?? 'تنظیم‌شده';
  $('lat').value = st.loc.lat;
  $('lng').value = st.loc.lng;

  const stores = $('stores');
  stores.replaceChildren(
    el('span', { class: 'store' }, 'اسنپ‌مارکت ✓'),
    el('span', { class: 'store' }, 'اسنپ‌فود ✓'),
    st.okalaLoggedIn
      ? el('span', { class: 'store' }, 'اکالا ✓')
      : el('span', { class: 'store bad' }, el('a', { href: 'https://www.okala.com/', target: '_blank' }, 'اکالا: وارد شوید')),
    el('span', { class: 'store' }, 'دیجی‌کالا ✓'),
  );
}

$('locBtn').addEventListener('click', () => ($('locEditor').hidden = !$('locEditor').hidden));
$('saveLoc').addEventListener('click', async () => {
  await send({ type: 'setLocation', lat: parseFloat($('lat').value), lng: parseFloat($('lng').value), source: 'manual' });
  $('locEditor').hidden = true;
  refreshStatus();
});
$('geoBtn').addEventListener('click', () => {
  $('geoBtn').disabled = true;
  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      await send({ type: 'setLocation', lat: pos.coords.latitude, lng: pos.coords.longitude, source: 'geo' });
      $('geoBtn').disabled = false;
      $('locEditor').hidden = true;
      refreshStatus();
    },
    (err) => {
      $('geoBtn').disabled = false;
      $('status').textContent = 'دسترسی به موقعیت ممکن نشد: ' + err.message;
    },
    { timeout: 10000 },
  );
});

// ---- compare ----
function offerRow(sid, r, isWin, byUnit) {
  const row = el('div', { class: 'offer' + (isWin ? ' win' : '') }, el('span', { class: 'src' }, nameOf[sid]));
  if (r.status !== 'ok') {
    row.append(el('span', { class: 'na' }, r.status === 'none' ? 'پیدا نشد' : r.message));
    return row;
  }
  const b = r.best;
  const pack = b.size ? `بسته ${formatSize(b.size)}` : 'اندازه نامشخص';
  const packs = r.packs > 1 ? ` × ${r.packs.toLocaleString('fa-IR')}` : '';
  const unit = b.unitPrice != null ? ` · ${unitLabel(b.size.kind)}: ${formatToman(b.unitPrice)}` : '';
  const store = b.store ? ` · ${b.store}` : '';
  const details = [el('span', { class: 'unit' }, `${pack}${packs} — ${formatToman(b.price)}${unit}${store}`)];

  // Smallest pack this store sells, when it differs from the one picked above.
  const m = r.minPack;
  if (m && m.size && b.size && m.size.value < b.size.value) {
    details.push(el('span', { class: 'unit min' }, `حداقل خرید: ${formatSize(m.size)} — ${formatToman(m.price)}`));
  } else if (b.size) {
    details.push(el('span', { class: 'unit min' }, `حداقل خرید: ${formatSize(b.size)}`));
  }

  // Main figure: total for the requested quantity, or the per-kg/liter price when none was given.
  const main =
    byUnit && b.unitPrice != null
      ? el('span', { class: 'cost' }, formatToman(b.unitPrice), el('small', {}, unitLabel(b.size.kind)))
      : el('span', { class: 'cost' }, formatToman(r.cost));
  row.append(el('span', { class: 'title', title: b.title }, el('a', { href: b.url, target: '_blank', rel: 'noreferrer' }, b.title), ...details), main);
  return row;
}

/** "This shop" vs the best offer found elsewhere, compared per kg/liter when possible. */
function refCard(item) {
  const card = el('section', { class: 'ref' });
  const unit = ref.unitPrice != null ? ` (${unitLabel(ref.sizeParsed.kind)}: ${formatToman(ref.unitPrice)})` : '';
  card.append(el('div', {}, `${ref.store || 'همین فروشگاه'}: ${ref.size ? ref.size + ' — ' : ''}${formatToman(ref.price)}${unit}`));

  const best = item.winner && item.sources[item.winner].best;
  let verdict = 'چیزی برای مقایسه پیدا نشد';
  let cls = '';
  if (best) {
    const comparable = ref.unitPrice != null && best.unitPrice != null && ref.sizeParsed.kind === best.size?.kind;
    const mine = comparable ? ref.unitPrice : ref.price;
    const theirs = comparable ? best.unitPrice : best.price;
    const where = `${nameOf[item.winner]}${best.store ? ' · ' + best.store : ''}`;
    if (theirs < mine * 0.98) {
      const pct = Math.round((1 - theirs / mine) * 100);
      verdict = `${pct.toLocaleString('fa-IR')}٪ ارزون‌تر در ${where}${comparable ? ` (${unitLabel(best.size.kind)}: ${formatToman(theirs)})` : ''}`;
      cls = 'cheaper';
    } else {
      verdict = 'همین‌جا ارزون‌ترینه ✓';
      cls = 'best';
    }
  }
  card.append(el('div', { class: 'verdict ' + cls }, verdict));
  return card;
}

function render({ items, totals, mixed }) {
  const out = $('results');
  out.replaceChildren();
  if (ref && items.length === 1) out.append(refCard(items[0]));
  for (const it of items) {
    const card = el('section', { class: 'item' }, el('h2', {}, it.raw));
    for (const s of STORES) card.append(offerRow(s.id, it.sources[s.id], it.winner === s.id, it.byUnit));
    out.append(card);
  }
  if (items.length > 1) {
    const t = el('section', { class: 'totals' }, el('h2', {}, 'جمع سبد (بدون هزینه ارسال)'));
    const complete = STORES.filter((s) => totals[s.id].missing === 0);
    const cheapestFull = complete.sort((a, b) => totals[a.id].sum - totals[b.id].sum)[0]?.id;
    for (const s of STORES) {
      const x = totals[s.id];
      const note = x.missing ? ` (${x.missing.toLocaleString('fa-IR')} قلم ناموجود)` : '';
      t.append(el('div', { class: s.id === cheapestFull ? 'best' : '' }, el('span', {}, s.name + note), el('span', {}, x.sum ? formatToman(x.sum) : '—')));
    }
    t.append(el('div', {}, el('span', {}, 'ترکیبی (هر قلم از ارزان‌ترین)'), el('span', {}, formatToman(mixed))));
    out.append(t);
  }
}

async function compare(lines) {
  const go = $('go');
  go.disabled = true;
  $('status').textContent = 'در حال گرفتن قیمت‌ها…';
  try {
    const res = await send({ type: 'compare', lines });
    if (!res?.ok) throw new Error(res?.error ?? 'خطا');
    render(res.result);
    $('status').textContent = '';
  } catch (e) {
    $('status').textContent = 'خطا: ' + e.message;
  } finally {
    go.disabled = false;
    refreshStatus();
  }
}

$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('list').value;
  chrome.storage.local.set({ lastList: text });
  compare(text.split('\n'));
});

// ---- init ----
refreshStatus();
if (params.has('q')) {
  $('list').value = params.get('q');
  compare([params.get('q')]);
} else {
  chrome.storage.local.get('lastList').then(({ lastList }) => {
    if (lastList) $('list').value = lastList;
  });
}
