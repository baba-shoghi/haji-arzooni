// Turn an offer into the best link to that exact product in its own shop.
// Snappfood search gives only a variation id; its product page needs the product id,
// which lives in the shop's menu (≈1 MB) — fetched on click and cached per shop.

const menuCache = new Map(); // vendor code → Map(variationId → productId)

async function snappfoodProductId(vendor, variation, ctx) {
  let map = menuCache.get(vendor);
  if (!map) {
    const u = new URL(`https://apigw.snappfood.ir/menu-read-model/${encodeURIComponent(vendor)}`);
    u.search = new URLSearchParams({ lat: String(ctx.lat), long: String(ctx.lng), optionalClient: 'PWA', client: 'PWA', deviceType: 'PWA', appVersion: '6.0.0' }).toString();
    const res = await ctx.fetch(u, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    map = new Map();
    // Walk the menu: any object with `variations: [{ id }]` and its own numeric `id` is a product.
    const walk = (n) => {
      if (!n || typeof n !== 'object') return;
      if (Array.isArray(n)) return n.forEach(walk);
      if (Array.isArray(n.variations) && typeof n.id === 'number') for (const v of n.variations) if (v?.id) map.set(String(v.id), n.id);
      for (const v of Object.values(n)) if (v && typeof v === 'object') walk(v);
    };
    walk(await res.json());
    menuCache.set(vendor, map);
  }
  return map.get(String(variation)) ?? null;
}

/** Final URL for an offer; falls back to offer.url (e.g. the shop's menu). */
export async function resolveOfferUrl(offer, ctx) {
  try {
    if (offer.open?.kind === 'snappfood') {
      const pid = await snappfoodProductId(offer.open.vendor, offer.open.variation, ctx);
      if (pid) return `https://snappfood.ir/restaurant/menu/x-r-${offer.open.vendor}/product/x-pp:${pid}/`;
    }
  } catch {
    /* fall back */
  }
  return offer.url;
}
