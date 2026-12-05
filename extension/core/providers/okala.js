// Okala. Search needs the user's login token (read from okala.com cookies by the caller).
// NOTE: the response shape was not observable without a logged-in account, so products are
// collected by walking the JSON for {name/title + price} objects. Verify after first real run.
const BASE = 'https://apigateway.okala.com/api/unicorn/v2/cumulative/search/nearby-exact';

// Okala's API amounts look like rial (e.g. packagingPrice 40000). Verify against the site.
const PRICE_DIVISOR = 10;

export const id = 'okala';
export const name = 'اکالا';

const TITLE_KEYS = ['productName', 'name', 'title', 'productTitle'];
const PRICE_KEYS = ['discountedPrice', 'finalPrice', 'okPrice', 'sellingPrice', 'salePrice', 'price'];

function pickPrice(o) {
  const vals = PRICE_KEYS.map((k) => o[k]).filter((v) => typeof v === 'number' && v > 0);
  return vals.length ? Math.min(...vals) : 0;
}

function collect(node, out, store, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 8) return;
  if (Array.isArray(node)) {
    for (const n of node) collect(n, out, store, depth + 1);
    return;
  }
  const storeName = node.storeName ?? node.store?.storeName ?? store;
  const title = TITLE_KEYS.map((k) => node[k]).find((v) => typeof v === 'string' && v.length > 1);
  const price = pickPrice(node);
  if (title && price) {
    out.push({ title, rawPrice: price, store: storeName, id: node.productId ?? node.id });
    return;
  }
  for (const v of Object.values(node)) collect(v, out, storeName, depth + 1);
}

export async function search(query, ctx) {
  if (!ctx.okalaToken) throw Object.assign(new Error('login required'), { code: 'auth' });
  const u = new URL(BASE);
  u.search = new URLSearchParams({ q: query, lat: String(ctx.lat), lon: String(ctx.lng) }).toString();
  const res = await ctx.fetch(u, {
    headers: { Accept: 'application/json', Authorization: `Bearer ${ctx.okalaToken}`, source: 'okala', 'ui-version': '2.0' },
  });
  if (res.status === 401 || res.status === 403) throw Object.assign(new Error('token expired'), { code: 'auth' });
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { code: 'http' });
  const data = await res.json();

  const found = [];
  collect(data, found, null);
  return found.map((p) => ({
    source: id,
    title: p.title,
    price: p.rawPrice / PRICE_DIVISOR,
    store: p.store,
    url: `https://www.okala.com/search?q=${encodeURIComponent(p.title)}`,
  }));
}
