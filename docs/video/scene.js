// Timeline for the demo video. The recorder (record.mjs) loads scene.html, waits for
// window.__ready, calls window.start(), and stops when window.__done is true.
// Everything on screen is real: screenshots of the live sites with the extension loaded,
// the extension's own popup UI (an iframe of popup.html), and prices captured live (real-data.js).
const $ = (id) => document.getElementById(id);
const fa = (n, d = 0) => Number(n).toLocaleString('fa-IR', { maximumFractionDigits: d, minimumFractionDigits: d });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const POP = '../../extension/popup/popup.html';
let T0 = 0;
const until = async (ms) => { const d = ms - (performance.now() - T0); if (d > 0) await sleep(d); };

// ---------- primitives ----------
function show(id) { for (const s of document.querySelectorAll('.scene')) s.classList.toggle('on', s.id === id); }
let capTimer;
function cap(html) {
  const el = $('capt');
  el.classList.remove('on');
  clearTimeout(capTimer);
  capTimer = setTimeout(() => { if (html) { el.innerHTML = html; el.classList.add('on'); } }, html ? 320 : 0);
}
const anim = (el, kf, o = {}) => el.animate(kf, { duration: 600, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'forwards', ...o }).finished;
const pop = (el, ms = 700) => anim(el, [{ opacity: 0, transform: 'translateY(28px) scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: ms });
async function countTo(el, to, ms, fmt = (v) => fa(Math.round(v)), suffix = '') {
  const t = performance.now();
  await new Promise((res) => {
    (function step() {
      const k = Math.min(1, (performance.now() - t) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      el.innerHTML = fmt(to * e) + suffix;
      k < 1 ? requestAnimationFrame(step) : res();
    })();
  });
}

// ---------- cursor ----------
const cursor = $('cursor');
let cx = 960, cy = 540;
const place = (x, y) => `translate(${x - 8}px, ${y - 4}px)`;
function cursorOn(x, y) { cx = x; cy = y; cursor.style.transform = place(x, y); cursor.style.opacity = 1; }
async function moveTo(x, y, ms = 1200) {
  const a = cursor.animate([{ transform: place(cx, cy) }, { transform: place(x, y) }], { duration: ms, easing: 'cubic-bezier(.45,.05,.2,1)', fill: 'forwards' });
  await a.finished; a.commitStyles(); a.cancel(); cx = x; cy = y;
}
function ripple(x, y) {
  const r = document.createElement('div');
  r.className = 'ripple'; r.style.left = x + 'px'; r.style.top = y + 'px';
  $('stage').append(r);
  r.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(4.2)' }], { duration: 700, easing: 'ease-out' }).finished.then(() => r.remove());
  cursor.animate([{ transform: place(cx, cy) + ' scale(1)' }, { transform: place(cx, cy) + ' scale(.82)' }, { transform: place(cx, cy) + ' scale(1)' }], { duration: 260 });
}
function pulse(x, y, times = 3) {
  const ring = document.createElement('div');
  ring.className = 'ring'; ring.style.left = x + 'px'; ring.style.top = y + 'px';
  $('stage').append(ring);
  ring.animate([{ opacity: .95, transform: 'scale(.5)' }, { opacity: 0, transform: 'scale(1.7)' }], { duration: 900, iterations: times, easing: 'ease-out' }).finished.then(() => ring.remove());
}
function tip(html, x, y) {
  const t = document.createElement('div');
  t.className = 'tip'; t.innerHTML = html; t.style.left = x + 'px'; t.style.top = y + 'px';
  $('stage').append(t);
  requestAnimationFrame(() => t.classList.add('on'));
  return () => { t.classList.remove('on'); setTimeout(() => t.remove(), 350); };
}

// ---------- popup iframes ----------
function loadPopup(panelId, frameId, query, { theme = 'dark' } = {}) {
  const panel = $(panelId), f = $(frameId);
  const scale = panel.offsetWidth / 400;
  f.style.transform = `scale(${scale})`;
  f.height = Math.ceil(panel.offsetHeight / scale);
  return new Promise((res) => {
    f.onload = () => {
      const root = f.contentDocument.documentElement;
      const set = () => { if (root.dataset.theme !== theme) root.dataset.theme = theme; };
      set(); new MutationObserver(set).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
      res({ doc: f.contentDocument, scale, left: panel.offsetLeft, top: panel.offsetTop });
    };
    f.src = POP + '?' + query;
  });
}
const rectIn = (ctx, el) => { const r = el.getBoundingClientRect(); return { x: ctx.left + (r.left + r.width / 2) * ctx.scale, y: ctx.top + (r.top + r.height / 2) * ctx.scale }; };
async function scrollBody(doc, to, ms) {
  const b = doc.scrollingElement; const from = b.scrollTop; const t = performance.now(); // embedded popup scrolls as a page
  await new Promise((res) => (function step() {
    const k = Math.min(1, (performance.now() - t) / ms); const e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    b.scrollTop = from + (to - from) * e; k < 1 ? requestAnimationFrame(step) : res();
  })());
}
async function typeInto(ta, text, per = 40) {
  for (let i = 1; i <= text.length; i++) { ta.value = text.slice(0, i); ta.dispatchEvent(new Event('input', { bubbles: true })); await sleep(text[i - 1] === '\n' ? 220 : per); }
}

// ---------- the story ----------
async function main() {
  T0 = performance.now();
  const D = window.__gcDemo;

  // S1 — hook (0–6s)
  show('s1');
  anim($('s1logo'), [{ opacity: 0, transform: 'scale(.4) rotate(-8deg)' }, { opacity: 1, transform: 'none' }], { duration: 900, easing: 'cubic-bezier(.34,1.56,.64,1)' });
  await until(900); await pop($('s1a'), 800);
  await until(2300); pop($('s1b'), 800);
  await until(3500);
  for (const c of document.querySelectorAll('#s1chips .chip')) { anim(c, [{ opacity: 0, transform: 'translateY(20px) scale(.9)' }, { opacity: 1, transform: 'none' }], { duration: 600 }); await sleep(260); }

  // S2 — the tab problem (6–12.5s)
  await until(6000); show('s2');
  anim($('s2q'), [{ opacity: 0, transform: 'translateY(-24px)' }, { opacity: 1, transform: 'none' }], { duration: 700 });
  await until(6700);
  const tabs = [...document.querySelectorAll('#s2tabs .tab')];
  for (const t of tabs) {
    anim(t, [{ opacity: 0, transform: 'translateX(120px)' }, { opacity: 1, transform: 'none' }], { duration: 650 });
    const pr = t.querySelector('.pr'); const v = +pr.dataset.v;
    countTo(pr, v, 900, (x) => fa(Math.round(x)), '<small>تومان</small>');
    await sleep(520);
  }
  cap('هر فروشگاه یه قیمت. هر کدوم یه تخفیف. <em>و ده‌تا تب باز…</em>');
  await until(11300);
  for (const t of tabs) anim(t, [{ opacity: 1 }, { opacity: 0, transform: 'scale(.94)' }], { duration: 500 });
  anim($('s2q'), [{ opacity: 1 }, { opacity: 0 }], { duration: 500 });
  cap('');

  // S3 — the in-page icon (12.5–25.5s)
  await until(12500); show('s3');
  const icon = { x: 1140 + 815 / 2, y: 40 + 52 + 515 / 2 };
  await sleep(500);
  cap('کنار هر کالا یه آیکون کوچیکِ <b>⇄</b> هست');
  cursorOn(1450, 760);
  await until(13400); await moveTo(icon.x, icon.y, 1500);
  pulse(icon.x, icon.y, 3);
  const hideTip = tip('<b>۴۷٪</b> ارزون‌تر در اسنپ‌مارکت', icon.x - 250, icon.y - 105);
  cap('فقط وقتی همون کالا جای دیگه هم هست می‌بینیش — و <b>نقطه‌ی نارنجی</b> یعنی ارزون‌تره');
  await until(16300);
  ripple(icon.x, icon.y); hideTip();
  const ref = encodeURIComponent(JSON.stringify({ size: '1 کیلوگرم', price: 225000, title: 'نارنگی', store: 'سوپر میوه فروشی گیشا' }));
  const p3 = loadPopup('s3panel', 's3f', `embedded=1&mode=grocery&q=${encodeURIComponent('نارنگی')}&ref=${ref}`);
  await sleep(250); $('s3panel').classList.add('on');
  await moveTo(1020, 930, 1200);
  cap('یه کلیک. همون نارنگی، یه جای دیگه، <b>تقریباً نصف قیمت</b>');
  await until(18300);
  $('s3stat').classList.add('on'); countTo($('s3n'), 47, 1300, (v) => fa(Math.round(v)), '<small>٪</small>');
  const c3 = await p3;
  await until(21000); await scrollBody(c3.doc, 330, 2400);
  await until(25000);

  // S4 — the list (25.5–40.5s)
  await until(25500); show('s4'); cap('');
  const p4 = loadPopup('s4panel', 's4f', 'embedded=1&mode=grocery&blank=1');
  await sleep(300); $('s4panel').classList.add('on');
  const c4 = await p4;
  c4.doc.getElementById('list').rows = 4;
  cap('یا کل <b>لیست خریدت</b> رو بنویس');
  cursorOn(1180, 900);
  await until(26500);
  const ta = c4.doc.getElementById('list');
  const ta0 = rectIn(c4, ta); await moveTo(ta0.x, ta0.y, 700);
  await typeInto(ta, '2 کیلو گوجه فرنگی\nماست پرچرب 900 گرمی\nخیار\nنارنگی');
  await sleep(400);
  const go = rectIn(c4, c4.doc.getElementById('go')); await moveTo(go.x, go.y, 700);
  ripple(go.x, go.y); c4.doc.getElementById('go').click();
  await sleep(1600);
  cap('قیمت هر کیلو، بسته‌ی کامل، حداقل خرید، ارسال، تخفیف — <b>همه با هم</b>');
  await moveTo(1080, 960, 600);
  const body = c4.doc.scrollingElement;
  await scrollBody(c4.doc, 700, 2200);
  await scrollBody(c4.doc, body.scrollHeight - body.clientHeight, 3000);
  // totals
  const tt = D.items; let sumS = 0, sumJ = 0, mixed = 0;
  for (const it of Object.values(tt)) { sumS += it.sources.snapp?.cost ?? 0; sumJ += it.sources.digikalajet?.cost ?? 0; mixed += it.sources[it.winner].cost; }
  $('s4a').textContent = fa(sumS); $('s4b').textContent = fa(sumJ);
  $('s4save').innerHTML = `هر قلم از ارزان‌ترین جا: <b style="color:#34d399">${fa(Math.min(sumS, sumJ) - mixed)} تومان</b> کمتر از خرید کل سبد از ارزان‌ترین فروشگاه`;
  $('s4stat').classList.add('on'); countTo($('s4n'), mixed, 1600);
  cap('هر قلم از <b>ارزان‌ترین</b> جا — بدون ماشین‌حساب');
  await until(42000);

  // S5 — the twist (42.5–54.5s)
  await until(42500); show('s5'); cap('');
  $('s5img').animate([{ transform: 'scale(1)' }, { transform: 'scale(1.05)' }], { duration: 12000, easing: 'linear', fill: 'forwards' });
  await sleep(500);
  cap('یه گوشی. تایمر «Techno Off» داره… <em>و عجله‌ت می‌ده</em>');
  const ic5 = { x: 1808, y: 556 };
  cursorOn(1150, 820);
  await until(44200); await moveTo(ic5.x, ic5.y, 1500);
  pulse(ic5.x, ic5.y, 3);
  const hide5 = tip('<b>۱۰٪</b> ارزون‌تر در دیجی‌کالا', ic5.x - 330, ic5.y - 95);
  await until(46700);
  ripple(ic5.x, ic5.y); hide5();
  const title = D.product.title;
  const r5 = encodeURIComponent(JSON.stringify({ source: 'technolife', title }));
  const p5 = loadPopup('s5panel', 's5f', `embedded=1&mode=products&q=${encodeURIComponent(title)}&ref=${r5}`);
  await sleep(250); $('s5panel').classList.add('on');
  await moveTo(1300, 900, 1200);
  cap('دیجی‌کالا همون گوشی، همون مدل رو <b>ارزون‌تر</b> داره');
  await until(48800);
  const dk = D.product.sources.digikala.offers[0].price, tl = D.product.sources.technolife.offers[0].price;
  $('s5stat').classList.add('on'); countTo($('s5n'), (tl - dk) / 1e6, 1500, (v) => fa(v, 2));
  await p5;
  await until(54000);

  // S6 — outro (54.5–61s)
  await until(54500); show('s6'); cap('');
  anim($('s6logo'), [{ opacity: 0, transform: 'scale(.4) rotate(8deg)' }, { opacity: 1, transform: 'none' }], { duration: 900, easing: 'cubic-bezier(.34,1.56,.64,1)' });
  await until(55200); pop($('s6a'), 800);
  await until(56000); pop($('s6b'), 800);
  await until(56800);
  for (const s of document.querySelectorAll('#s6stores span')) { anim(s, [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 500 }); await sleep(140); }
  await until(58200);
  const u = $('s6url'); u.style.opacity = 1; const url = 'github.com/baba-shoghi/haji-arzooni';
  for (let i = 1; i <= url.length; i++) { u.textContent = url.slice(0, i); await sleep(38); }
  anim($('s6fine'), [{ opacity: 0 }, { opacity: 1 }], { duration: 700 });
  await until(61000);
  window.__done = true;
}

document.fonts.ready.then(async () => {
  // warm the popup font so the first iframe doesn't flash
  await sleep(600);
  window.start = main;
  window.__ready = true;
});
