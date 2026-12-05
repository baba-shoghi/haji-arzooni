# Cart comparison — paused (resume later)

Goal: read the real cart from Snappfood / Snapp Market, then price the whole basket
**per shop** (one shop = one order, with delivery fee + min order), plus an optional
two-shop split when it beats paying a second delivery fee.

## Findings so far (2026-11-30)

- **Snapp Market**: one search returns products from several vendors —
  `document_id = "<productId>-<vendorId>"`. Need a vendor-info endpoint (name, fee,
  min order); not found yet. Cart lives in `localStorage['persist:siteState'].cart`.
- **Snappfood**: search items carry `vendor.minOrder`, `vendor.delivery_fee`
  (`-1` = unknown, needs a separate lookup), `vendor.code`.
  `https://apigw.snappfood.ir/menu-read-model/vendor-details/<code>?lat&long&client=PWA…`
  → `minOrder`, `hasPackaging`, address; **no delivery fee**.
  `mobile/v2/restaurant/details/state` → `"delivery": null` without a session.
  Delivery fee source still open (probably the cart/checkout API).
- **Okala**: `nearby-exact` → `data.stores[]` has `deliveryPrice`; `opex/v4/stores/nearby`
  has `operationPrice`, `packagingPrice`, `deliveryPrice` (rial). Min order: check
  `opex/v2/stores/details?StoreId=…`.
- **Digikala Fresh**: single store; shipping fee/min order unknown.

## Plan

1. Providers return offers with a `shopKey` (`provider:storeId`) + shop meta (fee, min order).
2. Basket optimizer: for each shop, items covered + subtotal + fee; rank full-coverage shops;
   then best 2-shop split (greedy per item, add second fee) if cheaper.
3. Content script: «مقایسه‌ی این سبد» on cart pages; read items + quantities.
4. Popup: basket view listing top shops, missing items, savings vs current cart.
