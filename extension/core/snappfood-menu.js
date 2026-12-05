// Snappfood shop menus (menu-read-model, ~1 MB) → variation id → { productId, active }.
// Search results can be stale (products no longer on the menu), and the product page needs
// the product id, which only the menu has. Cached per shop for 10 minutes.
const cache = new Map(); // vendor code → { at, map }
const TTL = 10 * 60_000;

export async function menuIndex(vendor, ctx) {
  const hit = cache.get(vendor);
  if (hit && Date.now() - hit.at < TTL) return hit.map;
  const u = new URL(`https://apigw.snappfood.ir/menu-read-model/${encodeURIComponent(vendor)}`);
  u.search = new URLSearchParams({ lat: String(ctx.lat), long: String(ctx.lng), optionalClient: 'PWA', client: 'PWA', deviceType: 'PWA', appVersion: '6.0.0' }).toString();
  const res = await ctx.fetch(u, { headers: { Accept: 'application/json' } });
  if (!res.ok) return null;
  const map = new Map();
  const data = (await res.json())?.data;
  for (const cat of data?.menuCategories ?? []) {
    for (const p of cat.products ?? []) {
      // Special sections («کالابرگ», «پرطرفدارها») repeat products with id null — use the real ones.
      const productId = typeof p.id === 'number' ? p.id : Number(String(p.alias ?? '').replace(/^p:/, '')) || null;
      if (!productId) continue;
      for (const v of p.variations ?? []) {
        if (!v?.id || map.has(String(v.id))) continue;
        map.set(String(v.id), { productId, active: v.active !== false && !v.disabledUntil, price: v.price });
      }
    }
  }
  cache.set(vendor, { at: Date.now(), map });
  if (cache.size > 40) cache.delete(cache.keys().next().value);
  return map;
}

export const productUrl = (vendor, productId) => `https://snappfood.ir/restaurant/menu/x-r-${vendor}/product/x-pp:${productId}/`;
