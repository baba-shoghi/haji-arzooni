// Orchestrates: parse list → search every provider → rank → pick winners → basket totals.
import * as snapp from './providers/snapp.js';
import * as snappfood from './providers/snappfood.js';
import * as okala from './providers/okala.js';
import * as digikala from './providers/digikala.js';
import * as digikalajet from './providers/digikalajet.js';
import { parseLine, rankProducts, costFor, packsFor } from './match.js';

export const PROVIDERS = [snapp, snappfood, okala, digikala, digikalajet];

const ERROR_TEXT = {
  auth: 'برای اکالا یک‌بار در okala.com وارد شوید',
  visit: 'یک‌بار digikala.com را باز کنید',
  http: 'خطا در دریافت قیمت',
  blocked: 'فایروال اکالا درخواست را رد کرد',
};

/** Smallest package you can buy at this store (cheapest among equal sizes). */
function smallestPack(ranked) {
  const sized = ranked.filter((p) => p.size);
  if (!sized.length) return null;
  return sized.reduce((a, b) => (b.size.value < a.size.value || (b.size.value === a.size.value && b.price < a.price) ? b : a));
}

async function searchProvider(p, parsed, ctx) {
  try {
    const raw = await p.search(parsed.query, ctx);
    let ranked = rankProducts(raw, parsed);
    // Providers whose search can be stale double-check their best offers (e.g. Snappfood menus).
    if (p.validate && ranked.length) ranked = await p.validate(ranked, ctx);
    if (!ranked.length) return { status: 'none' };
    const best = ranked[0];
    return {
      status: 'ok',
      best,
      packs: packsFor(best, parsed.qty),
      minPack: smallestPack(ranked),
      alternatives: ranked.slice(1, 4),
      cost: costFor(best, parsed.qty),
    };
  } catch (e) {
    return { status: 'error', code: e.code ?? 'http', httpStatus: e.status, message: ERROR_TEXT[e.code] ?? ERROR_TEXT.http };
  }
}

export async function compareItem(line, ctx) {
  const parsed = parseLine(line);
  const results = await Promise.all(PROVIDERS.map((p) => searchProvider(p, parsed, ctx)));
  const sources = Object.fromEntries(PROVIDERS.map((p, i) => [p.id, results[i]]));

  return { ...parsed, sources, ...pickWinner(sources, parsed) };
}

/**
 * With a quantity ("2 کیلو"): lowest total for it in whole packs.
 * Without one: lowest price per kg/liter/piece, so a 500 g pack doesn't "beat" a 1 kg pack.
 */
export function pickWinner(sources, parsed) {
  const ok = Object.entries(sources).filter(([, r]) => r.status === 'ok');
  const kinds = new Set(ok.map(([, r]) => r.best.size?.kind ?? null));
  const byUnit = !parsed.qty && kinds.size === 1 && !kinds.has(null);
  const key = (r) => (byUnit ? r.best.unitPrice : r.cost);
  let winner = null;
  for (const [sid, r] of ok) if (!winner || key(r) < key(sources[winner])) winner = sid;
  return { winner, byUnit };
}

export async function compareList(lines, ctx) {
  const clean = lines.map((l) => l.trim()).filter(Boolean);
  const items = [];
  // Sequential per line (parallel across stores) keeps request rate polite.
  for (const line of clean) items.push(await compareItem(line, ctx));

  const totals = Object.fromEntries(PROVIDERS.map((p) => [p.id, { sum: 0, missing: 0 }]));
  let mixed = 0;
  for (const it of items) {
    for (const p of PROVIDERS) {
      const r = it.sources[p.id];
      if (r.status === 'ok') totals[p.id].sum += r.cost;
      else totals[p.id].missing += 1;
    }
    if (it.winner) mixed += it.sources[it.winner].cost;
  }
  return { items, totals, mixed };
}

export const providerName = Object.fromEntries(PROVIDERS.map((p) => [p.id, p.name]));

// ---- General products mode (Digikala, Technolife, …) ----
import { PRODUCT_PROVIDERS } from './products/providers.js';
import { matchProducts, searchText } from './products/match.js';

/**
 * Compare one product (by its full title, e.g. from a product page) across shops.
 * Returns { query, sources: { id: { status, offers[] } }, winner }.
 */
export async function compareProduct(title, ctx) {
  const q = searchText(title) || title;
  const results = await Promise.all(
    PRODUCT_PROVIDERS.map(async (p) => {
      try {
        // Search with the compact text; fall back to the full title if nothing matched.
        let offers = matchProducts(await p.search(q, ctx), title);
        if (!offers.length && q !== title) offers = matchProducts(await p.search(title, ctx), title);
        return offers.length ? { status: 'ok', offers: offers.slice(0, 3) } : { status: 'none' };
      } catch (e) {
        return { status: 'error', code: e.code ?? 'http', message: ERROR_TEXT[e.code] ?? ERROR_TEXT.http };
      }
    }),
  );
  const sources = Object.fromEntries(PRODUCT_PROVIDERS.map((p, i) => [p.id, results[i]]));
  let winner = null;
  for (const [sid, r] of Object.entries(sources)) {
    if (r.status === 'ok' && (!winner || r.offers[0].price < sources[winner].offers[0].price)) winner = sid;
  }
  return { title, query: q, sources, winner };
}

export const productProviderName = Object.fromEntries(PRODUCT_PROVIDERS.map((p) => [p.id, p.name]));
