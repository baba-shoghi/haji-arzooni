// General-merchandise product pages: digikala.com/product/dkp-…, technolife.com/product-…
// Adds «مقایسه قیمت در سایت‌های دیگر» under the product title + a floating button.
// Not loaded on grocery sites (Snappfood, Okala, Snapp Market) — see manifest.json.
(() => {
  if (window.__productCompare || window !== window.top) return;
  window.__productCompare = true;
  const panel = globalThis.gcPanel;

  const SITE = location.hostname.includes('technolife') ? 'technolife' : location.hostname.includes('snappshop') ? 'snappshop' : 'digikala';
  const SCALE =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path stroke-linecap="round" stroke-linejoin="round" d="M12 3v17.25m0 0c-1.472 0-2.882.265-4.185.75M12 20.25c1.472 0 2.882.265 4.185.75M18.75 4.97A48.416 48.416 0 0012 4.5c-2.291 0-4.545.16-6.75.47m13.5 0c1.01.143 2.01.317 3 .52m-3-.52l2.62 10.726c.122.499-.106 1.028-.589 1.202a5.988 5.988 0 01-2.031.352 5.988 5.988 0 01-2.031-.352c-.483-.174-.711-.703-.59-1.202L18.75 4.971zm-16.5.52c.99-.203 1.99-.377 3-.52m0 0l2.62 10.726c.122.499-.106 1.028-.589 1.202a5.989 5.989 0 01-2.031.352 5.989 5.989 0 01-2.031-.352c-.483-.174-.711-.703-.59-1.202L5.25 4.971z"/></svg>';

  function isProductPage() {
    const p = location.pathname;
    if (SITE === 'digikala') return /^\/product\/dkp-\d+/.test(p) && !/سوپرمارکت|fresh/i.test(document.querySelector('nav, [class*="breadcrumb"]')?.textContent ?? '');
    if (SITE === 'technolife') return /^\/product-\d+/.test(p);
    return /\/product\//.test(p);
  }
  const productTitle = () => document.querySelector('h1')?.textContent.trim() || '';

  function openCompare() {
    const title = isProductPage() ? productTitle() : '';
    panel.open({ mode: 'products', q: title || undefined, ref: title ? { source: SITE, title } : undefined });
  }

  panel.mountFab(openCompare);

  function addTitleButton() {
    if (!isProductPage()) return;
    const h1 = document.querySelector('h1');
    if (!h1 || h1.dataset.gc) return;
    h1.dataset.gc = '1';
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'gc-inline-btn gc-title-btn';
    b.innerHTML = `${SCALE}<span>مقایسه قیمت در سایت‌های دیگر</span>`;
    b.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openCompare();
    });
    h1.insertAdjacentElement('afterend', b);
  }

  // SPA navigation: re-check as the page changes.
  let scheduled = false;
  new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      addTitleButton();
      panel.setFabLabel(isProductPage() ? 'مقایسه قیمت این کالا' : 'مقایسه قیمت');
    });
  }).observe(document.body, { childList: true, subtree: true });
  addTitleButton();
})();
