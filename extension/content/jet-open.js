// digikalajet.com: product details open as a modal with no URL of their own. Our links go to
// the shop's search for the exact title with ?gc_pdp=1 — click the matching card to open it.
(() => {
  const params = new URLSearchParams(location.search);
  if (window !== window.top || params.get('gc_pdp') !== '1') return;
  const want = (params.get('q') ?? '').replace(/\s+/g, ' ').trim();
  if (!want) return;
  const norm = (s) => s.replace(/\s+/g, ' ').trim();
  let tries = 0;
  const timer = setInterval(() => {
    tries++;
    // Produce cards show name and size separately («خیار درختی سالادی» + «یک کیلوگرم»), while the
    // API title joins them — so take the longest card name that the wanted title starts with.
    const hit = [...document.querySelectorAll('p, h2, h3, span')]
      .filter((e) => e.children.length === 0)
      .map((e) => ({ e, t: norm(e.textContent) }))
      .filter(({ t }) => t.length >= 4 && (t === want || want.startsWith(t + ' ')))
      .sort((a, b) => b.t.length - a.t.length)[0]?.e;
    if (hit || tries > 40) clearInterval(timer);
    if (!hit) return;
    hit.click();
    // Drop the marker so a reload / back doesn't re-open it.
    params.delete('gc_pdp');
    history.replaceState(history.state, '', `${location.pathname}?${params}`);
  }, 250);
})();
