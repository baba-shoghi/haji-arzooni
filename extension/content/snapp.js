// Grocery sites: snapp.market (also embedded in snappfood.ir's supermarket) and snappfood.ir.
// 1) Shares the address picked in Snapp Market with the extension.
// 2) Floating «مقایسه قیمت» button; on Snappfood also per-product buttons (menu cards, product page).
(() => {
  if (window.__groceryCompare) return;
  window.__groceryCompare = true;
  const panel = globalThis.gcPanel;

  // ---- location from Snapp Market ----
  const SNAPP_DEFAULT = '35.773643,51.418311'; // placeholder before an address is chosen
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

  const isSnappfood = location.hostname.endsWith('snappfood.ir');

  // ---- floating button (top frame only) ----
  panel.mountFab(() => {
    const pdp = isSnappfood ? pdpProduct() : null;
    panel.open({ mode: 'grocery', q: pdp?.name, ref: pdp?.ref });
  }, { bottomNav: isSnappfood ? 'footer[data-footer]' : undefined });
  if (!isSnappfood || window !== window.top) return;

  // ---- Snappfood: read name / size / price from the page ----
  const toLatin = (s) => s.replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
  const PRICE_RE = /^[\d٬,\s]{4,}$/;
  const SIZE_RE = /(\d|کیلو|گرم|لیتر|عدد|بسته)/;

  /** First (size, price) pair among the text leaves of `root`, in document order. */
  function firstOffer(root, stopAt) {
    let size = '';
    for (const el of root.querySelectorAll('p, span')) {
      if (stopAt && stopAt.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) break;
      if (el.children.length || el.closest('[data-testid="AddProductButton"]') || el.closest('.gc-icon-btn, .gc-fab')) continue;
      const t = toLatin(el.textContent.trim());
      if (PRICE_RE.test(t)) {
        const price = parseInt(t.replace(/[^\d]/g, ''), 10);
        if (price > 0) return { size, price };
      } else if (SIZE_RE.test(t) && t.length < 40) size = t;
    }
    return null;
  }
  const vendorName = () => document.querySelector('h1')?.textContent.trim() || document.title.replace(/خرید از | با بهترین.*$/g, '').trim();

  // Product page: /…/product/<name>-pp:<id>/
  function pdpProduct() {
    const m = decodeURIComponent(location.pathname).match(/\/product\/(.+?)-pp:\d+/);
    if (!m) return null;
    const name = m[1].replace(/[-_]+/g, ' ').trim();
    const reviews = [...document.querySelectorAll('h2')].find((h) => h.textContent.includes('نظر'));
    const offer = firstOffer(document.body, reviews);
    return { name, ref: offer && { ...offer, title: name, store: 'همین فروشگاه' } };
  }

  // Menu cards: probe each card once it scrolls into view; add the icon only if other stores have it.
  function addCardButtons() {
    for (const card of document.querySelectorAll('[data-testid^="ProductCard-p:"], [data-testid^="ProductCarouselCard-p:"]')) {
      if (card.dataset.gc) continue;
      const name = card.querySelector('h3')?.textContent.trim();
      if (!name) continue;
      card.dataset.gc = 'pending';
      panel.whenVisible(card, async () => {
        const offer = firstOffer(card);
        const ref = offer && { ...offer, title: name, store: vendorName() };
        const res = await panel.probe({ mode: 'grocery', q: name, ref });
        card.dataset.gc = res.available ? 'yes' : 'no';
        if (!res.available || !card.isConnected) return;
        if (getComputedStyle(card).position === 'static') card.style.position = 'relative';
        card.append(panel.iconButton(res, () => panel.open({ mode: 'grocery', q: name, ref }), 'gc-on-card'));
      });
    }
  }

  // Product page: an icon next to each size row's «افزودن», only if other stores have it.
  let pdpProbe = null; // { name, promise }
  function addPdpButtons(pdp) {
    const adds = [...document.querySelectorAll('[data-testid="AddProductButton"]')].filter(
      (b) => !b.dataset.gc && !b.closest('[data-testid^="ProductCard-p:"], [data-testid^="ProductCarouselCard-p:"]'),
    );
    if (!adds.length) return;
    if (pdpProbe?.name !== pdp.name) pdpProbe = { name: pdp.name, promise: panel.probe({ mode: 'grocery', q: pdp.name, ref: pdp.ref && { ...pdp.ref, store: vendorName() } }) };
    for (const add of adds) {
      add.dataset.gc = 'pending';
      let row = add.parentElement;
      let offer = null;
      for (let i = 0; i < 6 && row; i++, row = row.parentElement) {
        offer = firstOffer(row);
        if (offer?.size) break;
      }
      const ref = offer && { ...offer, title: pdp.name, store: vendorName() };
      pdpProbe.promise.then((res) => {
        add.dataset.gc = res.available ? 'yes' : 'no';
        if (!res.available || !add.isConnected) return;
        const anchor = add.parentElement?.parentElement ?? add; // wrapper around «افزودن»
        anchor.parentElement.insertBefore(panel.iconButton(res, () => panel.open({ mode: 'grocery', q: pdp.name, ref }), 'gc-inline'), anchor);
      });
    }
  }

  // The menu is a virtualized list → re-scan as cards mount; relabel the FAB on product pages.
  function refresh() {
    addCardButtons();
    const pdp = pdpProduct();
    if (pdp) addPdpButtons(pdp);
    panel.setFabLabel(pdp ? `مقایسه «${pdp.name}»` : 'مقایسه قیمت');
  }
  let scheduled = false;
  panel.pageSettled.then(() => {
    new MutationObserver(() => {
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(() => {
        scheduled = false;
        refresh();
      });
    }).observe(document.body, { childList: true, subtree: true });
    refresh();
  });
})();
