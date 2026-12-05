// Service worker: owns all cross-site requests (host_permissions bypass CORS here),
// keeps settings, and exposes a "compare" message for the popup / in-page panel.
import { compareList, compareProduct } from './core/compare.js';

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

async function getOkalaToken() {
  for (const name of ['tokenMS', 'token']) {
    const cookies = await chrome.cookies.getAll({ domain: 'okala.com', name });
    const c = cookies.find((x) => x.value && x.value !== 'null');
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
  return compareList(lines, ctx);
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
const PRODUCT_SITES = /(^|\.)(digikala\.com|technolife\.com|technolife\.ir|snappshop\.ir)$/;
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
