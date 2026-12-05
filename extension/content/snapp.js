// Runs on snapp.market (also when it's embedded inside snappfood.ir's supermarket section).
// 1) Shares the address the user picked in Snapp Market with the extension.
// 2) Adds a floating "مقایسه قیمت" button that opens the compare panel in-page.
(() => {
  if (window.__groceryCompare) return;
  window.__groceryCompare = true;

  // Snapp Market's placeholder coordinate before any address is chosen.
  const SNAPP_DEFAULT = '35.773643,51.418311';
  let lastSent = '';

  function readSnappLocation() {
    try {
      const top = JSON.parse(localStorage.getItem('persist:siteState') ?? '{}');
      let user = top.user;
      for (let i = 0; i < 2 && typeof user === 'string'; i++) user = JSON.parse(user);
      const a = user?.activeAddress;
      if (a && isFinite(a.latitude) && isFinite(a.longitude)) return { lat: +a.latitude, lng: +a.longitude };
      const c = user?.activeCoordinates;
      if (c && isFinite(c.latitude) && `${c.latitude},${c.longitude}` !== SNAPP_DEFAULT) return { lat: +c.latitude, lng: +c.longitude };
    } catch {
      /* storage format changed — ignore */
    }
    return null;
  }

  function syncLocation() {
    const loc = readSnappLocation();
    if (!loc) return;
    const key = `${loc.lat},${loc.lng}`;
    if (key === lastSent) return;
    lastSent = key;
    chrome.runtime.sendMessage({ type: 'setLocation', ...loc, source: 'snapp' }).catch(() => {});
  }
  syncLocation();
  setInterval(syncLocation, 10000);

  // ---- floating button + panel (top frame only, so Snapp Market embedded in Snappfood shows one) ----
  if (window !== window.top) return;
  const btn = document.createElement('button');
  btn.className = 'gc-fab';
  btn.type = 'button';
  btn.textContent = 'مقایسه قیمت';
  btn.title = 'مقایسه با اکالا و دیجی‌کالا';

  let panel = null;
  function closePanel() {
    panel?.remove();
    panel = null;
  }
  /** Open the compare panel; with `q` it runs the comparison right away. `ref` = this shop's offer. */
  function openPanel(q, ref) {
    closePanel();
    panel = document.createElement('div');
    panel.className = 'gc-panel';
    const close = document.createElement('button');
    close.className = 'gc-close';
    close.type = 'button';
    close.textContent = '×';
    close.setAttribute('aria-label', 'بستن');
    close.addEventListener('click', closePanel);
    const params = new URLSearchParams({ embedded: '1' });
    if (q) params.set('q', q);
    if (ref) params.set('ref', JSON.stringify(ref));
    const frame = document.createElement('iframe');
    frame.src = chrome.runtime.getURL('popup/popup.html') + '?' + params;
    frame.title = 'مقایسه قیمت';
    panel.append(close, frame);
    document.body.append(panel);
  }

  btn.addEventListener('click', () => {
    if (panel) return closePanel();
    const pdp = location.hostname.endsWith('snappfood.ir') ? pdpProduct() : null;
    openPanel(pdp?.name, pdp?.ref);
  });
  document.body.append(btn);

  // ---- Snappfood: per-product compare buttons (menu cards) + product page ----
  if (!location.hostname.endsWith('snappfood.ir')) return;

  const toLatin = (s) => s.replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
  const PRICE_RE = /^[\d٬,\s]{4,}$/;
  const SIZE_RE = /(\d|کیلو|گرم|لیتر|عدد|بسته)/;

  /** First (size, price) pair among the text leaves of `root`, in document order. */
  function firstOffer(root, stopAt) {
    let size = '';
    for (const el of root.querySelectorAll('p, span')) {
      if (stopAt && stopAt.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) break;
      if (el.children.length || el.closest('[data-testid="AddProductButton"]')) continue;
      const t = toLatin(el.textContent.trim());
      if (PRICE_RE.test(t)) {
        const price = parseInt(t.replace(/[^\d]/g, ''), 10);
        if (price > 0) return { size, price };
      } else if (SIZE_RE.test(t) && t.length < 40) size = t;
    }
    return null;
  }

  function vendorName() {
    return document.querySelector('h1')?.textContent.trim() || document.title.replace(/خرید از | با بهترین.*$/g, '').trim();
  }

  // Product page: /…/product/<name>-pp:<id>/
  function pdpProduct() {
    const m = decodeURIComponent(location.pathname).match(/\/product\/(.+?)-pp:\d+/);
    if (!m) return null;
    const name = m[1].replace(/[-_]+/g, ' ').trim();
    const reviews = [...document.querySelectorAll('h2')].find((h) => h.textContent.includes('نظر'));
    const offer = firstOffer(document.body, reviews);
    return { name, ref: offer && { ...offer, title: name, store: 'همین فروشگاه' } };
  }

  function addCardButtons() {
    for (const card of document.querySelectorAll('[data-testid^="ProductCard-p:"], [data-testid^="ProductCarouselCard-p:"]')) {
      if (card.dataset.gc) continue;
      const name = card.querySelector('h3')?.textContent.trim();
      if (!name) continue;
      card.dataset.gc = '1';
      if (getComputedStyle(card).position === 'static') card.style.position = 'relative';
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'gc-card-btn';
      b.textContent = 'مقایسه';
      b.title = `مقایسه قیمت «${name}» در فروشگاه‌های دیگر`;
      b.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation(); // don't open the product page underneath
        const offer = firstOffer(card);
        openPanel(name, offer && { ...offer, title: name, store: vendorName() });
      });
      card.append(b);
    }
  }

  // Product page: a «مقایسه» pill next to each size row's «افزودن» (that row's size & price as ref).
  function addPdpButtons(pdp) {
    const adds = [...document.querySelectorAll('[data-testid="AddProductButton"]')].filter(
      (b) => !b.dataset.gc && !b.closest('[data-testid^="ProductCard-p:"], [data-testid^="ProductCarouselCard-p:"]'),
    );
    for (const add of adds) {
      add.dataset.gc = '1';
      // Walk up to the row that holds this variant's size + price.
      let row = add.parentElement;
      let offer = null;
      for (let i = 0; i < 6 && row; i++, row = row.parentElement) {
        offer = firstOffer(row);
        if (offer?.size) break;
      }
      const anchor = add.parentElement?.parentElement ?? add; // wrapper around «افزودن»
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'gc-inline-btn';
      b.textContent = 'مقایسه';
      b.title = `مقایسه قیمت «${pdp.name}» در فروشگاه‌های دیگر`;
      b.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openPanel(pdp.name, offer && { ...offer, title: pdp.name, store: vendorName() });
      });
      anchor.parentElement.insertBefore(b, anchor);
    }
  }

  // The menu is a virtualized list → re-scan as cards mount. Also relabel the FAB on product pages.
  let scheduled = false;
  new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      refresh();
    });
  }).observe(document.body, { childList: true, subtree: true });

  function refresh() {
    addCardButtons();
    const pdp = pdpProduct();
    if (pdp) addPdpButtons(pdp);
    const label = pdp ? `مقایسه «${pdp.name}»` : 'مقایسه قیمت';
    if (btn.textContent !== label) btn.textContent = label;
  }
  refresh();
})();
