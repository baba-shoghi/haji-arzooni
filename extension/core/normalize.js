// Text normalization and package-size parsing for Persian product titles.
// Pure functions — shared by the extension and (later) the Bale bot.

const FA = '۰۱۲۳۴۵۶۷۸۹';
const AR = '٠١٢٣٤٥٦٧٨٩';

export function normalizeText(s) {
  return String(s ?? '')
    .replace(/[۰-۹]/g, (d) => String(FA.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(AR.indexOf(d)))
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه')
    .replace(/[أإآ]/g, 'ا')
    .replace(/[ً-ْ]/g, '') // harakat
    .replace(/‌|‏|‎/g, ' ')
    .replace(/٫/g, '.')
    .replace(/(\d)[٬,](\d)/g, '$1$2')
    .replace(/[()[\]{}\-–—_/\\|+*:؛;،,"'«»%٪!?؟]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

// Order matters: longer alternatives first so "میلی لیتر" wins over "لیتر".
const UNIT_RE =
  /(\d+(?:\.\d+)?)\s*(کیلو ?گرمی|کیلو ?گرم|کیلویی|کیلو|kg|گرمی|گرم|gr|g|میلی ?لیتری|میلی ?لیتر|ml|سی ?سی|cc|لیتری|لیتر|l)(?![a-z؀-ۿ])/g;
const COUNT_RE = /(\d+)\s*(عددی|عدد|تایی|تا|دانه|بسته)(?![؀-ۿ])/g;

const MASS = { 'کیلو گرمی': 1000, 'کیلوگرمی': 1000, 'کیلو گرم': 1000, 'کیلوگرم': 1000, 'کیلویی': 1000, 'کیلو': 1000, kg: 1000, 'گرمی': 1, 'گرم': 1, gr: 1, g: 1 };
const VOL = { 'میلی لیتری': 1, 'میلیلیتری': 1, 'میلی لیتر': 1, 'میلیلیتر': 1, ml: 1, 'سی سی': 1, 'سیسی': 1, cc: 1, 'لیتری': 1000, 'لیتر': 1000, l: 1000 };

/**
 * Parse a size from a (raw or normalized) title/line.
 * Returns { kind: 'mass'|'volume'|'count', value, rest } where value is grams / ml / pieces
 * and `rest` is the text with size phrases removed. Returns kind=null if nothing found.
 */
export function parseSize(input) {
  const t = normalizeText(input);
  let mass = 0;
  let vol = 0;
  let count = 0;
  let rest = t;

  for (const m of t.matchAll(UNIT_RE)) {
    const n = parseFloat(m[1]);
    const u = m[2];
    if (u in MASS) mass = mass || n * MASS[u];
    else if (u in VOL) vol = vol || n * VOL[u];
    rest = rest.replace(m[0], ' ');
  }
  for (const m of t.matchAll(COUNT_RE)) {
    // "1 بسته" alone says nothing useful; "بسته 4 عددی" → 4
    const n = parseInt(m[1], 10);
    if (m[2] === 'بسته' && n === 1) { rest = rest.replace(m[0], ' '); continue; }
    count = count || n;
    rest = rest.replace(m[0], ' ');
  }
  // "به ازای هر کیلو" / "(کیلوگرم)" without a number → 1 kg
  if (!mass && !vol && /(^| )(هر )?(کیلوگرم|کیلویی|کیلو)( |$)/.test(rest)) {
    mass = 1000;
    rest = rest.replace(/(به ازای )?(هر )?(کیلوگرم|کیلویی|کیلو)/, ' ');
  }
  rest = rest.replace(/\s+/g, ' ').trim();

  if (mass) return { kind: 'mass', value: count > 1 ? mass * count : mass, rest };
  if (vol) return { kind: 'volume', value: count > 1 ? vol * count : vol, rest };
  if (count) return { kind: 'count', value: count, rest };
  return { kind: null, value: 0, rest };
}

/** Price per kg / per liter / per piece (toman). null if size unknown. */
export function unitPrice(price, size) {
  if (!size?.kind || !size.value) return null;
  if (size.kind === 'mass' || size.kind === 'volume') return (price * 1000) / size.value;
  return price / size.value;
}

export function unitLabel(kind) {
  return { mass: 'هر کیلو', volume: 'هر لیتر', count: 'هر عدد' }[kind] ?? '';
}

const fa = (n) => Number(n.toFixed(2)).toLocaleString('fa-IR');

/** Human-readable size in the natural unit: 500 g → «۵۰۰ گرم», 1500 g → «۱٫۵ کیلو», 2000 ml → «۲ لیتر». */
export function formatSize(size) {
  if (!size?.kind || !size.value) return '';
  if (size.kind === 'mass') return size.value >= 1000 ? `${fa(size.value / 1000)} کیلو` : `${fa(size.value)} گرم`;
  if (size.kind === 'volume') return size.value >= 1000 ? `${fa(size.value / 1000)} لیتر` : `${fa(size.value)} میلی‌لیتر`;
  return `${fa(size.value)} عدد`;
}

export function formatToman(n) {
  if (n == null || !isFinite(n)) return '—';
  return Math.round(n).toLocaleString('fa-IR') + ' تومان';
}
