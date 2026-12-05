// Service worker: owns all cross-site requests (host_permissions bypass CORS here),
// keeps settings, and exposes a "compare" message for the popup / in-page panel.
import { compareList, compareProduct, compareItem } from './core/compare.js';
import { parseSize, unitPrice } from './core/normalize.js';
import { resolveOfferUrl } from './core/links.js';

const productContext = { fetch: globalThis.fetch.bind(globalThis) };

/** fetch with a time limit, so one slow shop can't stall a whole comparison. */
function tfetch(url, opts = {}) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 10_000);
  return fetch(url, { ...opts, signal: c.signal }).finally(() => clearTimeout(t));
}

const DEFAULT_LOC = { lat: 35.7219, lng: 51.3347, source: 'default' }; // Tehran

async function getSettings() {
  const s = await chrome.storage.local.get(['loc', 'udid']);
  let udid = s.udid;
  if (!udid) {
    udid = crypto.randomUUID();
    await chrome.storage.local.set({ udid });
  }
  return { loc: s.loc ?? DEFAULT_LOC, udid };
}

/** JWT expiry in ms (0 if unreadable). */
function jwtExp(token) {
  try {
    const b64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return (JSON.parse(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))).exp ?? 0) * 1000;
  } catch {
    return 0;
  }
}
const fresh = (t) => !!t && t !== 'null' && (jwtExp(t) === 0 || jwtExp(t) > Date.now() + 60_000);

/**
 * Okala login token. Sources, best first:
 * 1) what the okala.com content script copied from the site's localStorage (most reliable),
 * 2) okala.com cookies (tokenMS / token) as a fallback.
 */
/** Why Okala is (not) usable — shown in the popup so problems are diagnosable. */
async function okalaDiag() {
  const { okalaToken, okalaSeenAt, okalaRejected } = await chrome.storage.local.get(['okalaToken', 'okalaSeenAt', 'okalaRejected']);
  const cookies = await chrome.cookies.getAll({ domain: 'okala.com' });
  const cookieTok = cookies.find((c) => (c.name === 'tokenMS' || c.name === 'token') && c.value && c.value !== 'null');
  const best = fresh(okalaToken) ? okalaToken : cookieTok && fresh(decodeURIComponent(cookieTok.value)) ? decodeURIComponent(cookieTok.value) : null;
  let reason = 'ok';
  if (!best) {
    if (okalaToken || cookieTok) reason = 'expired';
    else reason = okalaSeenAt ? 'no-token-on-site' : 'never-seen';
  } else if (okalaRejected && okalaRejected.token === best.slice(-16)) reason = 'rejected';
  return {
    reason,
    httpStatus: reason === 'rejected' ? okalaRejected.status : undefined,
    expiresAt: best ? jwtExp(best) || null : okalaToken ? jwtExp(okalaToken) || null : null,
    siteSeenAt: okalaSeenAt ?? null,
  };
}

async function getOkalaToken() {
  const { okalaToken } = await chrome.storage.local.get('okalaToken');
  if (fresh(okalaToken)) return okalaToken;
  const cookies = await chrome.cookies.getAll({ domain: 'okala.com' });
  for (const name of ['tokenMS', 'token']) {
    const c = cookies.find((x) => x.name === name && fresh(decodeURIComponent(x.value)));
    if (c) return decodeURIComponent(c.value);
  }
  return null;
}

async function runCompare(lines) {
  const { loc, udid } = await getSettings();
  const ctx = {
    lat: loc.lat,
    lng: loc.lng,
    udid,
    okalaToken: await getOkalaToken(),
    fetch: tfetch,
  };
  const result = await compareList(lines, ctx);
  // Okala rejected a token we sent → remember which one and why (shown in the popup).
  const rej = result.items.map((it) => it.sources.okala).find((r) => r?.code === 'auth');
  if (ctx.okalaToken && rej) await chrome.storage.local.set({ okalaRejected: { token: ctx.okalaToken.slice(-16), status: rej.httpStatus ?? null, at: Date.now() } });
  return result;
}

// ---- probe: is this item sold elsewhere (and cheaper)? Used to decide whether to show
// the in-page compare button at all. Cached so scrolling a menu doesn't re-query.
const probeCache = new Map(); // key → { at, value }
const PROBE_TTL = 30 * 60_000;
const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

// Debug counters (inspect from the service worker console: self.__gcStats).
self.__gcStats = { probes: 0, cached: 0, done: 0, failed: 0, last: [] };

async function probe(msg) {
  self.__gcStats.probes++;
  try {
    const v = await probeInner(msg);
    self.__gcStats.done++;
    self.__gcStats.last = [msg.q, ...self.__gcStats.last].slice(0, 5);
    return v;
  } catch (e) {
    self.__gcStats.failed++;
    self.__gcStats.lastError = String(e?.stack ?? e).slice(0, 300);
    throw e;
  }
}

async function probeInner(msg) {
  const key = `${msg.mode}|${norm(msg.q)}|${msg.ref?.store ?? msg.ref?.source ?? ''}|${msg.ref?.size ?? ''}|${msg.ref?.price ?? ''}`;
  const hit = probeCache.get(key);
  if (hit && Date.now() - hit.at < PROBE_TTL) return hit.value;

  let value = { available: false };
  if (msg.mode === 'products') {
    const res = await compareProduct(norm(msg.q), productContext, { backgroundProbe: true });
    const others = Object.entries(res.sources).filter(([sid, r]) => sid !== msg.ref?.source && r.status === 'ok');
    if (others.length) {
      value = { available: true };
      const here = res.sources[msg.ref?.source];
      const [bestId, best] = others.sort((a, b) => a[1].offers[0].price - b[1].offers[0].price)[0];
      if (here?.status === 'ok' && best.offers[0].price < here.offers[0].price * 0.99)
        value.cheaper = { store: bestId, pct: Math.round((1 - best.offers[0].price / here.offers[0].price) * 100) };
    }
  } else {
    const { loc, udid } = await getSettings();
    const it = await compareItem(norm(msg.q), { lat: loc.lat, lng: loc.lng, udid, okalaToken: await getOkalaToken(), fetch: tfetch });
    // Other stores = every result except the very shop the user is looking at.
    const offers = Object.entries(it.sources)
      .filter(([, r]) => r.status === 'ok')
      .map(([sid, r]) => ({ sid, ...r.best }))
      .filter((o) => !(msg.ref?.store && o.store === msg.ref.store) && !(msg.ref?.source && o.sid === msg.ref.source));
    if (offers.length) {
      value = { available: true };
      if (msg.ref?.price) {
        const size = parseSize(msg.ref.size || msg.q);
        const mine = unitPrice(msg.ref.price, size);
        const comparable = offers.filter((o) => mine != null && o.unitPrice != null && o.size?.kind === size.kind);
        const best = comparable.sort((a, b) => a.unitPrice - b.unitPrice)[0];
        if (best && best.unitPrice < mine * 0.98) value.cheaper = { store: best.sid, shop: best.store, pct: Math.round((1 - best.unitPrice / mine) * 100) };
      }
    }
  }
  probeCache.set(key, { at: Date.now(), value });
  if (probeCache.size > 500) probeCache.delete(probeCache.keys().next().value);
  return value;
}

// Exposed for debugging from the service-worker console / e2e tests.
self.__gc = { okalaDiag, getOkalaToken, runCompare, probe, compareProduct, resolveOfferUrl, getSettings, tfetch };

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    switch (msg?.type) {
      case 'probe':
        return { ok: true, ...(await probe(msg)) };
      case 'compare':
        return { ok: true, result: await runCompare(msg.lines ?? []) };
      case 'compareProduct':
        return { ok: true, result: await compareProduct(String(msg.title ?? ''), productContext) };
      case 'getStatus': {
        const { loc } = await getSettings();
        const okala = await okalaDiag();
        return { ok: true, loc, okalaLoggedIn: okala.reason === 'ok', okala };
      }
      case 'openOffer': {
        // Open the product in its own shop (Snappfood links are resolved here first).
        const { loc } = await getSettings();
        const url = await resolveOfferUrl({ url: msg.url, open: msg.open }, { lat: loc.lat, lng: loc.lng, fetch: tfetch });
        if (!/^https:\/\//.test(url ?? '')) return { ok: false };
        await chrome.tabs.create({ url });
        return { ok: true, url };
      }
      case 'okalaSeen': {
        // The okala.com content script ran but found no token in the site's storage.
        if (/(^|\.)okala\.com$/.test(sender?.url ? new URL(sender.url).hostname : '')) await chrome.storage.local.set({ okalaSeenAt: Date.now() });
        return { ok: true };
      }
      case 'setOkalaToken': {
        // Only accept it from our own content script running on okala.com.
        const host = sender?.url ? new URL(sender.url).hostname : '';
        if (sender?.id !== chrome.runtime.id || !/(^|\.)okala\.com$/.test(host) || !msg.token || !jwtExp(msg.token)) return { ok: false };
        await chrome.storage.local.set({ okalaToken: msg.token, okalaSeenAt: Date.now() });
        return { ok: true };
      }
      case 'setLocation': {
        const { lat, lng, source } = msg;
        if (!isFinite(lat) || !isFinite(lng)) return { ok: false };
        // A location the user picked by hand is not overwritten by Snapp Market's.
        const { loc } = await getSettings();
        if (source === 'snapp' && loc.source === 'manual') return { ok: true, skipped: true };
        await chrome.storage.local.set({ loc: { lat, lng, source } });
        return { ok: true };
      }
      default:
        return { ok: false, error: 'unknown message' };
    }
  })()
    .then(sendResponse)
    .catch((e) => sendResponse({ ok: false, error: String(e?.message ?? e) }));
  return true; // async response
});

// Right-click a selected product name anywhere → compare it.
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: 'compare-selection', title: 'مقایسه قیمت «%s»', contexts: ['selection'] });
});
const PRODUCT_SITES = /(^|\.)(digikala\.com|technolife\.com|technolife\.ir)$/;
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== 'compare-selection' || !info.selectionText) return;
  // On general-merchandise sites compare as a product; elsewhere as groceries.
  let mode = 'grocery';
  try {
    const u = new URL(tab?.url ?? '');
    if (PRODUCT_SITES.test(u.hostname) && !/\/(fresh|supermarket)\b/.test(u.pathname)) mode = 'products';
  } catch {
    /* no tab url */
  }
  const params = new URLSearchParams({ q: info.selectionText.trim(), mode });
  chrome.tabs.create({ url: chrome.runtime.getURL('popup/popup.html') + '?' + params });
});
