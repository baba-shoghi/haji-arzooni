// Snapp Market (snapp.market / Snappfood supermarket). Public, location-based. Prices in toman.
// Search results come from several nearby stores: document_id = "<productId>-<vendorId>".
// Store names / delivery fees come from the nearby-vendors list (cached per location).
import { deal, discountDeal, tidy } from '../deals.js';

const SVC = 'https://svc.snapp.market';
const APP_VERSION = '1.404.107';

export const id = 'snapp';
export const name = 'اسنپ‌مارکت';

function common(ctx) {
  return { client: 'PWA', deviceType: 'PWA', appVersion: APP_VERSION, UDID: ctx.udid, lat: String(ctx.lat), long: String(ctx.lng) };
}

const vendorCache = new Map(); // "lat,lng" → { at, vendors: Map(id → info) }
const VENDOR_TTL = 10 * 60_000;

async function nearbyVendors(ctx) {
  const key = `${Number(ctx.lat).toFixed(3)},${Number(ctx.lng).toFixed(3)}`;
  const hit = vendorCache.get(key);
  if (hit && Date.now() - hit.at < VENDOR_TTL) return hit.vendors;
  const vendors = new Map();
  try {
    const u = new URL(SVC + '/express-vendor/general/vendors-list');
    u.search = new URLSearchParams({ ...common(ctx), page: '0', page_size: '50' }).toString();
    const res = await ctx.fetch(u, { headers: { Accept: 'application/json' } });
    if (res.ok) {
      const j = await res.json();
      for (const { data: v } of j.data?.finalResult ?? []) {
        if (!v?.id) continue;
        vendors.set(String(v.id), { title: v.title, deliveryFee: v.deliveryFee, minOrder: v.minimumOrderValue, party: !!v.is_market_party });
      }
    }
  } catch {
    /* names/fees are optional */
  }
  vendorCache.set(key, { at: Date.now(), vendors });
  return vendors;
}

export async function search(query, ctx) {
  const u = new URL(SVC + '/mobile/v3/product-vendors/search');
  u.search = new URLSearchParams({ query, page: '0', size: '30', ...common(ctx) }).toString();

  const [res, vendors] = await Promise.all([ctx.fetch(u, { headers: { Accept: 'application/json' } }), nearbyVendors(ctx)]);
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { code: 'http' });
  const data = await res.json();

  return (data.items ?? []).map((x) => {
    const v = vendors.get(String(x.document_id ?? '').split('-')[1]);
    return {
      source: id,
      title: x.title,
      // `price` is before discount; `discount` is an absolute amount.
      price: Math.max(0, (x.price ?? 0) - (x.discount ?? 0)),
      originalPrice: x.price,
      store: v?.title,
      image: x.images?.[0]?.thumb,
      deals: tidy([
        v?.party && deal('🎉 پارتی', 'party'),
        discountDeal(x.discountRatio ?? 0),
        ...(x.badges ?? []).filter((b) => b.active !== false && b.name).map((b) => deal(b.name, 'info')),
      ]),
      delivery: typeof v?.deliveryFee === 'number' ? { fee: v.deliveryFee } : null,
      url: `https://snapp.market/product/${encodeURIComponent(x.title)}/${x.id}`,
    };
  });
}
