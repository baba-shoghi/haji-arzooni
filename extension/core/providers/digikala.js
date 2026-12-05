// Digikala Supermarket (Fresh). Uses the browser's digikala.com cookies (address/warehouse,
// bot-check). Prices come in rial → converted to toman.
import { digikalaDeals } from '../deals-digikala.js';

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
      originalPrice: (p.default_variant.price.rrp_price || p.default_variant.price.selling_price) / 10,
      store: p.default_variant.seller?.title?.trim(),
      image: p.images?.main?.url?.[0],
      deals: digikalaDeals(p.default_variant.price),
      url: 'https://www.digikala.com' + (p.url?.uri ?? `/product/dkp-${p.id}/`),
    }));
}
