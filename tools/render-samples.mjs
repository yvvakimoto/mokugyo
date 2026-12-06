// 各楽器を WAV に書き出し、ピーク・RMS・描画時間を表示する（音作りの確認用）
// 使い方: node tools/render-samples.mjs [出力ディレクトリ]
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { INSTRUMENTS, makeVoice, renderVoice, renderBuffer } from '../site/js/synth.js';

const outDir = process.argv[2] ?? 'samples';
mkdirSync(outDir, { recursive: true });
const sr = 48000;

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

/** ピークと、先頭 300ms の RMS、最も大きい 300ms の RMS */
function stats(L, R) {
  let peak = 0;
  for (let i = 0; i < L.length; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const w = Math.min(L.length, Math.round(0.3 * sr));
  let sum = 0;
  for (let i = 0; i < w; i++) sum += L[i] * L[i] + R[i] * R[i];
  const head = Math.sqrt(sum / (2 * w));
  let best = sum;
  for (let i = w; i < L.length; i++) {
    sum += L[i] * L[i] + R[i] * R[i] - L[i - w] * L[i - w] - R[i - w] * R[i - w];
    best = Math.max(best, sum);
  }
  return { peak, head, max: Math.sqrt(best / (2 * w)) };
}

const db = (x) => (20 * Math.log10(x)).toFixed(1).padStart(5);
for (const def of INSTRUMENTS) {
  for (const vel of [0.35, 0.72, 1.0]) {
    let L, R;
    const t0 = performance.now();
    if (def.kind === 'buffer') {
      [L, R] = renderBuffer(def.id, sr, vel, 3);
      L = L.map((x) => x * def.gain); R = R.map((x) => x * def.gain);
    } else {
      const spec = makeVoice(def.id, { velocity: vel, seed: 3, sampleRate: sr });
      [L, R] = renderVoice(spec, sr, Math.min(spec.duration, 12));
    }
    const ms = performance.now() - t0;
    const s = stats(L, R);
    console.log(`${def.id.padEnd(10)} v=${vel.toFixed(2)} len=${(L.length / sr).toFixed(2).padStart(5)}s peak=${db(s.peak)}dB rms300=${db(s.head)}dB maxrms300=${db(s.max)}dB render=${ms.toFixed(0).padStart(4)}ms`);
    writeFileSync(join(outDir, `${def.id}_${Math.round(vel * 100)}.wav`), wav(L, R));
  }
}
