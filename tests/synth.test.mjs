import { test } from 'node:test';
import assert from 'node:assert/strict';
import { INSTRUMENTS, makeVoice, renderVoice, renderCymbal, makeImpulseResponse, REVERBS } from '../site/js/synth.js';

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

for (const name of Object.keys(REVERBS)) {
  test(`残響 ${name}: 有限でエネルギーがある`, () => {
    const [L, R] = makeImpulseResponse(sr, name);
    assert.ok(peakOf([L, R]) > 0.01);
  });
}
