// General-merchandise product pages: digikala.com/product/dkp-…, technolife.com/product-…
// Adds «مقایسه قیمت در سایت‌های دیگر» under the product title + a floating button.
// Not loaded on grocery sites (Snappfood, Okala, Snapp Market) — see manifest.json.
(() => {
  if (window.__productCompare || window !== window.top) return;
  window.__productCompare = true;
  const panel = globalThis.gcPanel;

  const SITE = location.hostname.includes('technolife') ? 'technolife' : 'digikala';

  function isProductPage() {
    const p = location.pathname;
    if (SITE === 'digikala') return /^\/product\/dkp-\d+/.test(p) && !/سوپرمارکت|fresh/i.test(document.querySelector('nav, [class*="breadcrumb"]')?.textContent ?? '');
    return /^\/product-\d+/.test(p); // technolife
  }
  const productTitle = () => document.querySelector('h1')?.textContent.trim() || '';

  function openCompare() {
    const title = isProductPage() ? productTitle() : '';
    panel.open({ mode: 'products', q: title || undefined, ref: title ? { source: SITE, title } : undefined });
  }

  panel.mountFab(openCompare);

  // Icon under the product title — only when the same model is sold on the other site.
  function addTitleButton() {
    if (!isProductPage()) return;
    const h1 = document.querySelector('h1');
    const title = productTitle();
    if (!h1 || !title || h1.dataset.gc === title) return;
    h1.dataset.gc = title;
    h1.parentElement?.querySelector(':scope > .gc-icon-btn')?.remove();
    panel.probe({ mode: 'products', q: title, ref: { source: SITE, title } }).then((res) => {
      if (!res.available || !h1.isConnected || h1.dataset.gc !== title) return;
      h1.insertAdjacentElement('afterend', panel.iconButton(res, openCompare, 'gc-title'));
    });
  }

  // SPA navigation: re-check as the page changes.
  let scheduled = false;
  panel.pageSettled.then(() => new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      addTitleButton();
      panel.setFabLabel(isProductPage() ? 'مقایسه قیمت این کالا' : 'مقایسه قیمت');
    });
  }).observe(document.body, { childList: true, subtree: true }));
  panel.pageSettled.then(addTitleButton);
})();
