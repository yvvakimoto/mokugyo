// 「喝！」のざらつき（grit）・鼻腔共鳴（nasal）・高域の雑音（air）の試聴用 WAV を書き出す。
// アプリと同じ楽器ゲインと本堂の残響（控えめ）を掛け、ピーク・RMS を表示する。
// 使い方: node tools/render-katsu-proto.mjs [出力ディレクトリ] [種] [grit|nasal|noise]
//   noise: 鼻腔共鳴 3 + ざらつき 3 を基準（ref）に、高域の雑音（air）を 1〜3 と重ねる
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { INSTRUMENT_MAP, renderKatsu, makeImpulseResponse, KATSU_GRIT, KATSU_NASAL } from '../site/js/synth.js';

const outDir = process.argv[2] ?? 'samples/katsu-proto';
const seed = +(process.argv[3] ?? 3);
mkdirSync(outDir, { recursive: true });
const sr = 48000;
const PARAM = process.argv[4] ?? 'grit'; // 段階を変えて比べる引数（もう一方は既定値）
const CURRENT = PARAM === 'grit' ? KATSU_GRIT : KATSU_NASAL;
const GRITS = [0, 1, 2, 3];
// 書き出す変種: [ファイル名の中ほど, renderKatsu の第 5 引数]
const VARIANTS = PARAM === 'noise'
  ? GRITS.map((a) => [a ? `n3_noise${a}` : 'n3_ref', { grit: 3, nasal: 3, air: a }])
  : GRITS.map((g) => [`${PARAM}${g}${g === CURRENT ? '_current' : ''}`, { [PARAM]: g }]);
const COMPARE = PARAM === 'grit' ? 'katsu_compare.wav' : PARAM === 'noise' ? 'katsu_n3_noise_compare.wav' : `katsu_${PARAM}_compare.wav`;
const VELS = [1.0, 0.72];
const WET = 0.35; // アプリの「響き」の既定値
const GAP = 0.6;

// ---- FFT による畳み込み（残響）
function fft(re, im, inv) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inv ? -2 : 2) * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
  if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
function convolve(x, h) {
  const m = x.length + h.length - 1;
  let n = 1;
  while (n < m) n <<= 1;
  const ar = new Float64Array(n), ai = new Float64Array(n), br = new Float64Array(n), bi = new Float64Array(n);
  ar.set(x); br.set(h);
  fft(ar, ai, false); fft(br, bi, false);
  for (let i = 0; i < n; i++) { const r = ar[i] * br[i] - ai[i] * bi[i]; ai[i] = ar[i] * bi[i] + ai[i] * br[i]; ar[i] = r; }
  fft(ar, ai, true);
  return Float32Array.from(ar.subarray(0, m));
}

// ConvolverNode.normalize = true と同じ正規化（Web Audio の実装に合わせる）
const ir = makeImpulseResponse(sr, 'hondo');
let pw = 0;
for (const c of ir) for (const s of c) pw += s * s;
const irScale = (0.00125 / Math.sqrt(pw / (2 * ir[0].length))) * (44100 / sr);
const wetGain = WET * 1.6 * irScale; // engine.js の wet / dry と同じ配分
const dryGain = 1 - WET * 0.35;

function wav(L, R) {
  const n = L.length;
  const buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 4, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i])) * 32767), 44 + i * 4);
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i])) * 32767), 46 + i * 4);
  }
  return buf;
}
const db = (x) => (20 * Math.log10(x)).toFixed(1).padStart(5);
function stats(L, R) {
  let peak = 0;
  for (let i = 0; i < L.length; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const w = Math.min(L.length, Math.round(0.3 * sr));
  let sum = 0, best = 0;
  for (let i = 0; i < L.length; i++) {
    sum += L[i] * L[i] + R[i] * R[i];
    if (i >= w) sum -= L[i - w] * L[i - w] + R[i - w] * R[i - w];
    best = Math.max(best, sum);
  }
  return { peak, rms: Math.sqrt(best / (2 * w)) };
}

const gain = INSTRUMENT_MAP.katsu.gain;
const tail = Math.round(2.2 * sr); // 残響の尾
const items = [];
for (const vel of VELS) {
  const cur = stats(...renderKatsu(sr, vel, seed, 0)); // いまのアプリの音（音量を揃えるゲインの基準）
  for (const [label, opts] of VARIANTS) {
    const t0 = performance.now();
    const [dl, dr] = renderKatsu(sr, vel, seed, 0, opts);
    const ms = performance.now() - t0;
    const n = dl.length + tail;
    const L = new Float32Array(n), R = new Float32Array(n);
    const wl = convolve(dl, ir[0]), wr = convolve(dr, ir[1]);
    for (let i = 0; i < n; i++) {
      L[i] = gain * ((i < dl.length ? dl[i] * dryGain : 0) + (wl[i] ?? 0) * wetGain);
      R[i] = gain * ((i < dr.length ? dr[i] * dryGain : 0) + (wr[i] ?? 0) * wetGain);
    }
    const fade = Math.round(0.3 * sr);
    for (let i = 0; i < fade; i++) { L[n - 1 - i] *= i / fade; R[n - 1 - i] *= i / fade; }
    const name = `katsu_${label}_v${Math.round(vel * 100)}.wav`;
    const s = stats(L, R);
    const d = stats(dl, dr);
    console.log(`${name.padEnd(30)} dry=${(dl.length / sr).toFixed(2)}s peak=${db(s.peak)}dB maxrms300=${db(s.rms)}dB (dry, before gain: peak=${db(d.peak)}dB) render=${ms.toFixed(0)}ms gain-to-match-current=${(gain * cur.rms / d.rms).toFixed(3)}`);
    writeFileSync(join(outDir, name), wav(L, R));
    items.push({ L, R, dry: dl.length });
  }
}
// 続けて聴き比べる（v=1.0 の 4 段階、続いて v=0.72 の 4 段階。間は 0.6 秒）
let total = 0;
for (const it of items) total += it.dry + Math.round(GAP * sr);
total += tail;
const CL = new Float32Array(total), CR = new Float32Array(total);
let off = 0;
for (const it of items) {
  for (let i = 0; i < it.L.length && off + i < total; i++) { CL[off + i] += it.L[i]; CR[off + i] += it.R[i]; }
  off += it.dry + Math.round(GAP * sr);
}
const cs = stats(CL, CR);
console.log(`${COMPARE.padEnd(30)} len=${(total / sr).toFixed(2)}s peak=${db(cs.peak)}dB`);
writeFileSync(join(outDir, COMPARE), wav(CL, CR));
