// Snapp Market (snapp.market / Snappfood supermarket). Public, location-based. Prices in toman.
import { deal, discountDeal, tidy } from '../deals.js';

const BASE = 'https://svc.snapp.market/mobile/v3/product-vendors/search';
const APP_VERSION = '1.404.107';

export const id = 'snapp';
export const name = 'اسنپ‌مارکت';

export async function search(query, ctx) {
  const u = new URL(BASE);
  u.search = new URLSearchParams({
    query,
    page: '0',
    size: '30',
    client: 'PWA',
    deviceType: 'PWA',
    appVersion: APP_VERSION,
    UDID: ctx.udid,
    lat: String(ctx.lat),
    long: String(ctx.lng),
  }).toString();

  const res = await ctx.fetch(u, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { code: 'http' });
  const data = await res.json();

  return (data.items ?? []).map((x) => ({
    source: id,
    title: x.title,
    // `price` is before discount; `discount` is an absolute amount.
    price: Math.max(0, (x.price ?? 0) - (x.discount ?? 0)),
    originalPrice: x.price,
    image: x.images?.[0]?.thumb,
    deals: tidy([discountDeal(x.discountRatio ?? 0), ...(x.badges ?? []).filter((b) => b.active !== false && b.name).map((b) => deal(b.name, 'info'))]),
    url: `https://snapp.market/search?query=${encodeURIComponent(x.title)}`,
  }));
}
