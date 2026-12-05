// Digikala price → deal badges (same shape for main search and Fresh/supermarket).
// price: { badge: { title }, is_incredible, is_lightening_deal, is_promotion, discount_percent, timer (seconds left) }
import { deal, discountDeal, tidy } from './deals.js';

export function digikalaDeals(price, now = Date.now()) {
  if (!price) return [];
  const endsAt = price.timer > 0 ? now + price.timer * 1000 : undefined;
  const badge = price.badge?.title?.trim();
  const flash = price.is_incredible || price.is_lightening_deal;
  return tidy([
    flash ? deal(badge || (price.is_lightening_deal ? 'فروش فوری' : 'شگفت‌انگیز'), 'flash', endsAt) : badge ? deal(badge, 'promo', endsAt) : null,
    discountDeal(price.discount_percent ?? 0),
  ]);
}
