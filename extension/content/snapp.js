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
  btn.addEventListener('click', () => {
    if (panel) {
      panel.remove();
      panel = null;
      return;
    }
    panel = document.createElement('div');
    panel.className = 'gc-panel';
    const close = document.createElement('button');
    close.className = 'gc-close';
    close.type = 'button';
    close.textContent = '×';
    close.setAttribute('aria-label', 'بستن');
    close.addEventListener('click', () => btn.click());
    const frame = document.createElement('iframe');
    frame.src = chrome.runtime.getURL('popup/popup.html') + '?embedded=1';
    frame.title = 'مقایسه قیمت';
    panel.append(close, frame);
    document.body.append(panel);
  });

  document.body.append(btn);
})();
