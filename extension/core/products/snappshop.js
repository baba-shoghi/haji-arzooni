import { discountDeal, tidy } from '../deals.js';

const SITE = 'https://snappshop.ir';
const API = 'https://apix.snappshop.ir';
const TEHRAN = new URLSearchParams({ lat: '35.77331', lng: '51.418591' });

async function request(fetch, path, options) {
  const res = await fetch(`${API}/${path}?${TEHRAN}`, { ...options, credentials: 'omit', redirect: 'error' });
  if (!res.ok) {
    const code = res.status === 403 ? 'snappshopDenied' : 'http';
    throw Object.assign(new Error(`HTTP ${res.status}`), { code, status: res.status });
  }
  const json = await res.json();
  if (json.status !== true || !json.data) throw new Error('Unexpected SnappShop response');
  return json.data;
}

export const snappshop = {
  id: 'snappshop',
  name: 'اسنپ‌شاپ',
  async search(query, { fetch }) {
    const headers = {
      Accept: 'application/json',
      's-device': 'DESKTOP',
      's-device-source': 'shop',
      's-area-ids': '29,197',
      's-session-id': crypto.randomUUID(),
      uuid: crypto.randomUUID(),
    };
    const { token } = await request(fetch, 'guest/v2/token', { headers });
    if (typeof token !== 'string' || !token) throw new Error('Missing SnappShop guest token');
    const data = await request(fetch, 'search/v1', {
      method: 'POST',
      headers: { ...headers, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, render: 4, is_available: true }),
    });
    if (!Array.isArray(data.structure)) throw new Error('Missing SnappShop search sections');
    const section = data.structure.find((entry) => entry?.section_type === 'plp');
    const offers = [];
    for (const card of section?.items ?? []) {
      const id = /^\/product\/(?:snp-)?(\d+)(?:\/|$)/.exec(card?.href ?? '')?.[1];
      const title = card?.title?.trim();
      const regular = Number(card?.price?.price);
      const discounted = Number(card?.price?.discounted_price);
      const price = discounted > 0 ? discounted : regular;
      if (!id || !title || !Number.isFinite(price) || price <= 0 || card.is_fake) continue;
      const originalPrice = Number.isFinite(regular) && regular > price ? regular : price;
      offers.push({
        source: 'snappshop',
        id,
        title,
        price,
        originalPrice,
        available: true,
        url: new URL(card.href, SITE).href,
        image: card.image?.src,
        deals: tidy([discountDeal((1 - price / originalPrice) * 100)]),
      });
    }
    return offers;
  },
};
