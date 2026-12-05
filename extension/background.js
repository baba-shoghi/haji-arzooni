// Service worker: owns all cross-site requests (host_permissions bypass CORS here),
// keeps settings, and exposes a "compare" message for the popup / in-page panel.
import { compareList, compareProduct } from './core/compare.js';
import { resolveOfferUrl } from './core/links.js';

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
    fetch: (u, o) => fetch(u, o),
  };
  const result = await compareList(lines, ctx);
  // Okala rejected the token → forget it so the popup asks for login again.
  if (ctx.okalaToken && result.items.some((it) => it.sources.okala?.code === 'auth')) await chrome.storage.local.remove('okalaToken');
  return result;
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    switch (msg?.type) {
      case 'compare':
        return { ok: true, result: await runCompare(msg.lines ?? []) };
      case 'compareProduct':
        return { ok: true, result: await compareProduct(String(msg.title ?? ''), { fetch: (u, o) => fetch(u, o) }) };
      case 'getStatus': {
        const { loc } = await getSettings();
        return { ok: true, loc, okalaLoggedIn: !!(await getOkalaToken()) };
      }
      case 'openOffer': {
        // Open the product in its own shop (Snappfood links are resolved here first).
        const { loc } = await getSettings();
        const url = await resolveOfferUrl({ url: msg.url, open: msg.open }, { lat: loc.lat, lng: loc.lng, fetch: (u, o) => fetch(u, o) });
        if (!/^https:\/\//.test(url ?? '')) return { ok: false };
        await chrome.tabs.create({ url });
        return { ok: true, url };
      }
      case 'setOkalaToken': {
        // Only accept it from our own content script running on okala.com.
        const host = sender?.url ? new URL(sender.url).hostname : '';
        if (sender?.id !== chrome.runtime.id || !/(^|\.)okala\.com$/.test(host) || !fresh(msg.token)) return { ok: false };
        await chrome.storage.local.set({ okalaToken: msg.token });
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
