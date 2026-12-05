// Special-offer badges and delivery info, normalized across shops.
// deal: { label, tone, endsAt? }   tone: 'flash' (time-limited / شگفت‌انگیز) | 'party' | 'promo' | 'info'
// delivery: { fee: number (toman, 0 = free) } | null when unknown

export const deal = (label, tone = 'promo', endsAt) => ({ label, tone, ...(endsAt ? { endsAt } : {}) });

export function discountDeal(pct) {
  const n = Math.round(pct);
  return n >= 1 ? deal(`${n.toLocaleString('fa-IR')}٪ تخفیف`, 'promo') : null;
}

/** "۳ ساعت و ۱۲ دقیقه" style remaining time; null when over. */
export function remaining(endsAt, now = Date.now()) {
  const s = Math.floor((endsAt - now) / 1000);
  if (s <= 0) return null;
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const fa = (x) => x.toLocaleString('fa-IR');
  if (d >= 1) return `${fa(d)} روز${h ? ` و ${fa(h)} ساعت` : ''}`;
  if (h >= 1) return `${fa(h)} ساعت${m ? ` و ${fa(m)} دقیقه` : ''}`;
  return `${fa(Math.max(1, m))} دقیقه`;
}

/** Remove duplicates by label, keep strongest tone first. */
export function tidy(deals) {
  const order = { flash: 0, party: 1, promo: 2, info: 3 };
  const seen = new Set();
  return deals
    .filter(Boolean)
    .filter((d) => (seen.has(d.label) ? false : seen.add(d.label)))
    .sort((a, b) => order[a.tone] - order[b.tone]);
}
