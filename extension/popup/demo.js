// Demo responses so popup.html can be previewed outside the extension (no chrome.* APIs).
// Shapes match background.js replies; numbers are real prices seen on 2026-11-30.
const kg = (v) => ({ kind: 'mass', value: v });

function offer(title, price, size, store, packs = 1, minPack = null, extra = {}) {
  const unitPrice = size ? (price * 1000) / size.value : null;
  return { status: 'ok', best: { title, price, size, unitPrice, store, url: '#', ...extra }, packs, minPack, cost: price * packs };
}

const ITEMS = {
  'نارنگی': {
    raw: 'نارنگی',
    qty: null,
    byUnit: true,
    winner: 'snappfood',
    sources: {
      snapp: offer('نارنگی پاکستانی 1 کیلوگرمی', 189000, kg(1000), 'سوپرمارکت اتفاقی - یاران دریان', 1, null, { originalPrice: 210000, delivery: { fee: 36500 }, deals: [{ label: '۱۰٪ تخفیف', tone: 'promo' }, { label: 'کالابرگ', tone: 'info' }] }),
      snappfood: offer('نارنگی 1 کیلوگرم', 230000 * 0.7, kg(1000), 'سوپر میوه فروشی گیشا', 1, { size: kg(500), price: 80500 }, { originalPrice: 230000, deals: [{ label: '🎉 پارتی', tone: 'party' }, { label: '۳۰٪ تخفیف', tone: 'promo' }], delivery: { fee: 79000 } }),
      okala: { status: 'error', code: 'auth', message: 'برای اکالا یک‌بار در okala.com وارد شوید' },
      digikala: offer('نارنگی ژاپنی Fresh وزن 1 کیلوگرم', 211200, kg(1000), 'دیجی‌کالا', 1, null, { originalPrice: 289300, deals: [{ label: 'پیشنهاد شگفت انگیز', tone: 'flash', endsAt: Date.now() + 13459e3 }, { label: '۲۷٪ تخفیف', tone: 'promo' }] }),
    },
  },
  '2 کیلو گوجه فرنگی': {
    raw: '2 کیلو گوجه فرنگی',
    qty: kg(2000),
    byUnit: false,
    winner: 'okala',
    sources: {
      snapp: offer('گوجه فرنگی 500 گرمی', 90000, kg(500), null, 4),
      snappfood: offer('گوجه فرنگی 1 کیلوگرم ± 50 گرم', 160000, kg(1000), 'حاجی ارزانی نیلی', 2, { size: kg(500), price: 100000 }),
      okala: offer('گوجه فرنگی بوته ای', 95000, kg(500), 'اصغری کاشانی', 4),
      digikala: { status: 'none' },
    },
  },
};

const PRODUCT = {
  title: 'گوشی سامسونگ Galaxy A55 ظرفیت 256 گیگابایت رم 8 گیگابایت',
  sources: {
    digikala: { status: 'ok', offers: [{ title: 'گوشی موبایل سامسونگ مدل Galaxy A55 دو سیم کارت ظرفیت 256 گیگابایت و رم 8 گیگابایت - ویتنام', price: 163000000, originalPrice: 168000000, seller: 'فناوری یاری آرتمیس', url: '#', deals: [{ label: 'شگفت‌انگیز سفارشی', tone: 'flash', endsAt: Date.now() + 15251e3 }, { label: '۳٪ تخفیف', tone: 'promo' }] }] },
    technolife: {
      status: 'ok',
      offers: [
        { title: 'گوشی موبايل سامسونگ گلکسی A55 5G ظرفیت 256 گیگابایت رم 8 گیگابایت - ویتنام', price: 159000000, originalPrice: 159650000, seller: 'تکنولایف', url: '#', deals: [{ label: 'تکنوآف', tone: 'flash', endsAt: Date.now() + 72358e3 }], delivery: { fee: 0 } },
        { title: 'گوشی موبايل سامسونگ گلکسی A55 5G ظرفیت 256 گیگابایت رم 8 گیگابایت', price: 161900000, originalPrice: 162900000, seller: 'تکنولایف', url: '#' },
      ],
    },
    snappshop: { status: 'none' },
  },
};

// Optional real data handed over by a host page (see docs/video/scene.html):
// window.parent.__gcDemo = { items: { "<line>": {...} }, product: {...} }
const injected = (() => {
  try {
    return window.parent !== window ? window.parent.__gcDemo : undefined;
  } catch {
    return undefined; // cross-origin parent
  }
})();

export async function handle(msg) {
  await new Promise((r) => setTimeout(r, 450));
  switch (msg.type) {
    case 'getStatus':
      return { ok: true, loc: { lat: 35.7219, lng: 51.3347, source: 'snapp' }, okalaLoggedIn: false };
    case 'compare': {
      const lookup = injected?.items ?? ITEMS;
      const items = msg.lines.map((l) => l.trim()).filter(Boolean).map((l) => lookup[l] ?? lookup['نارنگی'] ?? ITEMS['نارنگی']);
      const totals = {};
      for (const it of items) for (const k of Object.keys(it.sources)) totals[k] ??= { sum: 0, missing: 0 };
      let mixed = 0;
      for (const it of items) {
        for (const k of Object.keys(totals)) {
          const r = it.sources[k];
          r?.status === 'ok' ? (totals[k].sum += r.cost) : (totals[k].missing += 1);
        }
        mixed += it.sources[it.winner].cost;
      }
      return { ok: true, result: { items, totals, mixed } };
    }
    case 'compareProduct':
      return { ok: true, result: injected?.product ?? { ...PRODUCT, title: msg.title } };
    default:
      return { ok: true };
  }
}
