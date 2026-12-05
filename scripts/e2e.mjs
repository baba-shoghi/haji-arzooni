// End-to-end check in a real Chrome: load the unpacked extension via CDP, open a page,
// collect errors from the page + extension service worker, report what the content script did.
// Usage: node scripts/e2e.mjs <url> [waitSeconds] [screenshot.png]
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const EXT = process.env.EXT ?? path.resolve(new URL('../extension', import.meta.url).pathname);
const [url = 'https://snappfood.ir/restaurant/menu/-r-pvj9g5/', wait = '25', shot] = process.argv.slice(2);
const PORT = 9300 + Math.floor(Math.random() * 600);

const profile = mkdtempSync(path.join(process.env.TMPDIR ?? tmpdir(), 'gc-e2e-'));
const chrome = spawn(CHROME, [
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--enable-unsafe-extension-debugging',
  '--no-first-run', '--no-default-browser-check', '--headless=new', '--window-size=1280,900', 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
for (let i = 0; i < 50 && !ws; i++) {
  try {
    const v = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
    ws = new WebSocket(v.webSocketDebuggerUrl);
  } catch { await sleep(200); }
}
await new Promise((r) => ws.addEventListener('open', r, { once: true }));

let seq = 0;
const pending = new Map();
const logs = [];
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
  if (m.method === 'Runtime.exceptionThrown') logs.push(`[${m.sessionId?.slice(0, 4)}] EXC ${m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text}`.slice(0, 400));
  if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type))
    logs.push(`[${m.sessionId?.slice(0, 4)}] ${m.params.type} ${m.params.args.map((a) => a.value ?? a.description).join(' ')}`.slice(0, 400));
  if (m.method === 'Target.attachedToTarget') {
    const { sessionId, targetInfo } = m.params;
    if (['service_worker', 'page', 'iframe'].includes(targetInfo.type)) {
      send('Runtime.enable', {}, sessionId);
      send('Runtime.runIfWaitingForDebugger', {}, sessionId);
    }
  }
});
function send(method, params = {}, sessionId) {
  const id = ++seq;
  ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  return new Promise((r) => pending.set(id, r));
}

await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
await send('Target.setDiscoverTargets', { discover: true });
const loaded = process.env.NO_EXT ? { result: { id: '(none)' } } : await send('Extensions.loadUnpacked', { path: EXT });
if (loaded.error) { console.log('loadUnpacked failed:', loaded.error.message); chrome.kill(); process.exit(1); }
console.log('extension id:', loaded.result.id);
await sleep(1500);

const { result: { targetId } } = await send('Target.createTarget', { url });
const { result: { sessionId } } = await send('Target.attachToTarget', { targetId, flatten: true });
await send('Runtime.enable', {}, sessionId);
await send('Page.enable', {}, sessionId);
await sleep(Number(wait) * 1000);

const evalIn = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true }, sessionId)).result?.result?.value;
// Optional: run JS in the page (e.g. seed localStorage), then wait AFTER_WAIT seconds more.
if (process.env.AFTER_JS) {
  console.log('after_js:', JSON.stringify(await evalIn(process.env.AFTER_JS)));
  await sleep(Number(process.env.AFTER_WAIT ?? 5) * 1000);
}
const report = await evalIn(`(() => {
  const st = {}; for (const c of document.querySelectorAll('[data-gc]')) st[c.dataset.gc] = (st[c.dataset.gc] || 0) + 1;
  return { url: location.href.slice(0, 90), fab: !!document.querySelector('.gc-fab'), fabText: document.querySelector('.gc-fab')?.textContent,
    icons: document.querySelectorAll('.gc-icon-btn').length, cheaper: document.querySelectorAll('.gc-cheaper').length, states: st,
    cards: document.querySelectorAll('[data-testid^="ProductCard-p:"], [data-testid^="ProductCarouselCard-p:"]').length };
})()`);
console.log('page:', JSON.stringify(report));

// Ask the extension's own state through its service worker.
const { result: { targetInfos } } = await send('Target.getTargets');
const sw = targetInfos.find((t) => t.type === 'service_worker' && t.url.includes(loaded.result.id));
if (sw) {
  const { result: { sessionId: swS } } = await send('Target.attachToTarget', { targetId: sw.targetId, flatten: true });
  const r = await send('Runtime.evaluate', { expression: 'chrome.storage.local.get(null).then(o => JSON.stringify(Object.keys(o)))', awaitPromise: true, returnByValue: true }, swS);
  console.log('storage keys:', r.result?.result?.value);
  if (process.env.SW_JS) {
    const q = await send('Runtime.evaluate', { expression: process.env.SW_JS, awaitPromise: true, returnByValue: true }, swS);
    console.log('sw_js:', JSON.stringify(q.result?.result?.value ?? q.result?.exceptionDetails?.exception?.description));
  }
}
if (shot) {
  // SHOT_SCALE=2 for retina; SHOT_CLIP="x,y,w,h" (CSS px) to crop.
  const clip = process.env.SHOT_CLIP ? (([x, y, width, height]) => ({ x, y, width, height, scale: Number(process.env.SHOT_SCALE ?? 2) }))(process.env.SHOT_CLIP.split(',').map(Number)) : undefined;
  const s = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip } : {}) }, sessionId);
  writeFileSync(shot, Buffer.from(s.result.data, 'base64'));
  console.log('screenshot:', shot);
}
console.log('errors:\n' + (logs.length ? logs.slice(0, 30).join('\n') : '(none)'));
ws.close();
chrome.kill();
