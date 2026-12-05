// Snappfood local shops (میوه‌فروشی، لبنیات، پروتئین، سوپرمارکت…) — separate from Snapp Market.
// Cross-shop product search near the location; public. Prices in toman.
const BASE = 'https://snappfood.ir/search/api/v5/search';

// Snappfood super-type ids worth comparing for groceries (restaurants/cafés excluded):
// 4 SUPERMARKET, 6 GROCERY (fruit & veg), 11 PROTEIN, 24 DAIRY, 28 PRODUCE_MARKET, 29 ORGANIC
const SUPER_TYPES = '[4,6,11,24,28,29]';

export const id = 'snappfood';
export const name = 'اسنپ‌فود';

export async function search(query, ctx) {
  const u = new URL(BASE);
  u.search = new URLSearchParams({
    query,
    superType: SUPER_TYPES,
    lat: String(ctx.lat),
    long: String(ctx.lng),
    page: '0',
    size: '40',
    optionalClient: 'WEBSITE',
    client: 'WEBSITE',
    deviceType: 'WEBSITE',
    appVersion: '8.1.1',
  }).toString();

  const res = await ctx.fetch(u, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { code: 'http' });
  const data = await res.json();

  return (data.data?.product_variations?.items ?? [])
    .filter((x) => x.vendor?.is_open !== false)
    .map((x) => ({
      source: id,
      title: x.title,
      price: x.priceAfterDiscount ?? Math.max(0, x.price - (x.discount ?? 0)),
      originalPrice: x.price,
      store: x.vendor?.title,
      image: x.images?.[0]?.imageSrc ?? x.featured,
      url: x.vendor?.code ? `https://snappfood.ir/restaurant/menu/-r-${x.vendor.code}/` : 'https://snappfood.ir/',
    }));
}
