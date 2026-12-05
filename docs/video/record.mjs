// Records scene.html in headless Chrome via the DevTools screencast, then resamples to a
// constant 30 fps JPEG sequence. Usage: node docs/video/record.mjs <outDir> [fps]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, copyFileSync, rmSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const SCENE = new URL('./scene.html', import.meta.url).href;
const out = path.resolve(process.argv[2] ?? 'frames');
const FPS = Number(process.argv[3] ?? 30);
const W = 1920, H = 1080;
const PORT = 9300 + Math.floor(Math.random() * 600);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const raw = path.join(out, 'raw');
rmSync(out, { recursive: true, force: true });
mkdirSync(raw, { recursive: true });

const profile = mkdtempSync(path.join(process.env.TMPDIR ?? tmpdir(), 'gc-rec-'));
const chrome = spawn(CHROME, [
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
  '--headless=new', '--hide-scrollbars', '--allow-file-access-from-files', '--force-device-scale-factor=1',
  '--force-prefers-color-scheme=dark', `--window-size=${W},${H}`, 'about:blank',
], { stdio: 'ignore' });

let ws;
for (let i = 0; i < 60 && !ws; i++) {
  try { ws = new WebSocket((await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json()).webSocketDebuggerUrl); } catch { await sleep(200); }
}
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0;
const pending = new Map();
const frames = [];
let sessionId;
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
  if (m.method === 'Page.screencastFrame' && m.sessionId === sessionId) {
    const i = frames.length;
    const file = path.join(raw, `r${String(i).padStart(6, '0')}.jpg`);
    writeFileSync(file, Buffer.from(m.params.data, 'base64'));
    frames.push({ ts: m.params.metadata.timestamp, file });
    send('Page.screencastFrameAck', { sessionId: m.params.sessionId }, sessionId);
  }
});
const send = (method, params = {}, sid) => {
  const id = ++seq;
  ws.send(JSON.stringify({ id, method, params, ...(sid ? { sessionId: sid } : {}) }));
  return new Promise((r) => pending.set(id, r));
};
const evalJs = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true }, sessionId)).result?.result?.value;

const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' });
sessionId = (await send('Target.attachToTarget', { targetId, flatten: true })).result.sessionId;
await send('Page.enable', {}, sessionId);
await send('Runtime.enable', {}, sessionId);
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false }, sessionId);
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] }, sessionId);
await send('Page.navigate', { url: SCENE }, sessionId);
for (let i = 0; i < 120 && !(await evalJs('window.__ready === true')); i++) await sleep(250);
if (!(await evalJs('window.__ready === true'))) { console.log('scene never became ready'); chrome.kill(); process.exit(1); }

await send('Page.startScreencast', { format: 'jpeg', quality: 94, maxWidth: W, maxHeight: H, everyNthFrame: 1 }, sessionId);
await sleep(700); // a couple of idle frames
const t0 = Date.now() / 1000;
evalJs('window.start(); 1');
for (let i = 0; i < 400 && !(await evalJs('window.__done === true')); i++) await sleep(250);
await sleep(700);
const t1 = Date.now() / 1000;
await send('Page.stopScreencast', {}, sessionId);
const errs = await evalJs('1');
ws.close(); chrome.kill();

const dur = t1 - t0;
console.log(`captured ${frames.length} frames over ${dur.toFixed(1)}s → ${(frames.length / dur).toFixed(1)} fps raw`);

// resample to constant FPS: each output frame = latest captured frame at or before its time
const n = Math.floor(dur * FPS);
let j = 0;
for (let k = 0; k < n; k++) {
  const t = t0 + k / FPS;
  while (j + 1 < frames.length && frames[j + 1].ts <= t) j++;
  copyFileSync(frames[j].file, path.join(out, `f${String(k).padStart(5, '0')}.jpg`));
}
writeFileSync(path.join(out, 'info.json'), JSON.stringify({ fps: FPS, frames: n, duration: dur }));
console.log(`wrote ${n} frames @ ${FPS} fps to ${out}`);
