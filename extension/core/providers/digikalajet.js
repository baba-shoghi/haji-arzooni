// Digikala Jet (digikalajet.com): quick delivery from nearby stores. Public, location-based.
// GET api.digikalajet.ir/products/search/all/?q&latitude&longitude&ch=jj → data.result[]
// Prices in rial; `price.price` is before discount, `price.discount` an absolute amount.
import { deal, discountDeal, tidy } from '../deals.js';

const BASE = 'https://api.digikalajet.ir/products/search/all/';

export const id = 'digikalajet';
export const name = 'دیجی‌کالا جت';

export async function search(query, ctx) {
  const u = new URL(BASE);
  u.search = new URLSearchParams({ q: query, shopId: '', latitude: String(ctx.lat), longitude: String(ctx.lng), ch: 'jj' }).toString();
  const res = await ctx.fetch(u, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { code: 'http' });
  const data = await res.json();

  return (data.data?.result ?? [])
    .filter((x) => x.stock?.has_stock !== false && x.shop?.working_status?.is_open !== false && x.price?.price > 0)
    .map((x) => {
      const before = x.price.price / 10;
      const after = Math.max(0, x.price.price - (x.price.discount ?? 0)) / 10;
      const b = x.badges ?? {};
      const fee = x.shop?.delivery?.cost;
      return {
        source: id,
        title: x.title?.trim(),
        price: after,
        originalPrice: before,
        store: x.shop?.title,
        image: x.media,
        deals: tidy([
          b.is_amazing && deal('شگفت‌انگیز', 'flash'),
          b.is_special_sale && deal('فروش ویژه', 'promo'),
          discountDeal(x.price.discount_percentage ?? 0),
          b.is_best_deal && deal('بهترین قیمت', 'info'),
          b.is_kalabarg && deal('کالابرگ', 'info'),
        ]),
        delivery: typeof fee === 'number' ? { fee: fee / 10 } : null,
        url: `https://www.digikalajet.com/search?${new URLSearchParams({ q: x.title?.trim() ?? '', ...(x.shop?.id ? { shopId: String(x.shop.id) } : {}), gc_pdp: '1' })}`,
      };
    });
}
