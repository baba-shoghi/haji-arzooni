// Relevance filtering and ranking of search results against what the user asked for.
import { normalizeText, parseSize, unitPrice } from './normalize.js';

// Filler words shops put in titles ("وزن 1.8 کیلوگرم", "مقدار 900 گرم", "± 50 گرم") — never required to match.
const STOP = new Set([
  'و', 'با', 'از', 'در', 'به', 'برای', 'یک', 'هر', 'تازه', 'fresh',
  'وزن', 'مقدار', 'حجم', 'ظرفیت', 'بسته', 'پک', 'مدل', 'نوع', 'عدد', 'عددی', 'تقریبی', 'حدود', 'حدودا', 'درجه', 'یک',
]);

/** Parse one shopping-list line, e.g. "2 کیلو گوجه فرنگی" or "ماست پاک 900 گرمی". */
export function parseLine(line) {
  const size = parseSize(line);
  const query = size.rest;
  const tokens = query.split(' ').filter((t) => t.length > 1 && !STOP.has(t));
  return {
    raw: line.trim(),
    query,
    tokens,
    qty: size.kind ? { kind: size.kind, value: size.value } : null,
  };
}

// Words that turn a fresh item into a different product ("خیار شور", "سیب زمینی", "رب گوجه").
// A title containing one is rejected unless the user's own line contains it too.
const DIFFERENT_PRODUCT = new Set([
  'شور', 'ملس', 'ترشی', 'رب', 'کنسرو', 'سس', 'چیپس', 'پودر', 'خشک', 'خشک شده', 'مربا', 'کمپوت',
  'لواشک', 'برگه', 'پاستیل', 'آبنبات', 'شکلات', 'بستنی', 'نوشابه', 'نوشیدنی', 'آبمیوه', 'شربت',
  'چاشنی', 'ادویه', 'اسانس', 'رایحه', 'طعم', 'مایع', 'شامپو', 'صابون', 'زمینی', 'چکیده', 'کشک',
  'پوره', 'سرکه', 'سرکه ای', 'اسلایس', 'سالاد',
]);

function tokenHit(words, joined, tok) {
  return words.some((w) => w === tok || w.startsWith(tok)) || joined.includes(tok) || joined.replace(/ /g, '').includes(tok);
}

/**
 * Score how well a product title matches the request: 1 = match, 0 = reject.
 * The title must start with the first query word (keeps "چیپس ماست" out of "ماست"),
 * contain every query word, and not be a different product by a known modifier.
 */
export function relevance(tokens, title) {
  if (!tokens.length) return 0;
  const joined = normalizeText(title);
  const words = joined.split(' ');
  if (!words[0].startsWith(tokens[0])) return 0;
  // Glued compounds: "خیارشور" starts with "خیار" but is pickles.
  const glued = words[0].slice(tokens[0].length);
  if (glued && DIFFERENT_PRODUCT.has(glued) && !tokens.some((t) => t.endsWith(glued))) return 0;
  for (const t of tokens) if (!tokenHit(words, joined, t)) return 0;
  for (const w of words) if (DIFFERENT_PRODUCT.has(w) && !tokens.includes(w)) return 0;
  return 1;
}

/**
 * Annotate products with size/unit price/score, drop irrelevant ones,
 * and sort cheapest-per-unit first.
 * product: { title, price (toman), ... }
 */
export function rankProducts(products, parsed) {
  const scored = products
    .filter((p) => p && p.price > 0)
    .map((p) => {
      const parsedSize = parseSize(p.title);
      // A provider may say what an unsized listing means (Okala produce = per kg).
      const size = parsedSize.kind ? { kind: parsedSize.kind, value: parsedSize.value } : p.defaultSize ?? null;
      return { ...p, size, sizeAssumed: !parsedSize.kind && !!size, unitPrice: unitPrice(p.price, size), score: relevance(parsed.tokens, p.title) };
    })
    .filter((p) => p.score > 0);
  if (!scored.length) return [];

  const top = Math.max(...scored.map((p) => p.score));
  let pool = scored.filter((p) => p.score === top);

  // Compare like with like: prefer the measure kind the user asked for, else the most common one.
  const wantKind = parsed.qty?.kind && parsed.qty.kind !== 'count' ? parsed.qty.kind : null;
  const kinds = {};
  for (const p of pool) if (p.size) kinds[p.size.kind] = (kinds[p.size.kind] || 0) + 1;
  const kind = (wantKind && kinds[wantKind] ? wantKind : null) ?? Object.entries(kinds).sort((a, b) => b[1] - a[1])[0]?.[0];
  if (kind) pool = pool.filter((p) => p.size?.kind === kind);

  // Drop likely listing errors (e.g. a shop typing 19,850 instead of 198,500):
  // anything under a third of the median unit price, when there are enough results to judge.
  const ups = pool.map((p) => p.unitPrice).filter((v) => v != null).sort((a, b) => a - b);
  if (ups.length >= 4) {
    const median = ups[Math.floor(ups.length / 2)];
    // …but a real party / flash sale is supposed to be that cheap — keep those.
    const isDeal = (p) => (p.deals ?? []).some((d) => d.tone === 'party' || d.tone === 'flash');
    pool = pool.filter((p) => p.unitPrice == null || p.unitPrice >= median / 3 || isDeal(p));
  }

  // With a requested quantity, rank by what you'd actually pay for it; otherwise by unit price.
  const key = parsed.qty ? (p) => costFor(p, parsed.qty) : (p) => p.unitPrice ?? p.price;
  return pool.sort((a, b) => key(a) - key(b) || (a.unitPrice ?? a.price) - (b.unitPrice ?? b.price));
}

/** Whole packages needed for a mass/volume quantity (5% slack: 950 g counts as 1 kg). */
export function packsFor(product, qty) {
  if (!qty || qty.kind === 'count') return qty?.value ?? 1;
  if (product.size?.kind !== qty.kind) return 1;
  return Math.max(1, Math.ceil(qty.value / product.size.value - 0.05));
}

/** Cost of buying the requested quantity of a product in whole packages (toman). */
export function costFor(product, qty) {
  if (!product) return null;
  return product.price * packsFor(product, qty);
}
