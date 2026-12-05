import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as okala from '../extension/core/providers/okala.js';
import { parseLine, rankProducts, costFor } from '../extension/core/match.js';

// Trimmed real responses (Nov 2026), prices in rial.
const SEARCH = {
  data: {
    stores: [
      { storeId: 56021, storeName: 'چهارفصل آپادانا 2' },
      { storeId: 55544, storeName: 'اصغری کاشانی' },
      { storeId: 54950, storeName: 'آفتاب آیت اله کاشانی' },
    ],
    products: [
      // 264758 = 1 kg variant, 285752 = 500 g variant (same name)
      { id: 264758, name: 'گوجه فرنگی بوته ای', stores: [{ storeId: 56021, price: 2620000, okPrice: 2620000, hasQuantity: true }] },
      {
        id: 285752,
        name: 'گوجه فرنگی بوته ای',
        stores: [
          { storeId: 54950, price: 1730000, okPrice: 1730000, hasQuantity: true },
          { storeId: 55544, price: 950000, okPrice: 950000, hasQuantity: true },
        ],
      },
      { id: 264593, name: 'رب گوجه فرنگی 800 گرم', stores: [{ storeId: 56021, price: 5600000, okPrice: 5600000, hasQuantity: true }] },
    ],
  },
};
const VARIANTS = [
  { productId: 285752, variation: { fromMeasurementValue: 500, measurementUnit: 5, name: '500 گرمی' } },
  { productId: 264758, variation: { fromMeasurementValue: 1, measurementUnit: 4, name: '1 کیلویی' } },
];

function mockFetch(calls) {
  return async (url) => {
    calls.push(String(url));
    const body = String(url).includes('catalog/pdp') ? { data: { variants: VARIANTS } } : SEARCH;
    return { ok: true, status: 200, json: async () => body };
  };
}

test('okala: real weights from pdp, rial → toman, cheapest per kg', async () => {
  const calls = [];
  const ctx = { lat: 35.7, lng: 51.3, okalaToken: 't', fetch: mockFetch(calls) };
  const offers = await okala.search('گوجه فرنگی', ctx);
  assert.equal(offers.length, 4);
  assert.equal(calls.filter((c) => c.includes('catalog/pdp')).length, 2); // only unsized products

  const parsed = parseLine('2 کیلو گوجه فرنگی');
  const ranked = rankProducts(offers, parsed);
  // 95,000 is for 500 g → 190,000/kg; the 1 kg at 262,000 is dearer; 500 g at 173,000 → 346,000/kg
  assert.equal(ranked[0].store, 'اصغری کاشانی');
  assert.equal(ranked[0].unitPrice, 190000);
  assert.equal(costFor(ranked[0], parsed.qty), 380000); // 4 × 500 g
  assert.ok(!ranked.some((p) => p.title.startsWith('رب')));

  // second search hits the cache
  await okala.search('گوجه فرنگی', ctx);
  assert.equal(calls.filter((c) => c.includes('catalog/pdp')).length, 2);
});

test('okala: missing login', async () => {
  await assert.rejects(okala.search('x', { okalaToken: null }), (e) => e.code === 'auth');
});
