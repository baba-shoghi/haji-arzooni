import { test } from 'node:test';
import assert from 'node:assert/strict';
import { productKey, sameProduct, matchProducts, searchText } from '../extension/core/products/match.js';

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
