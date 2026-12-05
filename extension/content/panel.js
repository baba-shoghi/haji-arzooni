// Shared in-page UI: floating button + slide-up compare panel (iframe of popup.html).
// Loaded before the site-specific content script; exposes globalThis.gcPanel.
(() => {
  if (globalThis.gcPanel) return;

  const BAG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path stroke-linecap="round" stroke-linejoin="round" d="M15.75 10.5V6a3.75 3.75 0 10-7.5 0v4.5m11.356-1.993l1.263 12c.07.665-.45 1.243-1.119 1.243H4.25a1.125 1.125 0 01-1.12-1.243l1.264-12A1.125 1.125 0 015.513 7.5h12.974c.576 0 1.059.435 1.119 1.007z"/></svg>';

  let panel = null;
  let fab = null;
  let fabLabel = null;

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
    document.body.append(panel);
    requestAnimationFrame(() => requestAnimationFrame(() => panel?.classList.add('gc-open')));
  }

  // The panel's own close button posts this.
  window.addEventListener('message', (e) => {
    if (e.data?.type === 'gc-close' && panel && e.source === panel.querySelector('iframe')?.contentWindow) close();
  });
  document.addEventListener('keydown', (e) => e.key === 'Escape' && close());

  /** Floating button; onClick decides what to open. */
  function mountFab(onClick) {
    if (fab || window !== window.top) return;
    fab = document.createElement('button');
    fab.type = 'button';
    fab.className = 'gc-fab';
    fab.innerHTML = `<span class="gc-ping"><span></span><span></span></span>${BAG}<span class="gc-fab-label">مقایسه قیمت</span>`;
    fabLabel = fab.querySelector('.gc-fab-label');
    fab.addEventListener('click', () => (panel ? close() : onClick()));
    document.body.append(fab);
  }
  function setFabLabel(text) {
    if (fabLabel && fabLabel.textContent !== text) fabLabel.textContent = text;
  }

  globalThis.gcPanel = { open, close, mountFab, setFabLabel, isOpen: () => !!panel };
})();
