// Matching the *same* product (phone, laptop, appliance…) across shops.
// Unlike groceries there is no "per kg": two listings are the same product only if
// the model codes and key specs (storage, RAM) agree. "A55" ≠ "A56", "256GB" ≠ "128GB".
import { normalizeText } from '../normalize.js';

// Persian ↔ English spellings that shops mix freely.
const SYNONYMS = [
  [/گلکسی/g, 'galaxy'], [/سامسونگ/g, 'samsung'], [/شیائومی|شیاومی/g, 'xiaomi'], [/اپل/g, 'apple'],
  [/آیفون|ایفون/g, 'iphone'], [/ردمی/g, 'redmi'], [/پوکو/g, 'poco'], [/هواوی/g, 'huawei'], [/آنر/g, 'honor'],
  [/نوکیا/g, 'nokia'], [/موتورولا/g, 'motorola'], [/ریلمی/g, 'realme'], [/وان پلاس/g, 'oneplus'], [/لنوو/g, 'lenovo'],
  [/ایسوس/g, 'asus'], [/ایسر/g, 'acer'], [/اچ پی/g, 'hp'], [/دل /g, 'dell '], [/سونی/g, 'sony'], [/ال جی/g, 'lg'],
  [/مک بوک/g, 'macbook'], [/ایرپاد/g, 'airpods'], [/پرو/g, 'pro'], [/مکس/g, 'max'], [/پلاس/g, 'plus'], [/الترا|اولترا/g, 'ultra'],
  [/لایت/g, 'lite'], [/مینی/g, 'mini'],
];
// Words that say WHAT the item is; accessories must not match the device.
const ACCESSORY = new Set(['قاب', 'کاور', 'گلس', 'محافظ', 'شارژر', 'کابل', 'هولدر', 'پایه', 'کیف', 'باتری', 'هندزفری', 'لنز', 'برچسب', 'اسکین']);
// Model-ish tokens that are optional (often omitted by one shop).
const OPTIONAL_CODES = new Set(['4g', '5g', 'lte', 'nfc', 'ds', 'dual', 'sim']);
const GENERIC = new Set(['galaxy', 'samsung', 'xiaomi', 'apple', 'iphone', 'redmi', 'poco', 'huawei', 'honor', 'nokia', 'motorola', 'realme', 'oneplus', 'lenovo', 'asus', 'acer', 'hp', 'dell', 'sony', 'lg', 'macbook', 'airpods']);

export function canon(title) {
  let t = normalizeText(title);
  for (const [re, en] of SYNONYMS) t = t.replace(re, en);
  return t.replace(/\s+/g, ' ').trim();
}

/** Extract what identifies a product from its title. */
export function productKey(title) {
  const t = canon(title);
  const words = t.split(' ');
  const kind = words.find((w) => /[؀-ۿ]/.test(w)) ?? ''; // first Persian word: گوشی / لپ / قاب …
  const latin = [...t.matchAll(/[a-z]+[a-z0-9]*|\d+[a-z]+[a-z0-9]*/g)].map((m) => m[0]);
  // Model codes: latin tokens containing a digit (a55, s25, 14, rtx4060), plus named tiers (pro, max, ultra, fe, plus, lite, mini).
  const codes = new Set();
  for (const w of latin) {
    if (OPTIONAL_CODES.has(w) || GENERIC.has(w)) continue;
    if (/^\d+(gb|tb|mb|mah|w|hz|mp|inch|nm|mm)$/.test(w)) continue; // specs, not model codes
    if (/\d/.test(w) || ['pro', 'max', 'ultra', 'fe', 'plus', 'lite', 'mini', 'air', 'neo', 'prime', 'note'].includes(w)) codes.add(w);
  }
  // Bare model numbers after a brand family ("iphone 15", "redmi note 13"): keep plain numbers right after latin words.
  for (const m of t.matchAll(/(?:iphone|note|galaxy|redmi|poco|pixel|ipad|watch|series)\s+(\d{1,3})(?!\s*(?:گیگ|ترا|مگا|گیگابایت|ترابایت))/g)) codes.add(m[1]);
  // Storage & RAM: "ظرفیت 256 گیگابایت و رم 8", "8GB 256GB", "رم 8 گیگابایت".
  let ram = (t.match(/(?:رم|ram)\s*(\d+)/) || t.match(/(\d+)\s*(?:گیگابایت|gb)\s*(?:رم|ram)/) || [])[1] ?? null;
  const gbs = [...t.matchAll(/(\d+)\s*(?:گیگابایت|گیگ|gb)/g)].map((m) => m[1]);
  const tb = (t.match(/(\d+)\s*(?:ترابایت|tb)/) || [])[1];
  let storage = tb ? String(Number(tb) * 1024) : (t.match(/ظرفیت\s*(\d+)/) || [])[1] ?? null;
  const rest = gbs.filter((g) => g !== ram).map(Number);
  if (!storage && rest.length) storage = String(Math.max(...rest));
  if (!ram && gbs.length >= 2) ram = String(Math.min(...gbs.map(Number)));
  const ordered = [...codes].sort((a, b) => t.search(new RegExp(`\\b${a}\\b`)) - t.search(new RegExp(`\\b${b}\\b`)));
  return {
    kind,
    accessory: ACCESSORY.has(kind),
    codes: ordered,
    used: /استوک|کارکرده|دست دوم|refurb|renewed/.test(t),
    storage,
    ram,
  };
}

/** Short search text for other shops: kind + brand + model codes. */
export function searchText(title) {
  const t = canon(title);
  const k = productKey(title);
  const brand = t.split(' ').find((w) => GENERIC.has(w) && w !== 'galaxy') ?? '';
  return [k.kind, brand, ...k.codes, k.storage && `${k.storage} گیگابایت`].filter(Boolean).join(' ');
}

/**
 * 1 = same product, 0 = different. Requires: same kind word, same accessory-ness,
 * every model code of the reference present in the candidate (and vice versa for codes
 * that change the model, e.g. "pro"), and storage/RAM equal when both sides state them.
 */
export function sameProduct(refKey, title) {
  const c = productKey(title);
  if (refKey.kind && c.kind && refKey.kind !== c.kind) return 0;
  if (refKey.accessory !== c.accessory) return 0;
  if (refKey.used !== c.used) return 0; // new vs. refurbished/stock
  if (!refKey.codes.length) return 0;
  const cs = new Set(c.codes);
  for (const code of refKey.codes) if (!cs.has(code)) return 0;
  const rs = new Set(refKey.codes);
  for (const code of c.codes) if (!rs.has(code)) return 0; // "a55" vs "a55 pro"
  if (refKey.storage && c.storage && refKey.storage !== c.storage) return 0;
  if (refKey.ram && c.ram && refKey.ram !== c.ram) return 0;
  return 1;
}

/** Keep listings of the same product, cheapest first. */
export function matchProducts(offers, refTitle) {
  const key = productKey(refTitle);
  return offers.filter((o) => o.price > 0 && sameProduct(key, o.title)).sort((a, b) => a.price - b.price);
}
