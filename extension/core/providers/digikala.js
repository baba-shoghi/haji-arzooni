// Digikala Supermarket (Fresh). Uses the browser's digikala.com cookies (address/warehouse,
// bot-check). Prices come in rial → converted to toman.
const BASE = 'https://api.digikala.com/fresh/v1/search/';

export const id = 'digikala';
export const name = 'دیجی‌کالا سوپرمارکت';

export async function search(query, ctx) {
  const u = new URL(BASE);
  u.searchParams.set('q', query);
  const res = await ctx.fetch(u, { credentials: 'include', headers: { Accept: 'application/json' } });
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { code: res.status === 307 ? 'visit' : 'http' });
  const data = await res.json();

  return (data.data?.products ?? [])
    .filter((p) => p.default_variant?.price?.selling_price > 0)
    .map((p) => ({
      source: id,
      title: p.title_fa,
      price: p.default_variant.price.selling_price / 10,
      originalPrice: p.default_variant.price.rrp_price / 10,
      image: p.images?.main?.url?.[0],
      url: 'https://www.digikala.com' + (p.url?.uri ?? `/product/dkp-${p.id}/`),
    }));
}
