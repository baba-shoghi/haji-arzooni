// General-merchandise shops (phones, laptops, appliances…). Each returns
// [{ source, title, price (toman), originalPrice, seller, available, url, image, deals[], delivery }].

import { deal, discountDeal, tidy } from '../deals.js';
import { digikalaDeals } from '../deals-digikala.js';
import { snappshop } from './snappshop.js';

export const digikala = {
  id: 'digikala',
  name: 'دیجی‌کالا',
  color: '#ef4056',
  // Search uses the browser's digikala.com cookies (bot check). Prices in rial.
  async search(query, ctx) {
    const u = new URL('https://api.digikala.com/discovery/api/v2/search');
    u.search = new URLSearchParams({ page: '1', q: query }).toString();
    const res = await ctx.fetch(u, { credentials: 'include', headers: { Accept: 'application/json' } });
    if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { code: res.status === 307 ? 'visit' : 'http', status: res.status });
    const j = await res.json();
    const listing = j.data?.widgets?.find((w) => w.type === 'vertical_product_listing')?.data?.widgets ?? [];
    return listing
      .filter((w) => w.type === 'product' && w.data?.status === 'marketable' && w.data.default_variant?.price?.selling_price > 0)
      .map(({ data: p }) => ({
        source: 'digikala',
        id: p.id,
        title: p.title_fa,
        price: p.default_variant.price.selling_price / 10,
        originalPrice: (p.default_variant.price.rrp_price || p.default_variant.price.selling_price) / 10,
        seller: p.default_variant.seller?.title?.trim(),
        available: true,
        url: 'https://www.digikala.com' + (p.url?.uri ?? `/product/dkp-${p.id}/`),
        image: p.images?.main?.url?.[0],
        deals: digikalaDeals(p.default_variant.price),
      }));
  },
};

export const technolife = {
  id: 'technolife',
  name: 'تکنولایف',
  color: '#0b5ad9',
  // GraphQL search; public. Prices in toman.
  async search(query, ctx) {
    const gql = `query search_page_results($text: String!, $filter: filter_obj) {
      search_page_results(text: $text, filter: $filter) { results { name code normal_price discounted_price available image deadline marketing_group free_delivery } } }`;
    const res = await ctx.fetch('https://www.technolife.com/searchapi', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query: gql, variables: { text: query, filter: { limit: 30 } } }),
    });
    if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { code: 'http', status: res.status });
    const j = await res.json();
    return (j.data?.search_page_results?.results ?? [])
      .filter((p) => p.available > 0 && (p.discounted_price || p.normal_price) > 0)
      .map((p) => ({
        source: 'technolife',
        id: p.code,
        title: p.name,
        price: p.discounted_price || p.normal_price,
        originalPrice: p.normal_price,
        seller: 'تکنولایف',
        available: true,
        url: `https://www.technolife.com/product-${String(p.code).replace(/\D/g, '')}`,
        image: p.image ? 'https://www.technolife.com' + p.image : undefined,
        deals: technolifeDeals(p),
        delivery: p.free_delivery ? { fee: 0 } : null,
      }));
  },
};

function technolifeDeals(p) {
  const ends = Number(p.deadline) || 0;
  const live = ends > Date.now();
  return tidy([
    p.marketing_group && deal(p.marketing_group, live ? 'flash' : 'promo', live ? ends : undefined),
    discountDeal(p.normal_price > 0 ? (1 - (p.discounted_price || p.normal_price) / p.normal_price) * 100 : 0),
  ]);
}

export const PRODUCT_PROVIDERS = [digikala, technolife, snappshop];
