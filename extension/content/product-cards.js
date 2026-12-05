// Digital-price shortcuts on Digikala and SnappShop catalog cards.
(() => {
  if (window !== window.top || globalThis.gcProductCards) return;
  globalThis.gcProductCards = true;

  const panel = globalThis.gcPanel;
  const source = /(^|\.)snappshop\.ir$/.test(location.hostname) ? 'snappshop' : 'digikala';
  const isSnappShop = source === 'snappshop';
  const catalogPath = isSnappShop
    ? /^\/(?:search|category|product-list)(?:\/|$)/
    : /^\/(?:search|main|product-list|personalized-category)(?:\/|$)/;
  const productPrefix = isSnappShop ? '/product/snp-' : '/product/dkp-';
  const productPath = isSnappShop ? /^\/product\/snp-\d+(?:\/|$)/ : /^\/product\/dkp-\d+(?:\/|$)/;
  const badges = new Map();
  let nextAnchor = 0;
  let scheduled = false;

  function cardTitle(link) {
    const image = link.querySelector('img');
    if (!image) return '';
    const label = link.querySelector('h2, h3, h4, [itemprop="name"]')?.textContent ||
      link.getAttribute('aria-label') || link.getAttribute('title') || image.alt;
    return (label ?? '').replace(/^خرید\s+قسطی\s+/, '').replace(/\s+/g, ' ').trim();
  }

  function scan() {
    scheduled = false;
    const current = new Set();
    const isGrocery = !isSnappShop && /^\/search\/category-(?:food-beverage|supermarket|fresh)(?:[-/]|$)/.test(location.pathname);
    if (catalogPath.test(location.pathname) && !isGrocery) {
      for (const link of document.querySelectorAll(`a[href*="${productPrefix}"]`)) {
        if (link.origin !== location.origin || !productPath.test(link.pathname)) continue;
        const title = cardTitle(link);
        if (title.length < 6) continue;

        current.add(link);
        const existing = badges.get(link);
        if (existing?.isConnected && existing.previousElementSibling === link) {
          if (existing.getAttribute('aria-label') !== `مقایسه قیمت ${title}`) {
            existing.setAttribute('aria-label', `مقایسه قیمت ${title}`);
          }
          continue;
        }
        existing?.remove();

        // A separate button keeps the store's product link usable with keyboard and mouse.
        const anchor = `--gc-product-${++nextAnchor}`;
        link.style.setProperty('anchor-name', anchor);
        const badge = panel.iconButton(null, () => {
          const currentTitle = cardTitle(link);
          if (currentTitle) panel.open({ mode: 'products', q: currentTitle, ref: { source, title: currentTitle } });
        }, 'gc-product-card-badge');
        badge.style.setProperty('position-anchor', anchor);
        badge.setAttribute('aria-label', `مقایسه قیمت ${title}`);
        link.after(badge);
        badges.set(link, badge);
      }
    }

    for (const [link, badge] of badges) {
      if (current.has(link)) continue;
      badge.remove();
      link.style.removeProperty('anchor-name');
      badges.delete(link);
    }
  }

  function scheduleScan() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(scan);
  }

  panel.pageSettled.then(() => {
    new MutationObserver(scheduleScan).observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['href', 'alt', 'title', 'aria-label'],
    });
    window.addEventListener('popstate', scheduleScan);
    scan();
  });
})();
