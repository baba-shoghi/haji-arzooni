// Compare icon on product cards of grocery sites without stable markup:
// Snapp Market, Okala, Digikala Jet, Digikala Supermarket.
// Cards are found structurally (a product-name text + the nearest container holding exactly
// one image and a price), so it survives class-name changes. The icon only appears when
// another platform carries the item (background "probe"); orange dot = cheaper elsewhere.
(() => {
  if (window.__gcCards || window !== window.top) return;
  window.__gcCards = true;
  const panel = globalThis.gcPanel;

  const host = location.hostname;
  const SOURCE = host.includes('digikalajet') ? 'digikalajet' : host.includes('okala') ? 'okala' : host.includes('snapp.market') ? 'snapp' : 'digikala';
  // On digikala.com only the supermarket section is groceries.
  const active = () => SOURCE !== 'digikala' || /^\/(supermarket|fresh)\b/.test(location.pathname);

  const toLatin = (s) => s.replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
  const PRICE_RE = /^\s*[\d٬,]{4,}\s*(تومان|ریال)?\s*$/;
  const NAME_RE = /[؀-ۿ]{2,}/;
  const SKIP = /^(افزودن|خرید|مشاهده|تومان|ناموجود|موجود|ارسال|تخفیف|کالابرگ|شگفت|پیشنهاد|فروش ویژه|بهترین|٪|%|\+)|مانده|باقی|رایگان|دقیقه|ساعت/;

  const isPrice = (el) => el.children.length === 0 && PRICE_RE.test(toLatin(el.textContent));
  function isName(el) {
    if (el.children.length) return false;
    const t = el.textContent.trim();
    return t.length >= 6 && t.length <= 140 && NAME_RE.test(t) && !SKIP.test(t) && !PRICE_RE.test(toLatin(t));
  }

  /**
   * Nearest ancestor of `nameEl` that is a single product card: the first container holding an
   * image and a price. A card has at most ~3 prices (before / after / per unit); more = a list.
   */
  function cardOf(nameEl) {
    let n = nameEl.parentElement;
    for (let i = 0; i < 7 && n && n !== document.body; i++, n = n.parentElement) {
      if (!n.querySelector('img')) continue;
      const prices = [...n.querySelectorAll('span, p, div, b, strong')].filter(isPrice).length;
      if (prices === 0) continue;
      return prices <= 3 ? n : null;
    }
    return null;
  }

  function lowestPrice(card) {
    const vals = [...card.querySelectorAll('span, p, div, b, strong')]
      .filter(isPrice)
      .map((e) => parseInt(toLatin(e.textContent).replace(/[^\d]/g, ''), 10))
      .filter((v) => v > 0);
    return vals.length ? Math.min(...vals) : null;
  }

  function scan() {
    if (!active()) return;
    for (const el of document.querySelectorAll('h2, h3, h4, p, span, div')) {
      if (el.dataset.gcName || !isName(el)) continue;
      el.dataset.gcName = '1';
      const card = cardOf(el);
      if (!card || card.dataset.gc) continue;
      // The product name is the longest name-like text in the card (not the badge / shop name).
      const name = [...card.querySelectorAll('h2, h3, h4, p, span, div')]
        .filter(isName)
        .map((e) => e.textContent.trim())
        .sort((a, b) => b.length - a.length)[0] || card.querySelector('img[alt]')?.alt?.trim(); // image-only cards
      if (!name || name.length < 8) continue;
      card.dataset.gc = 'pending';
      panel.whenVisible(card, async () => {
        const price = lowestPrice(card);
        const ref = price ? { price, size: '', title: name, source: SOURCE } : { source: SOURCE };
        const res = await panel.probe({ mode: 'grocery', q: name, ref });
        card.dataset.gc = res.available ? 'yes' : 'no';
        if (!res.available || !card.isConnected) return;
        if (getComputedStyle(card).position === 'static') card.style.position = 'relative';
        card.append(panel.iconButton(res, () => panel.open({ mode: 'grocery', q: name, ref }), 'gc-on-card'));
      });
    }
  }

  let scheduled = false;
  panel.pageSettled.then(() => {
    new MutationObserver(() => {
      if (scheduled) return;
      scheduled = true;
      setTimeout(() => {
        scheduled = false;
        scan();
      }, 400);
    }).observe(document.body, { childList: true, subtree: true });
    scan();
  });
})();
