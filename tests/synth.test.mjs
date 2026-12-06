import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderKatsu, KATSU_GRIT, KATSU_NASAL, KATSU_AIR, biquadCoeffs } from '../site/js/synth.js';
import { INSTRUMENTS, BUFFER_RENDERERS, BUFFER_LAYERS, makeVoice, renderVoice, renderCymbal, renderBuffer, bufferSeed, makeImpulseResponse, REVERBS } from '../site/js/synth.js';

const sr = 48000;

function peakOf(chs) {
  let p = 0;
  for (const c of chs) for (const x of c) { assert.ok(Number.isFinite(x), 'non-finite sample'); p = Math.max(p, Math.abs(x)); }
  return p;
}

/** 重み付き平均周波数（明るさの指標） */
function centroid(spec) {
  let num = 0, den = 0;
  for (const p of spec.partials) {
    const a = Math.hypot(p.aL, p.aR);
    num += a * p.f; den += a;
  }
  return num / den;
}

for (const def of INSTRUMENTS.filter((d) => d.kind === 'modal')) {
  test(`${def.id}: 有限で、強打は大きく明るい`, () => {
    const soft = makeVoice(def.id, { velocity: 0.3, seed: 5, sampleRate: sr });
    const hard = makeVoice(def.id, { velocity: 1.0, seed: 5, sampleRate: sr });
    for (const p of hard.partials) {
      assert.ok(p.f > 20 && p.f < sr * 0.45, `partial ${p.f}Hz out of range`);
      assert.ok(p.tau > 0 && p.attack > 0);
    }
    const ps = peakOf(renderVoice(soft, sr, Math.min(soft.duration, 3)));
    const ph = peakOf(renderVoice(hard, sr, Math.min(hard.duration, 3)));
    assert.ok(ph > ps * 1.5, `hard ${ph} should be louder than soft ${ps}`);
    assert.ok(ph < 1.5, `peak too high: ${ph}`);
    assert.ok(ph > 0.1, `peak too low: ${ph}`);
    assert.ok(centroid(hard) > centroid(soft), 'hard hit should be brighter');
  });

  test(`${def.id}: 毎打わずかに違う`, () => {
    const a = makeVoice(def.id, { seed: 1, sampleRate: sr });
    const b = makeVoice(def.id, { seed: 2, sampleRate: sr });
    assert.notDeepEqual(a.partials.map((p) => p.f), b.partials.map((p) => p.f));
  });
}

test('音程（キー）を変えると周波数が比例して動く', () => {
  const a = makeVoice('rin', { tune: 0, seed: 9, sampleRate: sr });
  const b = makeVoice('rin', { tune: 12, seed: 9, sampleRate: sr });
  const ratio = b.partials[0].f / a.partials[0].f;
  assert.ok(Math.abs(ratio - 2) < 0.01, `ratio ${ratio}`);
  assert.ok(b.partials[0].tau < a.partials[0].tau, '小さい（高い）ほど短く鳴る');
});

test('鐃鈸: 有限で 1.0 を超えない', () => {
  const [L, R] = renderCymbal(sr, 1.0, 1);
  const p = peakOf([L, R]);
  assert.ok(p <= 1.0001 && p > 0.5, `peak ${p}`);
});

// ---------------------------------------------------------------- 事前描画する音（kind: 'buffer'）
const rmsOf = ([L, R]) => {
  let s = 0;
  for (let i = 0; i < L.length; i++) s += L[i] * L[i] + R[i] * R[i];
  return Math.sqrt(s / (2 * L.length));
};
/** 明るさの指標: 差分のエネルギー ÷ 元のエネルギー（高域が多いほど大きい） */
const brightnessOf = ([L, R]) => {
  let d = 0, e = 0;
  for (const c of [L, R]) for (let i = 1; i < c.length; i++) { d += (c[i] - c[i - 1]) ** 2; e += c[i] * c[i]; }
  return d / e;
};
/** t 秒付近の基本周波数を自己相関で求める（expected の ±35% の範囲で探す） */
function f0Near([L, R], t, expected) {
  const n = 8192;
  const i0 = Math.round(t * sr);
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = L[i0 + i] + R[i0 + i];
  let best = 0, bestLag = 0;
  for (let lag = Math.floor(sr / (expected * 1.35)); lag <= Math.ceil(sr / (expected / 1.35)); lag++) {
    let s = 0;
    for (let i = 0; i + lag < n; i++) s += x[i] * x[i + lag];
    s /= n - lag;
    if (s > best) { best = s; bestLag = lag; }
  }
  return sr / bestLag;
}

test('楽器のキーと ID は重複しない', () => {
  assert.equal(new Set(INSTRUMENTS.map((d) => d.key)).size, INSTRUMENTS.length);
  assert.equal(new Set(INSTRUMENTS.map((d) => d.id)).size, INSTRUMENTS.length);
  for (const id of ['horagai', 'juzu', 'shakujo', 'om', 'katsu']) assert.ok(INSTRUMENTS.some((d) => d.id === id && d.kind === 'buffer'), id);
});

test('鐃鈸: buffer 経由でも従来と同じ波形', () => {
  const a = renderCymbal(sr, 0.7, bufferSeed(1, 2), 3);
  const b = renderBuffer('nyohachi', sr, 0.7, bufferSeed(1, 2), 3);
  assert.deepEqual(b[0], a[0]);
  assert.deepEqual(b[1], a[1]);
  assert.equal(bufferSeed(1, 2), 2 * 31 + 1 + 1);
});

test('modal の楽器は renderBuffer できない', () => {
  assert.throws(() => renderBuffer('mokugyo', sr, 0.7, 1, 0));
});

for (const def of INSTRUMENTS.filter((d) => d.kind === 'buffer')) {
  test(`${def.id}: 描画関数があり、設定が妥当`, () => {
    assert.equal(typeof BUFFER_RENDERERS[def.render], 'function');
    assert.ok(def.gain > 0 && def.gain <= 1);
    assert.ok((def.variants ?? 3) >= 1 && (def.layers ?? BUFFER_LAYERS).length === 3);
  });
  if (def.render === 'cymbal') continue;

  test(`${def.id}: 有限で無音でなく、長すぎず、1.0 を超えない`, () => {
    for (const vel of BUFFER_LAYERS) {
      const b = renderBuffer(def.id, sr, vel, 1);
      assert.equal(b[0].length, b[1].length);
      assert.ok(b[0].length <= 4.5 * sr, `too long: ${b[0].length / sr}s`);
      const p = peakOf(b);
      assert.ok(p <= 1.0001, `peak ${p}`);
      assert.ok(p > 0.2 * vel, `peak too low: ${p}`);
      assert.ok(rmsOf(b) > 0.003, `rms too low: ${rmsOf(b)}`);
      // 末尾は無音に落ちている（ぶつ切りにならない）
      assert.ok(Math.abs(b[0][b[0].length - 1]) < 1e-3 && Math.abs(b[1][b[1].length - 1]) < 1e-3);
    }
    const p1 = peakOf(renderBuffer(def.id, sr, 1.0, 1));
    assert.ok(p1 > 0.5, `full-velocity peak ${p1}`);
  });

  test(`${def.id}: 強いほど大きく、明るい`, () => {
    for (const seed of [1, 2, 3]) {
      const soft = renderBuffer(def.id, sr, 0.35, seed);
      const hard = renderBuffer(def.id, sr, 1.0, seed);
      assert.ok(peakOf(hard) > peakOf(soft) * 1.5, `seed ${seed}: peak`);
      assert.ok(rmsOf(hard) > rmsOf(soft) * 1.5, `seed ${seed}: rms`);
      assert.ok(brightnessOf(hard) > brightnessOf(soft), `seed ${seed}: brightness ${brightnessOf(hard)} vs ${brightnessOf(soft)}`);
    }
  });

  test(`${def.id}: 種を変えると違う音、同じ種なら同じ音`, () => {
    const a = renderBuffer(def.id, sr, 0.7, 1);
    const b = renderBuffer(def.id, sr, 0.7, 2);
    const a2 = renderBuffer(def.id, sr, 0.7, 1);
    assert.deepEqual(a2[0], a[0]);
    assert.notDeepEqual(b[0], a[0]);
  });

  test(`${def.id}: 音程（キー）を上げると高くなる`, () => {
    assert.ok(def.pitched);
    const lo = renderBuffer(def.id, sr, 0.7, 4, 0);
    const hi = renderBuffer(def.id, sr, 0.7, 4, 12);
    if (def.f0) {
      // 持続音: 伸ばしている最中の基本周波数がちょうど 1 オクターブ上がる
      const fLo = f0Near(lo, 0.8, def.f0);
      const fHi = f0Near(hi, 0.8, def.f0 * 2);
      assert.ok(Math.abs(fLo / def.f0 - 1) < 0.03, `f0 ${fLo} (expected ${def.f0})`);
      assert.ok(Math.abs(fHi / fLo - 2) < 0.06, `ratio ${fHi / fLo}`);
    } else if (def.id === 'katsu') {
      // 息の雑音（air）は音程に付いて動かないので、明るさではなく叫びの音程で見る
      const fLo = f0Near(lo, 0.4, 900);
      const fHi = f0Near(hi, 0.4, 1800);
      assert.ok(Math.abs(fHi / fLo - 2) < 0.12, `scream ${fLo}Hz -> ${fHi}Hz`);
    } else {
      assert.ok(brightnessOf(hi) > brightnessOf(lo) * 1.2, `${brightnessOf(hi)} vs ${brightnessOf(lo)}`);
    }
  });
}

test('喝！: 高い叫びが 1〜2 秒ほど続き、強いほど高く長い', () => {
  for (const seed of [1, 2, 3]) {
    const soft = renderBuffer('katsu', sr, 0.4, seed);
    const hard = renderBuffer('katsu', sr, 1.0, seed);
    assert.ok(hard[0].length >= 1.0 * sr && hard[0].length <= 2.1 * sr, `length ${hard[0].length / sr}s`);
    assert.ok(hard[0].length > soft[0].length, 'harder should be longer');
    // 伸ばしている最中の音程（裏声の叫び: 700〜1100Hz あたり）
    const fSoft = f0Near(soft, 0.35, 780);
    const fHard = f0Near(hard, 0.45, 1000);
    assert.ok(fSoft > 600 && fSoft < 950, `seed ${seed}: soft scream ${fSoft}Hz`);
    assert.ok(fHard > 850 && fHard < 1250, `seed ${seed}: hard scream ${fHard}Hz`);
    assert.ok(fHard > fSoft * 1.1, `seed ${seed}: ${fHard} vs ${fSoft}`);
  }
});

test('喝！: ざらつき（grit）は既定では変化なし、上げるほど高域が増える', () => {
  const base = renderBuffer('katsu', sr, 1.0, 2);
  const g0 = renderKatsu(sr, 1.0, 2, 0, { grit: KATSU_GRIT });
  assert.deepEqual(g0[0], base[0]);
  assert.deepEqual(g0[1], base[1]);
  // grit だけの効き目を見るため、鼻腔共鳴と高域の雑音は切る
  let prev = brightnessOf(renderKatsu(sr, 1.0, 2, 0, { grit: 0, nasal: 0, air: 0 }));
  for (const grit of [1, 2, 3]) {
    const b = renderKatsu(sr, 1.0, 2, 0, { grit, nasal: 0, air: 0 });
    assert.equal(b[0].length, base[0].length, 'grit must not change the length');
    const p = peakOf(b);
    assert.ok(p <= 1.0001 && p > 0.5, `grit ${grit}: peak ${p}`);
    const br = brightnessOf(b);
    assert.ok(br > prev * 1.05, `grit ${grit}: brightness ${br} vs ${prev}`);
    prev = br;
    // 叫びの音程は保たれる
    const f = f0Near(b, 0.45, 1000);
    assert.ok(f > 850 && f < 1250, `grit ${grit}: scream ${f}Hz`);
  }
});

/** f を中心とする帯域のエネルギーが全体に占める割合 */
function bandShare([L, R], f, q) {
  const c = biquadCoeffs('bandpass', f, q, sr);
  let band = 0, all = 0;
  for (const ch of [L, R]) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < ch.length; i++) {
      const x0 = ch[i];
      const y0 = c.b0 * x0 + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
      x2 = x1; x1 = x0; y2 = y1; y1 = y0;
      band += y0 * y0; all += x0 * x0;
    }
  }
  return band / all;
}

test('喝！: 鼻腔共鳴（nasal）は既定（3）と一致、上げるほど 3kHz 付近の鳴りが増える', () => {
  const base = renderBuffer('katsu', sr, 1.0, 2);
  const n0 = renderKatsu(sr, 1.0, 2, 0, { nasal: KATSU_NASAL });
  assert.deepEqual(n0[0], base[0]);
  assert.deepEqual(n0[1], base[1]);
  let prev = bandShare(renderKatsu(sr, 1.0, 2, 0, { nasal: 0 }), 3200, 1.5);
  for (const nasal of [1, 2, 3]) {
    const b = renderKatsu(sr, 1.0, 2, 0, { nasal });
    assert.equal(b[0].length, base[0].length, 'nasal must not change the length');
    const p = peakOf(b);
    assert.ok(p <= 1.0001 && p > 0.5, `nasal ${nasal}: peak ${p}`);
    const br = bandShare(b, 3200, 1.5);
    assert.ok(br > prev * 1.1, `nasal ${nasal}: 3kHz share ${br} vs ${prev}`);
    prev = br;
    const f = f0Near(b, 0.45, 1000);
    assert.ok(f > 850 && f < 1250, `nasal ${nasal}: scream ${f}Hz`);
  }
});

test('喝！: 高域の雑音（air）は既定（3）と一致、上げるほど 6〜12kHz が増え、鼻腔の鳴りと無音は保たれる', () => {
  assert.equal(KATSU_AIR, 3);
  assert.equal(KATSU_NASAL, 3);
  for (const v of [0.4, 1.0]) {
    const base = renderBuffer('katsu', sr, v, 2);
    const a0 = renderKatsu(sr, v, 2, 0, { air: KATSU_AIR });
    assert.deepEqual(a0[0], base[0]);
    assert.deepEqual(a0[1], base[1]);
  }
  // 10ms ごとの二乗平均のうち、終わり 0.4 秒で最も静かなもの（「ッ」で息を止めている間）
  const quietest = ([L]) => {
    let q = Infinity;
    for (let i = L.length - Math.round(0.4 * sr); i + 480 <= L.length - Math.round(0.1 * sr); i += 480) {
      let e = 0;
      for (let k = i; k < i + 480; k++) e += L[k] * L[k];
      q = Math.min(q, e / 480);
    }
    return q;
  };
  for (const nasal of [0, 3]) {
    const ref = renderKatsu(sr, 1.0, 2, 0, { nasal, air: 0 });
    const ring = bandShare(ref, 3200, 1.5);
    let prev = bandShare(ref, 8500, 1);
    for (const air of [1, 2, 3]) {
      const b = renderKatsu(sr, 1.0, 2, 0, { nasal, air });
      assert.equal(b[0].length, ref[0].length, 'air must not change the length');
      const p = peakOf(b);
      assert.ok(p <= 1.0001 && p > 0.5, `air ${air}: peak ${p}`);
      const hi = bandShare(b, 8500, 1);
      assert.ok(hi > prev * 1.12, `nasal ${nasal} air ${air}: 6-12kHz share ${hi} vs ${prev}`);
      prev = hi;
      // 3〜4kHz の鳴りは雑音に埋もれない
      const r = bandShare(b, 3200, 1.5);
      if (nasal) assert.ok(r > ring * 0.6 && r > hi, `nasal ${nasal} air ${air}: 3kHz share ${r} (ref ${ring}, high ${hi})`);
      // 声の無いところでは鳴らない
      assert.ok(quietest(b) <= quietest(ref) + 1e-9, `nasal ${nasal} air ${air}: hiss in the gap ${quietest(b)}`);
      const f = f0Near(b, 0.45, 1000);
      assert.ok(f > 850 && f < 1250, `nasal ${nasal} air ${air}: scream ${f}Hz`);
    }
  }
});

for (const name of Object.keys(REVERBS)) {
  test(`残響 ${name}: 有限でエネルギーがある`, () => {
    const [L, R] = makeImpulseResponse(sr, name);
    assert.ok(peakOf([L, R]) > 0.01);
  });
}
