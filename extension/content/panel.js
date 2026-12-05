// Shared in-page UI: floating button + slide-up compare panel (iframe of popup.html).
// Loaded before the site-specific content script; exposes globalThis.gcPanel.
(() => {
  if (globalThis.gcPanel) return;

  const BAG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path stroke-linecap="round" stroke-linejoin="round" d="M15.75 10.5V6a3.75 3.75 0 10-7.5 0v4.5m11.356-1.993l1.263 12c.07.665-.45 1.243-1.119 1.243H4.25a1.125 1.125 0 01-1.12-1.243l1.264-12A1.125 1.125 0 015.513 7.5h12.974c.576 0 1.059.435 1.119 1.007z"/></svg>';

  let panel = null;
  let fab = null;

  // Our UI lives in its own host on <html>, never inside <body>: sites built with React/Next
  // (Snappfood, Okala…) hydrate <body>, and extra nodes there before hydration finished
  // left Snappfood's menu stuck on its loading spinner.
  let host = null;
  function uiHost() {
    if (!host || !host.isConnected) {
      host = document.createElement('gc-root');
      host.style.all = 'initial';
      document.documentElement.append(host);
    }
    return host;
  }
  /** Resolve once the page has loaded and gone idle (after the site's own hydration). */
  const pageSettled = new Promise((resolve) => {
    const go = () => setTimeout(() => (window.requestIdleCallback ?? setTimeout)(() => resolve(), { timeout: 2000 }), 800);
    if (document.readyState === 'complete') go();
    else window.addEventListener('load', go, { once: true });
  });

  function close() {
    if (!panel) return;
    const p = panel;
    panel = null;
    p.classList.remove('gc-open');
    setTimeout(() => p.remove(), 250);
  }

  /** Open the panel. opts: { q, ref, mode: 'grocery' | 'products' } */
  function open(opts = {}) {
    if (panel) panel.remove();
    panel = document.createElement('div');
    panel.className = 'gc-panel';
    const params = new URLSearchParams({ embedded: '1' });
    if (opts.mode) params.set('mode', opts.mode);
    if (opts.q) params.set('q', opts.q);
    if (opts.ref) params.set('ref', JSON.stringify(opts.ref));
    const frame = document.createElement('iframe');
    frame.src = chrome.runtime.getURL('popup/popup.html') + '?' + params;
    frame.title = 'مقایسه قیمت';
    panel.append(frame);
    uiHost().append(panel);
    requestAnimationFrame(() => requestAnimationFrame(() => panel?.classList.add('gc-open')));
  }

  // The panel's own close button posts this.
  window.addEventListener('message', (e) => {
    if (e.data?.type === 'gc-close' && panel && e.source === panel.querySelector('iframe')?.contentWindow) close();
  });
  document.addEventListener('keydown', (e) => e.key === 'Escape' && close());

  function keepAboveNav(selector, root) {
    let nav;
    let scheduled = false;
    const sizes = new ResizeObserver(schedule);

    function update() {
      scheduled = false;
      const current = document.querySelector(selector);
      if (current !== nav) {
        sizes.disconnect();
        nav = current;
        if (nav) sizes.observe(nav);
      }

      const rect = nav?.getBoundingClientRect();
      const position = nav && getComputedStyle(nav).position;
      const docked = ['fixed', 'sticky'].includes(position) && rect.width > 0 &&
        rect.height > 0 && rect.bottom >= innerHeight - 1 && rect.top < innerHeight;
      const offset = docked ? `${Math.ceil(innerHeight - rect.top)}px` : '0px';
      if (root.style.getPropertyValue('--gc-bottom-nav') !== offset) root.style.setProperty('--gc-bottom-nav', offset);
    }

    function schedule() {
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(update);
    }

    new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
    window.addEventListener('resize', schedule);
    update();
  }

  /** Floating button; onClick decides what to open. */
  async function mountFab(onClick, { bottomNav } = {}) {
    if (fab || window !== window.top) return;
    fab = true; // reserve
    await pageSettled;
    fab = document.createElement('button');
    fab.type = 'button';
    fab.className = 'gc-fab';
    fab.innerHTML = BAG;
    fab.firstElementChild.setAttribute('aria-hidden', 'true');
    setFabLabel('مقایسه قیمت');
    fab.addEventListener('click', () => (panel ? close() : onClick()));
    const root = uiHost();
    root.append(fab);
    if (bottomNav) keepAboveNav(bottomNav, root);
  }

  function setFabLabel(text) {
    if (!fab || fab === true || fab.title === text) return;
    fab.title = text;
    fab.setAttribute('aria-label', text);
  }

  // ---- availability probe: only show compare buttons where other stores have the item ----
  const queue = [];
  let running = 0;
  const MAX_PARALLEL = 3;
  function pump() {
    while (running < MAX_PARALLEL && queue.length) {
      const { msg, resolve } = queue.shift();
      running++;
      chrome.runtime
        .sendMessage({ type: 'probe', ...msg })
        .then((r) => resolve(r?.ok ? r : { available: false }))
        .catch(() => resolve({ available: false }))
        .finally(() => {
          running--;
          pump();
        });
    }
  }
  /** Ask the background whether `msg.q` is sold elsewhere. Resolves { available, cheaper? }. */
  function probe(msg) {
    return new Promise((resolve) => {
      queue.push({ msg, resolve });
      pump();
    });
  }
  /** Run `fn` once when `el` first scrolls near the viewport. */
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        io.unobserve(e.target);
        e.target.__gcVisible?.();
      }
    },
    { rootMargin: '200px' },
  );
  function whenVisible(el, fn) {
    el.__gcVisible = fn;
    io.observe(el);
  }

  const COMPARE_ICON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path stroke-linecap="round" stroke-linejoin="round" d="M7.5 21L3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5"/></svg>';
  const STORE_FA = { snapp: 'اسنپ‌مارکت', snappfood: 'اسنپ‌فود', okala: 'اکالا', digikala: 'دیجی‌کالا', digikalajet: 'دیجی‌کالا جت', technolife: 'تکنولایف' };

  /** Minimal round icon button; orange dot + tooltip when it's cheaper elsewhere. */
  function iconButton(probeResult, onClick, extraClass = '') {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'gc-icon-btn ' + extraClass;
    b.innerHTML = COMPARE_ICON;
    const c = probeResult?.cheaper;
    if (c) {
      b.classList.add('gc-cheaper');
      b.title = `${c.pct.toLocaleString('fa-IR')}٪ ارزون‌تر در ${STORE_FA[c.store] ?? c.store}${c.shop ? ` (${c.shop})` : ''} — مقایسه`;
    } else b.title = 'مقایسه قیمت با فروشگاه‌های دیگر';
    b.setAttribute('aria-label', b.title);
    b.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      onClick();
    });
    return b;
  }

  globalThis.gcPanel = { open, close, mountFab, setFabLabel, isOpen: () => !!panel, probe, whenVisible, iconButton, pageSettled };
})();
