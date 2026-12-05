// Link check in a real Chrome with the extension loaded: run real comparisons inside the
// extension, open every shop's "مشاهده و خرید" link, and verify the page shows that product.
// Usage: node scripts/links-e2e.mjs            (Okala is skipped without a login token)
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const EXT = process.env.EXT ?? path.resolve(new URL('../extension', import.meta.url).pathname);
const GROCERY = (process.env.QUERIES ?? 'ماست پرچرب,خیار,نارنگی').split(',');
const PRODUCT = process.env.PRODUCT ?? 'گوشی موبایل سامسونگ مدل Galaxy A55 دو سیم کارت ظرفیت 256 گیگابایت و رم 8 گیگابایت';
const PORT = 9300 + Math.floor(Math.random() * 600);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = mkdtempSync(path.join(process.env.TMPDIR ?? tmpdir(), 'gc-e2e-'));
const chrome = spawn(CHROME, [`--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--enable-unsafe-extension-debugging', '--no-first-run', '--no-default-browser-check', '--headless=new', '--window-size=1280,900', 'about:blank'], { stdio: 'ignore' });

let ws;
for (let i = 0; i < 50 && !ws; i++) {
  try {
    ws = new WebSocket((await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json()).webSocketDebuggerUrl);
  } catch {
    await sleep(200);
  }
}
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0;
const pending = new Map();
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) (pending.get(m.id)(m), pending.delete(m.id));
});
const send = (method, params = {}, sessionId) => {
  const id = ++seq;
  ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  return new Promise((r) => pending.set(id, r));
};
const evalIn = async (expr, sessionId) => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
  return r.result?.result?.value ?? { error: r.result?.exceptionDetails?.exception?.description ?? r.error?.message };
};

const { result: ext } = await send('Extensions.loadUnpacked', { path: EXT });
await sleep(1500);
const { result: { targetInfos } } = await send('Target.getTargets');
const sw = targetInfos.find((t) => t.type === 'service_worker' && t.url.includes(ext.id));
const { result: { sessionId: swS } } = await send('Target.attachToTarget', { targetId: sw.targetId, flatten: true });

// 1) Collect links from real comparisons, resolved exactly like the popup's button does.
const links = await evalIn(
  `(async () => {
    const { loc } = await self.__gc.getSettings();
    const ctx = { lat: loc.lat, lng: loc.lng, fetch: self.__gc.tfetch };
    const out = [];
    const r = await self.__gc.runCompare(${JSON.stringify(GROCERY)});
    for (const it of r.items) for (const [sid, s] of Object.entries(it.sources)) {
      if (s.status !== 'ok') { out.push({ q: it.raw, sid, skip: s.code ?? s.status }); continue; }
      out.push({ q: it.raw, sid, title: s.best.title, url: await self.__gc.resolveOfferUrl(s.best, ctx) });
    }
    const p = await self.__gc.compareProduct(${JSON.stringify(PRODUCT)}, ctx);
    for (const [sid, s] of Object.entries(p.sources)) {
      if (s.status !== 'ok') { out.push({ q: 'A55', sid: sid + ' (کالا)', skip: s.code ?? s.status }); continue; }
      out.push({ q: 'A55', sid: sid + ' (کالا)', title: s.offers[0].title, url: s.offers[0].url });
    }
    return out;
  })()`,
  swS,
);
if (!Array.isArray(links)) {
  console.log('collect failed:', links);
  process.exit(1);
}

// 2) Open each link and check the product is on the page.
const toks = (t) => [...new Set(String(t).replace(/[‌\-–_()،,]/g, ' ').split(/\s+/).filter((w) => w.length > 1 && !/^[\d.±]+$/.test(w)))];
let pass = 0;
let fail = 0;
for (const l of links) {
  if (l.skip) {
    console.log(`SKIP  ${l.sid.padEnd(16)} ${l.q} — ${l.skip}`);
    continue;
  }
  const { result: { targetId } } = await send('Target.createTarget', { url: l.url });
  const { result: { sessionId } } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Runtime.enable', {}, sessionId);
  const t = toks(l.title);
  const jet = l.sid.startsWith('digikalajet');
  let page = {};
  let hit = 0;
  let ok = false;
  for (let waited = 0; waited < 25000 && !ok; waited += 2500) {
    await sleep(2500);
    page = await evalIn(`({ url: location.href, text: (document.title + ' ' + document.body.innerText).replace(/\\s+/g, ' ').slice(0, 20000), modal: /جزئیات محصول/.test(document.body.innerText) })`, sessionId);
    hit = t.filter((w) => page.text?.includes(w)).length / (t.length || 1);
    ok = hit >= 0.7 && (!jet || page.modal);
  }
  ok ? pass++ : fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${l.sid.padEnd(16)} ${l.q} — «${l.title.slice(0, 45)}» ${Math.round(hit * 100)}%${l.sid.startsWith('digikalajet') ? (page.modal ? ' modal✓' : ' modal✗') : ''}\n      ${decodeURIComponent(page.url ?? '').slice(0, 120)}`);
  await send('Target.closeTarget', { targetId });
}
console.log(`\n${pass} passed, ${fail} failed`);
ws.close();
chrome.kill();
process.exit(fail ? 1 : 0);
