// Quick CLI check of the core against live APIs (Snapp Market only works from a shell;
// Digikala needs browser cookies, Okala needs a token → pass OKALA_TOKEN=... to try it).
// Usage: npm run try -- "2 کیلو گوجه فرنگی" "ماست پرچرب 900 گرمی"
import { compareList, providerName } from '../extension/core/compare.js';
import { formatToman, formatSize, unitLabel } from '../extension/core/normalize.js';

const lines = process.argv.slice(2);
if (!lines.length) lines.push('2 کیلو گوجه فرنگی', 'ماست پرچرب 900 گرمی', 'خیار');

const ctx = {
  lat: Number(process.env.LAT ?? 35.7219),
  lng: Number(process.env.LNG ?? 51.3347),
  udid: crypto.randomUUID(),
  okalaToken: process.env.OKALA_TOKEN ?? null,
  fetch: (u, o) => fetch(u, o),
};

const { items, totals, mixed } = await compareList(lines, ctx);
for (const it of items) {
  console.log(`\n■ ${it.raw}`);
  for (const [sid, r] of Object.entries(it.sources)) {
    const tag = sid === it.winner ? ' ✅' : '';
    if (r.status === 'ok') {
      const b = r.best;
      const up = b.unitPrice != null ? ` · ${unitLabel(b.size.kind)}: ${formatToman(b.unitPrice)}` : '';
      const min = r.minPack?.size ? ` · حداقل خرید: ${formatSize(r.minPack.size)} (${formatToman(r.minPack.price)})` : '';
      console.log(`  ${providerName[sid]}: ${b.title} — بسته ${formatSize(b.size) || '?'} ${formatToman(b.price)}${up}${min} → ${formatToman(r.cost)}${tag}`);
    } else console.log(`  ${providerName[sid]}: ${r.status === 'none' ? 'پیدا نشد' : r.message}`);
  }
}
console.log('\nجمع سبد:');
for (const [sid, t] of Object.entries(totals)) console.log(`  ${providerName[sid]}: ${formatToman(t.sum)}${t.missing ? ` (${t.missing} قلم ناموجود)` : ''}`);
console.log(`  ترکیبی (ارزان‌ترین هر قلم): ${formatToman(mixed)}`);
