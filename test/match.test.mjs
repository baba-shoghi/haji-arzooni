import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSize, normalizeText, unitPrice, formatSize } from '../extension/core/normalize.js';

test('formats sizes in natural units', () => {
  assert.equal(formatSize({ kind: 'mass', value: 500 }), '۵۰۰ گرم');
  assert.equal(formatSize({ kind: 'mass', value: 1500 }), '۱٫۵ کیلو');
  assert.equal(formatSize({ kind: 'volume', value: 4000 }), '۴ لیتر');
  assert.equal(formatSize({ kind: 'volume', value: 250 }), '۲۵۰ میلی‌لیتر');
  assert.equal(formatSize({ kind: 'count', value: 6 }), '۶ عدد');
});
import { parseLine, relevance, rankProducts, costFor } from '../extension/core/match.js';

test('normalizes Persian digits, ZWNJ and Arabic letters', () => {
  assert.equal(normalizeText('گوجه‌فرنگی ۱.۵ كيلو'), 'گوجه فرنگی 1.5 کیلو');
});

test('parses sizes', () => {
  assert.deepEqual(pick(parseSize('ماست پرچرب پاک 900 گرمی')), { kind: 'mass', value: 900 });
  assert.deepEqual(pick(parseSize('سیب زمینی 1.5 کیلوگرمی')), { kind: 'mass', value: 1500 });
  assert.deepEqual(pick(parseSize('شیر پر چرب میهن حجم 1 لیتر بسته 4 عددی')), { kind: 'volume', value: 4000 });
  assert.deepEqual(pick(parseSize('مایع 500 میلی‌لیتر')), { kind: 'volume', value: 500 });
  assert.deepEqual(pick(parseSize('پنیر سفید مثلثی روزانه 16 عددی')), { kind: 'count', value: 16 });
  assert.deepEqual(pick(parseSize('خیار گلخانه‌ای Fresh مقدار 1 کیلوگرم')), { kind: 'mass', value: 1000 });
  assert.deepEqual(pick(parseSize('ماست پر چرب کفیر مقدار 1400 گرم')), { kind: 'mass', value: 1400 });
  assert.deepEqual(pick(parseSize('گوجه فرنگی زیتونی 1 بسته')), { kind: null, value: 0 });
});

test('parses list lines', () => {
  const l = parseLine('2 کیلو گوجه فرنگی');
  assert.equal(l.query, 'گوجه فرنگی');
  assert.deepEqual(l.qty, { kind: 'mass', value: 2000 });
  assert.deepEqual(parseLine('3 تا ماست').qty, { kind: 'count', value: 3 });
});

test('relevance rejects products where the item is only a flavor', () => {
  const t = parseLine('ماست').tokens;
  assert.equal(relevance(t, 'ماست پرچرب پاک 900 گرمی'), 1);
  assert.equal(relevance(t, 'چیپس ماست و ریحان مزمز - 65 گرم'), 0);
  assert.equal(relevance(parseLine('خیار').tokens, 'مایع دستشویی کرمی داو با رایحه چای سبز و خیار'), 0);
  assert.equal(relevance(parseLine('خیار').tokens, 'خیار شور ویژه بیژن - 660 گرم'), 0);
  assert.equal(relevance(parseLine('خیار شور').tokens, 'خیار شور ویژه بیژن - 660 گرم'), 1);
  assert.equal(relevance(parseLine('خیار').tokens, 'خیارشور ۱ کیلوگرم'), 0);
  assert.equal(relevance(parseLine('خیارشور').tokens, 'خیارشور ۱ کیلوگرم'), 1);
  assert.equal(relevance(parseLine('خیار').tokens, 'خیار سرکه‌ای'), 0);
  assert.equal(relevance(parseLine('گوجه فرنگی').tokens, 'رب گوجه فرنگی روژین مقدار 800 گرم'), 0);
  assert.equal(relevance(parseLine('سیب').tokens, 'سیب زمینی 1 کیلوگرمی'), 0);
  assert.equal(relevance(parseLine('ماست پرچرب').tokens, 'ماست پر چرب کاله - 1.8 کیلوگرم'), 1);
});

test('ranks by unit price and costs quantity', () => {
  const parsed = parseLine('2 کیلو سیب زمینی');
  const ranked = rankProducts(
    [
      { title: 'سیب زمینی 1 کیلوگرمی', price: 198000 },
      { title: 'سیب زمینی 2 کیلوگرمی', price: 375000 },
      { title: 'چیپس سیب زمینی 60 گرمی', price: 50000 },
      { title: 'سیب زمینی 500 گرمی', price: 110000 },
    ],
    parsed,
  );
  assert.equal(ranked[0].title, 'سیب زمینی 2 کیلوگرمی');
  assert.ok(!ranked.some((p) => p.title.startsWith('چیپس')));
  assert.equal(costFor(ranked[0], parsed.qty), 375000);
  // 900 g wanted: one 900 g pack beats a cheaper-per-kg 2 kg pack
  const y = parseLine('ماست 900 گرمی');
  const r2 = rankProducts([{ title: 'ماست 2 کیلوگرم', price: 275000 }, { title: 'ماست 900 گرمی', price: 148000 }], y);
  assert.equal(r2[0].title, 'ماست 900 گرمی');
  // 2 kg wanted from 700 g packs → 3 packs
  assert.equal(costFor({ price: 100, size: { kind: 'mass', value: 700 } }, { kind: 'mass', value: 2000 }), 300);
  assert.equal(unitPrice(110000, { kind: 'mass', value: 500 }), 220000);
});

test('provider default size makes unsized produce comparable per kg', () => {
  const parsed = parseLine('2 کیلو گوجه فرنگی');
  const r = rankProducts(
    [
      { title: 'گوجه فرنگی بوته ای', price: 262000, defaultSize: { kind: 'mass', value: 1000 } },
      { title: 'گوجه فرنگی بوته ای', price: 95000, defaultSize: { kind: 'mass', value: 1000 } },
      { title: 'گوجه فرنگی رسمی', price: 287000, defaultSize: { kind: 'mass', value: 1000 } },
      { title: 'رب گوجه فرنگی', price: 560000, defaultSize: { kind: 'mass', value: 1000 } },
    ],
    parsed,
  );
  assert.equal(r.length, 3);
  assert.equal(r[0].price, 95000);
  assert.equal(r[0].sizeAssumed, true);
  assert.equal(costFor(r[0], parsed.qty), 190000);
});

function pick(s) {
  return { kind: s.kind, value: s.value };
}

test('winner: per kg without a quantity, total cost with one', async () => {
  const { pickWinner } = await import('../extension/core/compare.js');
  const offer = (title, price) => {
    const best = rankProducts([{ title, price }], parseLine('خیار'))[0];
    return { status: 'ok', best, cost: price };
  };
  const sources = { a: offer('خیار 500 گرم', 80000), b: offer('خیار 1 کیلوگرم', 140000), c: { status: 'error' } };
  assert.deepEqual(pickWinner(sources, parseLine('خیار')), { winner: 'b', byUnit: true }); // 140k/kg < 160k/kg
  // With a quantity the caller's cost decides
  sources.a.cost = 160000; sources.b.cost = 140000;
  assert.equal(pickWinner(sources, parseLine('1 کیلو خیار')).winner, 'b');
  sources.a.cost = 120000;
  assert.equal(pickWinner(sources, parseLine('1 کیلو خیار')).winner, 'a');
});

test('outlier guard drops listing errors but keeps real party / flash deals', () => {
  const parsed = parseLine('هویج');
  const mk = (price, deals) => ({ title: 'هویج 1 کیلوگرم', price, deals });
  const ranked = rankProducts([mk(90000), mk(95000), mk(100000), mk(9000), mk(20000, [{ label: '🎉 پارتی', tone: 'party' }])], parsed);
  assert.equal(ranked[0].price, 20000); // party kept
  assert.ok(!ranked.some((p) => p.price === 9000)); // typo-like price dropped
});

test('filler words in shop titles are not required to match', () => {
  const p = parseLine('ماست پرچرب کاله وزن 1.8 کیلوگرم');
  assert.deepEqual(p.tokens, ['ماست', 'پرچرب', 'کاله']);
  assert.equal(relevance(p.tokens, 'ماست پرچرب کاله - 1.8 کیلوگرم'), 1);
  assert.equal(relevance(parseLine('ماست کم چرب پگاه مقدار 1000 گرم').tokens, 'ماست کم چرب پگاه 1 کیلوگرمی'), 1);
});
