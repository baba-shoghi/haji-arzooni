import { test } from 'node:test';
import assert from 'node:assert/strict';
import { remaining, tidy, deal, discountDeal } from '../extension/core/deals.js';
import { digikalaDeals } from '../extension/core/deals-digikala.js';

test('digikala incredible offer → flash badge with end time', () => {
  const now = 1_000_000;
  const d = digikalaDeals({ badge: { title: 'پیشنهاد شگفت انگیز' }, is_incredible: true, discount_percent: 27, timer: 13459 }, now);
  assert.equal(d[0].tone, 'flash');
  assert.equal(d[0].label, 'پیشنهاد شگفت انگیز');
  assert.equal(d[0].endsAt, now + 13459 * 1000);
  assert.equal(d[1].label, '۲۷٪ تخفیف');
  assert.equal(digikalaDeals({ badge: { title: 'بلک فرایدی' }, is_promotion: true, discount_percent: 5 })[0].tone, 'promo');
  assert.deepEqual(digikalaDeals({ discount_percent: 0 }), []);
});

test('remaining time and tidy ordering', () => {
  assert.equal(remaining(3 * 3600e3 + 12 * 60e3, 0), '۳ ساعت و ۱۲ دقیقه');
  assert.equal(remaining(30e3, 0), '۱ دقیقه');
  assert.equal(remaining(-1, 0), null);
  const t = tidy([discountDeal(10), deal('کالابرگ', 'info'), deal('🎉 پارتی', 'party'), discountDeal(10)]);
  assert.deepEqual(t.map((x) => x.tone), ['party', 'promo', 'info']);
});
