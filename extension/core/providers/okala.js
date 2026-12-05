// Okala. Search needs the user's login token (read from okala.com cookies by the caller).
// Search:  data.products[{ id, name, stores:[{ storeId, price, okPrice, hasQuantity }] }]
//          data.stores[{ storeId, storeName }]                    — prices in rial
// Produce names carry no weight ("گوجه فرنگی بوته ای"); the same name exists as separate
// product ids per weight (e.g. 500 g and 1 kg). The weight lives in the product details
// (catalog/pdp → variants[].variation), fetched once per product id and cached.
import { parseSize } from '../normalize.js';
import { discountDeal, tidy } from '../deals.js';

const API = 'https://apigateway.okala.com/api/';
const SEARCH = API + 'unicorn/v2/cumulative/search/nearby-exact';
const PDP = API + 'Unicorn/v1/catalog/pdp';

export const id = 'okala';
export const name = 'اکالا';

// measurementUnit codes seen in pdp variations.
const UNITS = { 4: { kind: 'mass', mul: 1000 }, 5: { kind: 'mass', mul: 1 } };
const sizeCache = new Map(); // productId → size | null

function headers(token) {
  return { Accept: 'application/json', Authorization: `Bearer ${token}`, source: 'okala', 'ui-version': '2.0' };
}

async function getJson(ctx, url) {
  const res = await ctx.fetch(url, { headers: headers(ctx.okalaToken) });
  if (res.status === 401 || res.status === 403) throw Object.assign(new Error(`HTTP ${res.status}`), { code: 'auth', status: res.status });
  // Okala's firewall answers with an HTML "Request Rejected" page (non-standard status).
  if (!res.ok && /text\/html/.test(res.headers.get('content-type') ?? '')) throw Object.assign(new Error(`HTTP ${res.status}`), { code: 'blocked', status: res.status });
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { code: 'http', status: res.status });
  try {
    return await res.json();
  } catch {
    throw Object.assign(new Error('non-JSON response'), { code: 'http', status: res.status });
  }
}

async function fetchSize(ctx, productId, storeId) {
  if (sizeCache.has(productId)) return sizeCache.get(productId);
  let size = null;
  try {
    const u = new URL(PDP);
    u.search = new URLSearchParams({ sId: String(storeId), pId: String(productId) }).toString();
    const j = await getJson(ctx, u);
    const v = (j.data ?? j)?.variants?.find((x) => x.productId === productId)?.variation;
    const unit = v && UNITS[v.measurementUnit];
    if (unit && v.fromMeasurementValue > 0) size = { kind: unit.kind, value: v.fromMeasurementValue * unit.mul };
  } catch {
    /* unknown size → compared by package price only */
  }
  sizeCache.set(productId, size);
  return size;
}

export async function search(query, ctx) {
  if (!ctx.okalaToken) throw Object.assign(new Error('login required'), { code: 'auth' });
  const u = new URL(SEARCH);
  u.search = new URLSearchParams({ q: query, lat: String(ctx.lat), lon: String(ctx.lng) }).toString();
  const { data } = await getJson(ctx, u);

  const storeName = Object.fromEntries((data?.stores ?? []).map((s) => [s.storeId, s.storeName]));
  const storeFee = Object.fromEntries((data?.stores ?? []).map((s) => [s.storeId, typeof s.deliveryPrice === 'number' ? s.deliveryPrice / 10 : null]));
  const products = (data?.products ?? []).filter((p) => p.stores?.some((s) => s.hasQuantity !== false));

  // Look up weights for unsized products (≤ ~10 per search, cached across searches).
  const sizes = new Map();
  await Promise.all(
    products
      .filter((p) => !parseSize(p.name).kind)
      .map(async (p) => sizes.set(p.id, await fetchSize(ctx, p.id, p.stores[0].storeId))),
  );

  const out = [];
  for (const p of products) {
    for (const s of p.stores) {
      if (s.hasQuantity === false) continue;
      const rial = s.okPrice || s.price; // okPrice = what you pay online (can be above shelf price)
      if (!(rial > 0)) continue;
      out.push({
        source: id,
        title: p.name,
        price: rial / 10,
        originalPrice: s.price / 10,
        store: storeName[s.storeId],
        deals: tidy([s.isShowDiscount !== false && s.price > rial ? discountDeal((1 - rial / s.price) * 100) : null]),
        delivery: storeFee[s.storeId] == null ? null : { fee: storeFee[s.storeId] },
        image: p.image,
        defaultSize: sizes.get(p.id) ?? undefined,
        url: `https://www.okala.com/store/${s.storeId}/product/${p.id}`,
      });
    }
  }
  return out;
}
