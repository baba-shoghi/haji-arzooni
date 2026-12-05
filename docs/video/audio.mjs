// Synthesizes the soundtrack (pads, plucks, bass, soft drums, UI sounds) as a 16-bit stereo WAV.
// Usage: node docs/video/audio.mjs <out.wav> <durationSeconds>
// Cue times match scene.js (scene starts, clicks, result reveals).
import { writeFileSync } from 'node:fs';

const SR = 44100;
const DUR = Number(process.argv[3] ?? 61.7);
const N = Math.floor(SR * DUR);
const L = new Float32Array(N), R = new Float32Array(N);
const TAU = Math.PI * 2;
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
let seed = 7; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;

function mix(t0, buf, gain = 1, pan = 0) {
  const o = Math.floor(t0 * SR); const gl = gain * Math.cos((pan + 1) * Math.PI / 4), gr = gain * Math.sin((pan + 1) * Math.PI / 4);
  for (let i = 0; i < buf.length && o + i < N; i++) { if (o + i < 0) continue; L[o + i] += buf[i] * gl; R[o + i] += buf[i] * gr; }
}
const env = (i, n, a, r) => { const t = i / SR, T = n / SR; return Math.min(1, t / a) * Math.min(1, Math.max(0, (T - t) / r)); };

function pad(t0, dur, midis, gain) {
  const n = Math.floor(dur * SR); const b = new Float32Array(n);
  for (const m of midis) { const f = mtof(m); for (let i = 0; i < n; i++) { const t = i / SR; b[i] += (Math.sin(TAU * f * t) + .45 * Math.sin(TAU * f * 2.003 * t) + .2 * Math.sin(TAU * f * 3.01 * t)) * env(i, n, .9, 1.4) / midis.length; } }
  mix(t0, b, gain, -.15); // second voice, slightly detuned, opposite side → width
  const b2 = new Float32Array(n);
  for (const m of midis) { const f = mtof(m) * 1.004; for (let i = 0; i < n; i++) { const t = i / SR; b2[i] += Math.sin(TAU * f * t) * env(i, n, 1.1, 1.4) / midis.length; } }
  mix(t0, b2, gain * .8, .35);
}
function pluck(t0, midi, gain, pan = 0) { // Karplus–Strong
  const f = mtof(midi), d = Math.max(2, Math.round(SR / f)), n = Math.floor(SR * 1.3), b = new Float32Array(n), line = new Float32Array(d);
  for (let i = 0; i < d; i++) line[i] = rnd() * .8;
  let p = 0;
  for (let i = 0; i < n; i++) { const x = line[p], y = line[(p + 1) % d]; b[i] = x; line[p] = (x + y) * .5 * .9965; p = (p + 1) % d; }
  mix(t0, b, gain, pan);
}
function bell(t0, midi, gain, pan = 0, dur = 1.6) {
  const f = mtof(midi), n = Math.floor(SR * dur), b = new Float32Array(n);
  for (let i = 0; i < n; i++) { const t = i / SR; b[i] = (Math.sin(TAU * f * t) + .5 * Math.sin(TAU * f * 2.76 * t) * Math.exp(-t * 6) + .25 * Math.sin(TAU * f * 5.4 * t) * Math.exp(-t * 10)) * Math.exp(-t * 3.2); }
  mix(t0, b, gain, pan);
}
function bass(t0, midi, dur, gain) {
  const f = mtof(midi), n = Math.floor(dur * SR), b = new Float32Array(n);
  for (let i = 0; i < n; i++) { const t = i / SR; b[i] = (Math.sin(TAU * f * t) + .35 * Math.sin(TAU * f * 2 * t)) * env(i, n, .02, .12); }
  mix(t0, b, gain, 0);
}
function kick(t0, gain) {
  const n = Math.floor(SR * .32), b = new Float32Array(n); let ph = 0;
  for (let i = 0; i < n; i++) { const t = i / SR; ph += TAU * (45 + 90 * Math.exp(-t * 22)) / SR; b[i] = Math.sin(ph) * Math.exp(-t * 9); }
  mix(t0, b, gain, 0);
}
function hat(t0, gain, pan) {
  const n = Math.floor(SR * .06), b = new Float32Array(n); let prev = 0;
  for (let i = 0; i < n; i++) { const x = rnd(); b[i] = (x - prev) * Math.exp(-i / SR * 70); prev = x; }
  mix(t0, b, gain, pan);
}
function click(t0, gain = .5) {
  const n = Math.floor(SR * .09), b = new Float32Array(n);
  for (let i = 0; i < n; i++) { const t = i / SR; b[i] = (Math.sin(TAU * 1500 * t) * .6 + rnd() * .4) * Math.exp(-t * 55); }
  mix(t0, b, gain, 0);
}
function tick(t0, gain = .18) {
  const n = Math.floor(SR * .035), b = new Float32Array(n);
  for (let i = 0; i < n; i++) { const t = i / SR; b[i] = Math.sin(TAU * 2400 * t) * Math.exp(-t * 130); }
  mix(t0, b, gain, .1);
}
function whoosh(t0, dur, gain) {
  const n = Math.floor(dur * SR), b = new Float32Array(n); let lp = 0;
  for (let i = 0; i < n; i++) { const k = i / n, cut = .01 + .55 * Math.sin(Math.PI * k) ** 2; lp += (rnd() - lp) * cut; b[i] = lp * Math.sin(Math.PI * k) * 2.2; }
  mix(t0, b, gain, 0);
}

// ---- music ----
const BPM = 96, BEAT = 60 / BPM, BAR = BEAT * 4;
const prog = [ // Am – F – C – G
  { pad: [57, 60, 64], root: 33, arp: [69, 72, 76, 72] },
  { pad: [53, 57, 60], root: 29, arp: [65, 69, 72, 69] },
  { pad: [60, 64, 67], root: 36, arp: [72, 76, 79, 76] },
  { pad: [55, 59, 62], root: 31, arp: [67, 71, 74, 71] },
];
const at = (t) => prog[Math.floor(t / BAR) % 4];
const section = (t) => (t < 6 ? 0 : t < 12.5 ? 1 : t < 25.5 ? 2 : t < 42.5 ? 3 : t < 54.5 ? 4 : 5);

for (let bar = 0; bar * BAR < DUR; bar++) {
  const t = bar * BAR, c = at(t), sec = section(t);
  if (t < 54.5) pad(t, BAR + .6, c.pad, sec === 0 ? .16 : .13);
  if (sec >= 1 && sec <= 4) for (let k = 0; k < 8; k++) { // eighth-note arpeggio
    const tt = t + k * BEAT / 2; if (tt >= 54.5) break;
    const note = c.arp[k % 4] + (k === 6 ? 12 : 0), vol = sec === 1 ? .16 : sec === 2 ? .2 : .24;
    if (sec === 1 && k % 2) continue; // sparser in the tab scene
    pluck(tt, note, vol, (k % 2 ? .4 : -.4));
  }
  if (sec >= 2 && sec <= 4) { bass(t, c.root, BEAT * 1.9, .34); bass(t + BEAT * 2, c.root, BEAT * 1.5, .3); if (sec >= 3) bass(t + BEAT * 3.5, c.root + 7, BEAT * .45, .24); }
  if (sec >= 2 && sec <= 4) for (let k = 0; k < 4; k++) { if (sec === 2 && k % 2) continue; kick(t + k * BEAT, sec === 2 ? .42 : .55); }
  if (sec >= 3 && sec <= 4) for (let k = 0; k < 8; k++) hat(t + k * BEAT / 2 + (k % 2 ? 0 : 0), k % 2 ? .12 : .05, k % 2 ? .3 : -.3);
}
// intro + outro
bell(.15, 76, .22, 0, 2.2); bell(.55, 81, .16, .3, 2.2);
{ const t = 54.5; pad(t, 5.6, [57, 60, 64, 69], .2); pad(t + BAR, 5.6, [60, 64, 67, 72], .2); // resolve Am → C
  [69, 72, 76, 81, 84].forEach((m, i) => bell(t + .3 + i * .22, m, .17 - i * .015, (i % 2 ? .4 : -.4), 2.6)); bass(t, 33, BAR, .3); kick(t, .45); }

// ---- UI sounds (aligned with scene.js) ----
for (const t of [5.9, 12.4, 25.4, 42.4, 54.4]) whoosh(t, .75, .32);
[6.7, 7.3, 7.9].forEach((t, i) => { tick(t, .22); bell(t + .1, 84 + i * 3, .07, -.2 + i * .2, .8); });
for (const t of [16.3, 30.9, 46.7]) click(t, .6);
for (const t of [18.3, 32.6, 48.5]) { bell(t, 88, .2, 0, 1.4); bell(t + .09, 95, .14, .2, 1.4); }
for (let t = 27.3; t < 29.7; t += .07) tick(t, .08); // typing
for (const t of [14.9, 44.9]) { bell(t, 91, .1, .3, 1); } // tooltip appears
bell(14.9, 91, .1, .3, 1);

// ---- simple stereo echo "reverb" + master ----
function echo(buf, delays) { const out = Float32Array.from(buf); for (const [d, g] of delays) { const o = Math.floor(d * SR); for (let i = o; i < N; i++) out[i] += buf[i - o] * g; } return out; }
const Lr = echo(L, [[.19, .28], [.41, .18], [.73, .1]]), Rr = echo(R, [[.23, .28], [.47, .18], [.79, .1]]);
let peak = 0; for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(Lr[i]), Math.abs(Rr[i]));
const norm = .82 / peak, fadeIn = .6, fadeOut = 2.2;
const pcm = Buffer.alloc(N * 4);
for (let i = 0; i < N; i++) {
  const t = i / SR, g = norm * Math.min(1, t / fadeIn) * Math.min(1, (DUR - t) / fadeOut);
  pcm.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(Math.tanh(Lr[i] * g * 1.15) * 32767))), i * 4);
  pcm.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(Math.tanh(Rr[i] * g * 1.15) * 32767))), i * 4 + 2);
}
const hdr = Buffer.alloc(44);
hdr.write('RIFF', 0); hdr.writeUInt32LE(36 + pcm.length, 4); hdr.write('WAVEfmt ', 8); hdr.writeUInt32LE(16, 16); hdr.writeUInt16LE(1, 20); hdr.writeUInt16LE(2, 22);
hdr.writeUInt32LE(SR, 24); hdr.writeUInt32LE(SR * 4, 28); hdr.writeUInt16LE(4, 32); hdr.writeUInt16LE(16, 34); hdr.write('data', 36); hdr.writeUInt32LE(pcm.length, 40);
writeFileSync(process.argv[2], Buffer.concat([hdr, pcm]));
console.log(`wrote ${process.argv[2]} (${DUR.toFixed(1)}s, peak before norm ${peak.toFixed(2)})`);
