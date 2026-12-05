// Snappfood local shops (میوه‌فروشی، لبنیات، پروتئین، سوپرمارکت…) — separate from Snapp Market.
// Cross-shop product search near the location; public. Prices in toman.
//
// Party («پارتی», the ✨ menu section e.g. «تخفیف میوه»): search returns party variations at
// their normal price with no flag, so we also load the nearby party lists
// (search/api/v2/food-party per super type), mark matching results with the real party
// price + end time, and add party items the search missed.
import { deal, discountDeal, tidy } from '../deals.js';
import { menuIndex, productUrl as menuProductUrl } from '../snappfood-menu.js';

const BASE = 'https://snappfood.ir/search/api/v5/search';
const PARTY = 'https://snappfood.ir/search/api/v2/food-party';

// Snappfood super-type ids worth comparing for groceries (restaurants/cafés excluded):
// 4 SUPERMARKET, 6 GROCERY (fruit & veg), 11 PROTEIN, 24 DAIRY, 28 PRODUCE_MARKET, 29 ORGANIC
const SUPER_TYPES = '[4,6,11,24,28,29]';
const PARTY_TYPES = [6, 11, 24, 29]; // types that run parties (4/28 return nothing)
const CLIENT = { optionalClient: 'WEBSITE', client: 'WEBSITE', deviceType: 'WEBSITE', appVersion: '8.1.1' };

export const id = 'snappfood';
export const name = 'اسنپ‌فود';

/** Vendor delivery fee in toman; -1 / missing = unknown. */
function deliveryOf(v) {
  if (!v || typeof v.delivery_fee !== 'number' || v.delivery_fee < 0) return null;
  const fee = v.isDeliveryFeeHasDiscount ? v.deliveryFeeAfterDiscount : v.delivery_fee;
  return { fee: Math.max(0, fee ?? 0) };
}

const productUrl = (vendor, productId) => `https://snappfood.ir/restaurant/menu/x-r-${vendor}/product/x-pp:${productId}/`;
const menuUrl = (vendor) => (vendor ? `https://snappfood.ir/restaurant/menu/-r-${vendor}/` : 'https://snappfood.ir/');

// ---- party lists ----
const TEHRAN_OFFSET = 3.5 * 3600e3; // Iran has no DST
/** Today's "HH:MM" (Tehran) → epoch ms. */
function todayAt(hhmm, now = Date.now()) {
  const m = /(\d{1,2}):(\d{2})/.exec(hhmm ?? '');
  if (!m) return null;
  const t = new Date(now + TEHRAN_OFFSET);
  return Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate(), +m[1], +m[2]) - TEHRAN_OFFSET;
}

const partyCache = new Map(); // "lat,lng" → { at, map: Map(variationId → party) }
const PARTY_TTL = 10 * 60_000;

async function partyItems(ctx) {
  const key = `${Number(ctx.lat).toFixed(3)},${Number(ctx.lng).toFixed(3)}`;
  const hit = partyCache.get(key);
  if (hit && Date.now() - hit.at < PARTY_TTL) return hit.map;
  const map = new Map();
  const now = Date.now();
  await Promise.all(
    PARTY_TYPES.map(async (st) => {
      try {
        const u = new URL(PARTY);
        u.search = new URLSearchParams({ lat: String(ctx.lat), long: String(ctx.lng), superType: String(st), page_size: '100', ...CLIENT }).toString();
        const res = await ctx.fetch(u, { headers: { Accept: 'application/json' } });
        if (res.status !== 200) return;
        const d = (await res.json()).data;
        for (const p of d?.products ?? []) {
          if (!p.productVariationId || !(p.priceAfterDiscount > 0) || p.remaining === 0) continue;
          const start = todayAt(p.discountStartHour1?.date, now);
          const end = todayAt(p.discountStopHour1?.date, now);
          if (start && now < start) continue; // not started yet today
          if (end && now > end) continue; // over for today
          map.set(String(p.productVariationId), {
            title: (p.productVariationTitle || p.productTitle || '').trim(),
            price: p.priceAfterDiscount,
            originalPrice: p.price,
            ratio: p.discountRatio,
            endsAt: end ?? undefined,
            remaining: p.remaining,
            perOrder: p.capacityPerOrder,
            vendorCode: p.vendorCode,
            vendorTitle: p.vendorTitle,
            productId: p.productId,
            delivery: typeof p.deliveryFee === 'number' ? { fee: p.isDeliveryFeeHasDiscount ? p.deliveryFeeAfterDiscount : p.deliveryFee } : null,
            section: d.title, // e.g. «تخفیف میوه»
          });
        }
      } catch {
        /* parties are a bonus */
      }
    }),
  );
  partyCache.set(key, { at: Date.now(), map });
  return map;
}

function partyDeals(p) {
  return [
    deal('🎉 پارتی', 'party', p.endsAt),
    p.remaining > 0 && p.remaining <= 5 && deal(`فقط ${p.remaining.toLocaleString('fa-IR')} عدد مونده`, 'info'),
    p.perOrder > 0 && deal(`حداکثر ${p.perOrder.toLocaleString('fa-IR')} در هر سفارش`, 'info'),
  ];
}

/**
 * Check the best few (ranked) offers against their shop's live menu: drop ones that are no
 * longer on the menu or disabled (search index is stale), and give the rest a direct link.
 */
export async function validate(ranked, ctx, { max = 3 } = {}) {
  const out = [];
  let checked = 0;
  for (const o of ranked) {
    if (checked >= max || !o.open?.vendor) {
      out.push(o);
      continue;
    }
    checked++;
    let v;
    try {
      v = (await menuIndex(o.open.vendor, ctx))?.get(String(o.open.variation));
    } catch {
      out.push(o); // menu unavailable → keep as is
      continue;
    }
    if (!v || !v.active) continue; // not buyable right now
    out.push({ ...o, url: menuProductUrl(o.open.vendor, v.productId), open: undefined });
  }
  return out;
}

export async function search(query, ctx) {
  const u = new URL(BASE);
  u.search = new URLSearchParams({ query, superType: SUPER_TYPES, lat: String(ctx.lat), long: String(ctx.lng), page: '0', size: '40', ...CLIENT }).toString();

  const [res, parties] = await Promise.all([ctx.fetch(u, { headers: { Accept: 'application/json' } }), partyItems(ctx)]);
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { code: 'http' });
  const data = await res.json();

  const seen = new Set();
  const out = (data.data?.product_variations?.items ?? [])
    .filter((x) => x.vendor?.is_open !== false)
    .map((x) => {
      seen.add(String(x.id));
      const party = parties.get(String(x.id));
      return {
        source: id,
        title: x.title,
        price: party ? party.price : x.priceAfterDiscount ?? Math.max(0, x.price - (x.discount ?? 0)),
        originalPrice: party ? party.originalPrice : x.price,
        store: x.vendor?.title,
        deals: tidy([
          ...(party ? partyDeals(party) : [x.is_market_party && deal('🎉 پارتی', 'party')]),
          x.hasProDiscount && x.proDiscountRatio && deal(`پرو ${Math.round(x.proDiscountRatio).toLocaleString('fa-IR')}٪`, 'promo'),
          discountDeal(party ? party.ratio : x.discountRatio ?? 0),
          x.is_eco && deal('بهترین قیمت', 'info'),
        ]),
        delivery: deliveryOf(x.vendor),
        image: x.images?.[0]?.imageSrc ?? x.featured,
        url: party?.productId ? productUrl(x.vendor.code, party.productId) : menuUrl(x.vendor?.code),
        // Search returns only the variation id; the product page needs the product id → resolved on click.
        open: !party?.productId && x.vendor?.code ? { kind: 'snappfood', vendor: x.vendor.code, variation: x.id } : undefined,
      };
    });

  // Party items the search didn't return (ranking/relevance filtering happens later).
  for (const [vid, p] of parties) {
    if (seen.has(vid)) continue;
    out.push({
      source: id,
      title: p.title,
      price: p.price,
      originalPrice: p.originalPrice,
      store: p.vendorTitle,
      deals: tidy([...partyDeals(p), discountDeal(p.ratio ?? 0)]),
      delivery: p.delivery,
      url: p.productId ? productUrl(p.vendorCode, p.productId) : menuUrl(p.vendorCode),
    });
  }
  return out;
}
