// Orchestrates: parse list → search every provider → rank → pick winners → basket totals.
import * as snapp from './providers/snapp.js';
import * as snappfood from './providers/snappfood.js';
import * as okala from './providers/okala.js';
import * as digikala from './providers/digikala.js';
import { parseLine, rankProducts, costFor, packsFor } from './match.js';

export const PROVIDERS = [snapp, snappfood, okala, digikala];

const ERROR_TEXT = {
  auth: 'برای اکالا یک‌بار در okala.com وارد شوید',
  visit: 'یک‌بار digikala.com را باز کنید',
  http: 'خطا در دریافت قیمت',
};

async function searchProvider(p, parsed, ctx) {
  try {
    const raw = await p.search(parsed.query, ctx);
    const ranked = rankProducts(raw, parsed);
    if (!ranked.length) return { status: 'none' };
    const best = ranked[0];
    return { status: 'ok', best, packs: packsFor(best, parsed.qty), alternatives: ranked.slice(1, 4), cost: costFor(best, parsed.qty) };
  } catch (e) {
    return { status: 'error', code: e.code ?? 'http', message: ERROR_TEXT[e.code] ?? ERROR_TEXT.http };
  }
}

export async function compareItem(line, ctx) {
  const parsed = parseLine(line);
  const results = await Promise.all(PROVIDERS.map((p) => searchProvider(p, parsed, ctx)));
  const sources = Object.fromEntries(PROVIDERS.map((p, i) => [p.id, results[i]]));

  // Winner = lowest cost for the requested quantity (falls back to unit price / package price).
  let winner = null;
  for (const [sid, r] of Object.entries(sources)) {
    if (r.status !== 'ok') continue;
    if (!winner || r.cost < sources[winner].cost) winner = sid;
  }
  return { ...parsed, sources, winner };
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
