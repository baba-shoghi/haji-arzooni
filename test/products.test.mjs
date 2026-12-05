import { test } from 'node:test';
import assert from 'node:assert/strict';
import { productKey, sameProduct, matchProducts, searchText } from '../extension/core/products/match.js';
import { compareProduct } from '../extension/core/compare.js';

const DK_A55 = 'گوشی موبایل سامسونگ مدل Galaxy A55 دو سیم کارت ظرفیت 256 گیگابایت و رم 8 گیگابایت - ویتنام';
const TL = [
  { title: 'گوشی موبايل سامسونگ گلکسی A55 5G ظرفیت 256 گیگابایت رم 8 گیگابایت - ویتنام', price: 159000000 },
  { title: 'گوشی موبايل سامسونگ گلکسی A55 5G ظرفیت 128 گیگابایت رم 8 گیگابایت - ویتنام', price: 139800000 },
  { title: 'قاب گوشی سامسونگ Galaxy A55 مدل سیلیکونی محافظ لنزدار', price: 268000 },
  { title: 'گوشی موبایل سامسونگ مدل Galaxy A56 دو سیم کارت ظرفیت 256 گیگابایت و رم 8 گیگابایت', price: 147282000 },
  { title: 'گوشی موبایل سامسونگ مدل Galaxy A07 دو سیم کارت ظرفیت 64 گیگابایت و رم 4 گیگابایت', price: 44177400 },
];

test('extracts model codes and specs', () => {
  const k = productKey(DK_A55);
  assert.equal(k.kind, 'گوشی');
  assert.deepEqual(k.codes, ['a55']);
  assert.equal(k.storage, '256');
  assert.equal(k.ram, '8');
  assert.equal(productKey('قاب گوشی سامسونگ Galaxy A55').accessory, true);
});

test('same product only when model + storage + RAM agree', () => {
  const m = matchProducts(TL, DK_A55);
  assert.equal(m.length, 1);
  assert.equal(m[0].price, 159000000); // 5G vs no-5G is the same phone
});

test('pro/max tiers are different models', () => {
  const key = productKey('گوشی موبایل اپل مدل iPhone 15 ظرفیت 128 گیگابایت');
  assert.equal(sameProduct(key, 'گوشی موبایل اپل آیفون 15 پرو ظرفیت 128 گیگابایت'), 0);
  assert.equal(sameProduct(key, 'گوشی موبايل اپل iPhone 15 ظرفیت 128 گیگابایت'), 1);
  assert.equal(sameProduct(key, 'گوشی موبایل اپل iPhone 16 ظرفیت 128 گیگابایت'), 0);
});

test('GB specs are not model codes; stock ≠ new', () => {
  const k = productKey('گوشی موبایل استوک اپل مدل IPhone 16 Pro Max ZA/A 8GB 256GB - تیتانیوم صحرایی');
  assert.deepEqual(k.codes, ['16', 'pro', 'max']);
  assert.equal(k.storage, '256');
  assert.equal(k.ram, '8');
  assert.equal(k.used, true);
  const ref = productKey('گوشی موبایل اپل مدل iPhone 16 Pro Max ظرفیت 256 گیگابایت');
  assert.equal(sameProduct(ref, 'گوشی موبایل استوک اپل مدل IPhone 16 Pro Max ZA/A 8GB 256GB'), 0);
  assert.equal(sameProduct(ref, 'گوشی موبایل اپل مدل IPhone 16 Pro Max ZA/A 8GB 256GB'), 1);
});

test('builds a compact cross-shop search text', () => {
  assert.equal(searchText(DK_A55), 'گوشی samsung a55 256 گیگابایت');
});

test('compares SnappShop in toman alongside Digikala and Technolife', async () => {
  const calls = [];
  const fetch = async (input, options) => {
    const url = new URL(input);
    calls.push(url.hostname);
    if (url.hostname === 'api.digikala.com') {
      const variant = { price: { selling_price: 1630000000 } };
      const product = { id: 21, title_fa: DK_A55, status: 'marketable', default_variant: variant };
      const listing = { type: 'vertical_product_listing', data: { widgets: [{ type: 'product', data: product }] } };
      return Response.json({ data: { widgets: [listing] } });
    }
    if (url.hostname === 'www.technolife.com') {
      const item = { name: TL[0].title, code: '20', available: 1, normal_price: TL[0].price };
      return Response.json({ data: { search_page_results: { results: [item] } } });
    }
    assert.equal(url.hostname, 'apix.snappshop.ir');
    assert.equal(options.credentials, 'omit');
    if (url.pathname === '/guest/v2/token') return Response.json({ status: true, data: { token: 'test-guest' } });
    assert.equal(url.pathname, '/search/v1');
    assert.equal(options.headers.Authorization, 'Bearer test-guest');
    assert.deepEqual(JSON.parse(options.body), { query: searchText(DK_A55), render: 4, is_available: true });
    const items = [
      { title: DK_A55, href: '/product/snp-54', price: { price: 160000000, discounted_price: 156000000 } },
      { title: TL[1].title, href: '/product/snp-55', price: { price: 100000000 } },
      { title: DK_A55, href: '/product/snp-56', price: { price: 0 } },
    ];
    return Response.json({ status: true, data: { structure: [{ section_type: 'plp', items }] } });
  };
  const { sources, winner } = await compareProduct(DK_A55, { fetch });
  assert.deepEqual(Object.keys(sources), ['digikala', 'technolife', 'snappshop']);
  assert.equal(winner, 'snappshop');
  assert.equal(sources.snappshop.offers.length, 1);
  assert.equal(sources.snappshop.offers[0].price, 156000000);
  assert.equal(sources.snappshop.offers[0].originalPrice, 160000000);
  assert.equal(sources.snappshop.offers[0].url, 'https://snappshop.ir/product/snp-54');

  calls.length = 0;
  await compareProduct(DK_A55, { fetch }, { backgroundProbe: true });
  assert.equal(calls.includes('apix.snappshop.ir'), false);
});

test('a SnappShop denial leaves other stores in the comparison', async () => {
  let snappShopRequests = 0;
  const fetch = async (input) => {
    const { hostname } = new URL(input);
    if (hostname === 'apix.snappshop.ir') {
      snappShopRequests++;
      return new Response(null, { status: 403 });
    }
    return Response.json({ data: {} });
  };
  const { sources } = await compareProduct(DK_A55, { fetch });
  assert.equal(sources.digikala.status, 'none');
  assert.equal(sources.technolife.status, 'none');
  assert.equal(sources.snappshop.status, 'error');
  assert.equal(sources.snappshop.code, 'snappshopDenied');
  assert.equal(sources.snappshop.httpStatus, 403);
  assert.equal(snappShopRequests, 1);
});

test('a stalled response body is cancelled without losing a successful offer', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let stalledSignal;
  const fetch = async (input, { signal }) => {
    const { hostname } = new URL(input);
    if (hostname === 'apix.snappshop.ir') {
      stalledSignal = signal;
      return { ok: true, json: () => new Promise(() => {}) };
    }
    if (hostname === 'www.technolife.com') {
      const item = { name: TL[0].title, code: '20', available: 1, normal_price: TL[0].price };
      return Response.json({ data: { search_page_results: { results: [item] } } });
    }
    return Response.json({ data: {} });
  };
  const result = compareProduct(DK_A55, { fetch });
  await new Promise((resolve) => setImmediate(resolve));
  t.mock.timers.tick(15_000);
  const { sources, winner } = await result;
  assert.equal(stalledSignal.aborted, true);
  assert.equal(sources.snappshop.code, 'timeout');
  assert.equal(sources.technolife.status, 'ok');
  assert.equal(winner, 'technolife');
});
