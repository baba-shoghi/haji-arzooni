// Turn an offer into the best link to that exact product in its own shop.
// Snappfood search gives only a variation id; the product page needs the product id from the
// shop's menu (see snappfood-menu.js). Usually already resolved during validation.
import { menuIndex, productUrl } from './snappfood-menu.js';

/** Final URL for an offer; falls back to offer.url (e.g. the shop's menu). */
export async function resolveOfferUrl(offer, ctx) {
  try {
    if (offer.open?.kind === 'snappfood') {
      const v = (await menuIndex(offer.open.vendor, ctx))?.get(String(offer.open.variation));
      if (v) return productUrl(offer.open.vendor, v.productId);
    }
  } catch {
    /* fall back */
  }
  return offer.url;
}
