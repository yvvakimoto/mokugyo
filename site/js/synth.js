// 仏教楽器の物理モデル風シンセシス（ブラウザ / Node 共通の純粋関数）
//
// 発音体は「減衰する固有振動（モード）の重ね合わせ」として表す（モーダル合成）。
//  - バチ（撥・りん棒・撞木）の硬さ → 接触時間 tc と、高域をどれだけ励振するか（fc）
//  - 強く叩くほど接触時間が短くなり、高いモードまで鳴る（音色が明るくなる）
//  - りん・鏧子・梵鐘など回転対称な体は、各モードがわずかに周波数の違う
//    「縮退対（ダブレット）」に割れる → うなり（ワウ・ワウ）が生まれる
//  - 叩く位置で各モードの振幅が変わる → 毎打わずかに違う音
// 結果は「Voice 仕様」（部分音・ノイズ・パルスの一覧）。ブラウザでは Web Audio の
// ノードで、Node（テスト）では renderVoice() でサンプル列にして鳴らす。

export const TAU = Math.PI * 2;

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gauss(rng) {
  const u = Math.max(1e-12, rng());
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v);
}

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;

/** バチの接触による励振スペクトル（fc より上を -12dB/oct で落とす） */
export function malletWeight(f, fc) {
  const x = f / fc;
  return 1 / Math.sqrt(1 + x * x * x * x);
}

// 椀状の鳴り物（りん・鏧子・引磬）の固有振動数比
const BOWL = [1, 2.71, 5.02, 7.88, 11.3, 15.2];

function bowlModes(amps, taus, splits) {
  return amps.map((a, i) => ({ r: BOWL[i], a, t: taus[i], d: splits[i], n: i + 2 }));
}

function mokugyoModes(tauMul) {
  // 0.52: 内部空洞（ヘルムホルツ的）な「ボ」/ 1.0: 主共鳴「コ」/ 上は木の板振動
  const base = [
    [0.52, 0.32, 0.055],
    [1.0, 1.0, 0.105],
    [1.68, 0.44, 0.048],
    [2.43, 0.3, 0.036],
    [3.31, 0.2, 0.027],
    [4.38, 0.13, 0.019],
    [5.71, 0.08, 0.013],
    [7.2, 0.05, 0.009],
  ];
  return base.map(([r, a, t]) => ({ r, a, t: t * tauMul }));
}

function barModes(f1, ratio, amp, taus) {
  // 自由-自由はりの振動数比
  return [1, 2.756, 5.404, 8.933].map((r, i) => ({ r: r * ratio, a: amp * [1, 0.5, 0.26, 0.12][i], t: taus[i] }));
}

/**
 * 楽器定義。
 *  f0     : 基準周波数（Hz）  modes: {r 周波数比, a 振幅, t 減衰時定数(s), d ダブレット分裂(Hz), n 節直径数}
 *  fc     : [弱打, 強打] のバチ励振カットオフ   tc: [弱打, 強打] の接触時間(s)
 *  sizeTau: 音程を上げた（小さくした）ときに減衰が短くなる度合い
 */
export const INSTRUMENTS = [
  {
    id: 'mokugyo_l', name: '大木魚', reading: 'おおもくぎょ', key: 'A', kind: 'modal', pitched: true,
    desc: '本堂に据える大きな木魚。低く柔らかい「ボコッ」',
    f0: 205, modes: mokugyoModes(1.55), fc: [520, 2300], tc: [0.0034, 0.0016], sizeTau: 0.7,
    velCurve: 1.3, freqJitter: 0.003, ampJitter: 0.13,
    noises: [
      { type: 'bandpass', f: 1500, q: 1.0, level: 0.07, decay: 0.006 },
      { type: 'lowpass', f: 300, q: 0.7, level: 0.16, decay: 0.018 },
    ],
    pulse: 0.22, gain: 0.55, pan: -0.12,
  },
  {
    id: 'mokugyo', name: '木魚', reading: 'もくぎょ', key: 'S', kind: 'modal', pitched: true,
    desc: '読経の拍を刻む中型の木魚。「ポク」',
    f0: 390, modes: mokugyoModes(1.0), fc: [800, 3600], tc: [0.0024, 0.0011], sizeTau: 0.7,
    velCurve: 1.3, freqJitter: 0.003, ampJitter: 0.13,
    noises: [
      { type: 'bandpass', f: 2200, q: 1.0, level: 0.09, decay: 0.005 },
      { type: 'lowpass', f: 480, q: 0.7, level: 0.12, decay: 0.012 },
    ],
    pulse: 0.2, gain: 0.5, pan: 0.0,
  },
  {
    id: 'hyoshigi', name: '拍子木', reading: 'ひょうしぎ', key: 'D', kind: 'modal', pitched: true,
    desc: '堅木を打ち合わせる澄んだ「カン」',
    f0: 1180,
    modes: [...barModes(1180, 1, 1, [0.13, 0.05, 0.022, 0.012]), ...barModes(1180, 1.072, 0.8, [0.11, 0.045, 0.02, 0.01])],
    fc: [4000, 9500], tc: [0.0006, 0.0003], sizeTau: 0.5,
    velCurve: 1.2, freqJitter: 0.002, ampJitter: 0.1,
    noises: [
      { type: 'bandpass', f: 3200, q: 0.8, level: 0.32, decay: 0.003 },
      { type: 'highpass', f: 6500, q: 0.7, level: 0.12, decay: 0.0015 },
    ],
    pulse: 0.12, gain: 0.32, pan: 0.18,
  },
  {
    id: 'keisu', name: '鏧子', reading: 'けいす', key: 'F', kind: 'modal', pitched: true,
    desc: '大きなりん。深く長い余韻とうなり',
    f0: 220,
    modes: bowlModes([1, 0.62, 0.38, 0.22, 0.12, 0.06], [9, 4.8, 2.6, 1.5, 0.9, 0.55], [0.55, 1.3, 2.1, 2.8, 3.4, 4.0]),
    fc: [1100, 3200], tc: [0.0022, 0.001], sizeTau: 0.8,
    velCurve: 1.15, freqJitter: 0.0008, ampJitter: 0.1,
    noises: [
      { type: 'bandpass', f: 2600, q: 1.0, level: 0.03, decay: 0.004 },
      { type: 'lowpass', f: 260, q: 0.7, level: 0.06, decay: 0.02 },
    ],
    pulse: 0.05, gain: 0.3, pan: 0.32,
  },
  {
    id: 'rin', name: 'りん', reading: 'りん', key: 'G', kind: 'modal', pitched: true,
    desc: '仏壇のりん。澄んだ「チーン」',
    f0: 820,
    modes: [
      ...bowlModes([1, 0.55, 0.36, 0.2, 0.11, 0.06], [5, 2.6, 1.4, 0.8, 0.5, 0.32], [1.0, 2.2, 3.1, 3.9, 4.6, 5.3]),
      { r: 17.6, a: 0.04, t: 0.12 }, { r: 21.9, a: 0.03, t: 0.08 },
    ],
    fc: [2400, 7000], tc: [0.0009, 0.0004], sizeTau: 0.8,
    velCurve: 1.15, freqJitter: 0.0008, ampJitter: 0.1,
    noises: [{ type: 'highpass', f: 5500, q: 0.7, level: 0.05, decay: 0.002 }],
    pulse: 0.0, gain: 0.32, pan: 0.22,
  },
  {
    id: 'inkin', name: '引磬', reading: 'いんきん', key: 'H', kind: 'modal', pitched: true,
    desc: '柄の付いた小さな鈴。金属棒で打つ高く鋭い音',
    f0: 1490,
    modes: bowlModes([1, 0.5, 0.3, 0.16, 0.08], [2.6, 1.3, 0.75, 0.45, 0.3], [2.2, 3.6, 4.8, 5.5, 6.2]),
    fc: [6000, 11000], tc: [0.0003, 0.00015], sizeTau: 0.8,
    velCurve: 1.15, freqJitter: 0.001, ampJitter: 0.1,
    noises: [{ type: 'highpass', f: 7000, q: 0.7, level: 0.09, decay: 0.0015 }],
    pulse: 0.0, gain: 0.28, pan: -0.28,
  },
  {
    id: 'nyohachi', name: '鐃鈸', reading: 'にょうはち', key: 'J', kind: 'cymbal', pitched: true,
    desc: '二枚を打ち合わせるシンバル。「ジャーン」',
    gain: 0.6, pan: -0.2,
  },
  {
    id: 'taiko', name: '法鼓', reading: 'ほうく（太鼓）', key: 'K', kind: 'modal', pitched: true,
    desc: '法要の大太鼓。「ドン」と腹に響く',
    f0: 78,
    modes: [
      { r: 1, a: 1, t: 0.85 }, { r: 1.5, a: 0.55, t: 0.5 }, { r: 1.98, a: 0.45, t: 0.38 },
      { r: 2.42, a: 0.3, t: 0.28 }, { r: 2.87, a: 0.22, t: 0.2 }, { r: 3.32, a: 0.15, t: 0.15 },
      { r: 3.76, a: 0.1, t: 0.12 }, { r: 4.6, a: 0.06, t: 0.08 },
    ],
    fc: [600, 2200], tc: [0.004, 0.0018], sizeTau: 0.6,
    velCurve: 1.25, freqJitter: 0.004, ampJitter: 0.12, width: 0.25,
    glide: [0.035, 0.09], glideTau: 0.05,
    noises: [
      { type: 'bandpass', f: 1400, q: 0.9, level: 0.1, decay: 0.006 },
      { type: 'lowpass', f: 120, q: 0.7, level: 0.35, decay: 0.07 },
    ],
    pulse: 0.35, gain: 0.3, pan: 0.05,
  },
  {
    id: 'bonsho', name: '梵鐘', reading: 'ぼんしょう', key: 'L', kind: 'modal', pitched: true,
    desc: '撞木で撞く釣鐘。「ゴーン」と長いうなり',
    f0: 112,
    modes: [1.0, 1.98, 2.62, 3.42, 4.07, 5.16, 6.27, 7.55, 8.93, 10.5].map((r, i) => ({
      r,
      a: [1.0, 0.75, 0.6, 0.55, 0.45, 0.32, 0.22, 0.14, 0.09, 0.05][i],
      t: [16, 9, 6, 4.5, 3.2, 2.2, 1.5, 1.0, 0.7, 0.45][i],
      d: [0.35, 0.6, 0.9, 1.1, 1.3, 1.6, 2.0, 2.4, 2.8, 3.2][i],
      n: i + 2,
    })).concat([
      // 撞いた瞬間の金属的な明るさ（高次モード、すぐ消える）
      { r: 12.3, a: 0.05, t: 0.35 }, { r: 14.6, a: 0.04, t: 0.25 }, { r: 17.1, a: 0.03, t: 0.18 }, { r: 20.2, a: 0.02, t: 0.12 },
    ]),
    fc: [600, 1900], tc: [0.008, 0.0045], sizeTau: 0.9,
    velCurve: 1.0, freqJitter: 0.0005, ampJitter: 0.08,
    noises: [
      { type: 'lowpass', f: 220, q: 0.8, level: 0.5, decay: 0.05 },
      { type: 'bandpass', f: 700, q: 1.0, level: 0.08, decay: 0.02 },
    ],
    pulse: 0.1, gain: 0.3, pan: 0.0,
  },
];

export const INSTRUMENT_MAP = Object.fromEntries(INSTRUMENTS.map((d) => [d.id, d]));

/**
 * 一打ぶんの Voice 仕様を作る。
 * @param {string} id   楽器 ID
 * @param {object} o    { velocity 0..1, tune 半音, seed, sampleRate }
 */
export function makeVoice(id, { velocity = 0.7, tune = 0, seed = 1, sampleRate = 48000 } = {}) {
  const def = INSTRUMENT_MAP[id];
  if (!def) throw new Error(`unknown instrument: ${id}`);
  if (def.kind !== 'modal') throw new Error(`${id} is not modal`);
  const rng = mulberry32(seed * 2654435761 + 12345);
  const v = clamp(velocity, 0.02, 1);
  const pitch = 2 ** (tune / 12);
  const f0 = def.f0 * pitch;
  const tauScale = pitch ** -(def.sizeTau ?? 0.6);
  // 強く叩くほど接触時間が短く、高域まで励振される
  const fc = lerp(def.fc[0], def.fc[1], v ** 1.2);
  const tc = lerp(def.tc[0], def.tc[1], v);
  const nyq = sampleRate * 0.45;

  const theta = rng() * TAU; // 打点の角度
  const micL = 0.35;
  const micR = micL + 0.95;
  const floor = 0.4; // 遠方のマイクは両方の縮退モードを拾う

  const partials = [];
  def.modes.forEach((m, i) => {
    const f = f0 * m.r * (1 + gauss(rng) * (def.freqJitter ?? 0.002));
    if (f > nyq) return;
    const a = m.a * malletWeight(f, fc) * Math.max(0.25, 1 + gauss(rng) * (def.ampJitter ?? 0.1));
    const tau = m.t * tauScale * (1 + gauss(rng) * 0.04);
    if (m.d) {
      const n = m.n ?? i + 2;
      const alpha = i * 0.61; // 非対称性で決まるモードの向き（楽器ごとに固定）
      const ex = n * (theta - alpha);
      const radA = (phi) => floor + (1 - floor) * Math.cos(n * (phi - alpha));
      const radB = (phi) => floor + (1 - floor) * Math.sin(n * (phi - alpha));
      const d = m.d * pitch;
      partials.push({ f: f - d / 2, aL: a * Math.cos(ex) * radA(micL), aR: a * Math.cos(ex) * radA(micR), tau, attack: tc });
      partials.push({ f: f + d / 2, aL: a * Math.sin(ex) * radB(micL), aR: a * Math.sin(ex) * radB(micR), tau: tau * 0.97, attack: tc });
    } else {
      const w = (def.width ?? 0.08) * gauss(rng);
      partials.push({ f, aL: a * (1 - w), aR: a * (1 + w), tau, attack: tc });
    }
  });

  const bright = v ** 0.5;
  const noises = (def.noises ?? []).map((n) => ({
    ...n,
    f: n.f * (n.type === 'lowpass' ? pitch ** 0.5 : pitch ** 0.3) * (1 + gauss(rng) * 0.04),
    level: n.level * bright * (1 + gauss(rng) * 0.1),
  }));

  return {
    id,
    gain: def.gain * v ** (def.velCurve ?? 1.2),
    partials,
    noises,
    pulse: def.pulse ? { level: def.pulse * bright, width: tc * 1.6 } : null,
    glide: def.glide ? { amount: def.glide[0] + def.glide[1] * v, tau: def.glideTau } : null,
    duration: voiceDuration(partials),
  };
}

export function voiceDuration(partials) {
  let d = 0.1;
  for (const p of partials) d = Math.max(d, p.attack + p.tau * 6.5);
  return d;
}

// ---------------------------------------------------------------- 双二次フィルタ（RBJ, Web Audio と同じ定義）
export function biquadCoeffs(type, f, q, sr) {
  const w0 = (TAU * Math.min(f, sr * 0.49)) / sr;
  const cw = Math.cos(w0);
  const sw = Math.sin(w0);
  const alpha = sw / (2 * q);
  let b0, b1, b2;
  const a0 = 1 + alpha;
  const a1 = -2 * cw;
  const a2 = 1 - alpha;
  if (type === 'lowpass') {
    b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = (1 - cw) / 2;
  } else if (type === 'highpass') {
    b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = (1 + cw) / 2;
  } else {
    b0 = alpha; b1 = 0; b2 = -alpha; // bandpass, ピーク 0dB
  }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}

function filterInPlace(x, c) {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const x0 = x[i];
    const y0 = c.b0 * x0 + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
    x2 = x1; x1 = x0; y2 = y1; y1 = y0;
    x[i] = y0;
  }
}

// ---------------------------------------------------------------- オフライン描画（テスト・書き出し用）
/** 減衰正弦波を L/R に加算（回転行列による漸化式で高速に） */
function addPartial(L, R, sr, p, gain, glide) {
  const na = Math.max(1, Math.round(p.attack * sr));
  const n = Math.min(L.length, Math.ceil((p.attack + p.tau * 7) * sr));
  const k = Math.exp(-1 / (p.tau * sr));
  const gL = p.aL * gain;
  const gR = p.aR * gain;
  if (glide) {
    let ph = 0;
    let env = 1;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const f = p.f * (1 + glide.amount * Math.exp(-t / glide.tau));
      ph += (TAU * f) / sr;
      let e;
      if (i < na) e = i / na;
      else { e = env; env *= k; }
      const y = Math.sin(ph) * e;
      L[i] += y * gL;
      R[i] += y * gR;
    }
    return;
  }
  const w = (TAU * p.f) / sr;
  const c = Math.cos(w);
  const s = Math.sin(w);
  let re = 1, im = 0, env = 1;
  for (let i = 0; i < n; i++) {
    let e;
    if (i < na) e = i / na;
    else { e = env; env *= k; }
    const y = im * e;
    L[i] += y * gL;
    R[i] += y * gR;
    const nr = re * c - im * s;
    im = re * s + im * c;
    re = nr;
    if ((i & 1023) === 1023) { const m = Math.hypot(re, im); re /= m; im /= m; }
  }
}

function addNoise(L, R, sr, nz, gain, rng) {
  const n = Math.min(L.length, Math.ceil(nz.decay * 9 * sr) + 64);
  const buf = new Float32Array(n);
  for (let i = 0; i < n; i++) buf[i] = rng() * 2 - 1;
  filterInPlace(buf, biquadCoeffs(nz.type, nz.f, nz.q ?? 0.7, sr));
  const na = Math.max(1, Math.round(0.0005 * sr));
  const k = Math.exp(-1 / (nz.decay * sr));
  let env = 1;
  for (let i = 0; i < n; i++) {
    let e;
    if (i < na) e = i / na;
    else { e = env; env *= k; }
    const y = buf[i] * e * nz.level * gain;
    L[i] += y;
    R[i] += y;
  }
}

/** 接触力そのものが放射する短いパルス（二乗余弦） */
export function pulseShape(width, sr) {
  const n = Math.max(3, Math.round(width * sr));
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = 0.5 - 0.5 * Math.cos((TAU * i) / (n - 1));
  return out;
}

export function renderVoice(spec, sr, seconds, seed = 99) {
  const len = Math.round((seconds ?? spec.duration) * sr);
  const L = new Float32Array(len);
  const R = new Float32Array(len);
  for (const p of spec.partials) addPartial(L, R, sr, p, spec.gain, spec.glide);
  const rng = mulberry32(seed);
  for (const nz of spec.noises) addNoise(L, R, sr, nz, spec.gain, rng);
  if (spec.pulse) {
    const pl = pulseShape(spec.pulse.width, sr);
    for (let i = 0; i < pl.length && i < len; i++) {
      L[i] += pl[i] * spec.pulse.level * spec.gain;
      R[i] += pl[i] * spec.pulse.level * spec.gain;
    }
  }
  return [L, R];
}

// ---------------------------------------------------------------- 鐃鈸（シンバル）: 密な非調和モード＋エネルギーの高域への遷移＋二枚の衝突時間差
export const CYMBAL_SECONDS = 4.5;

export function renderCymbal(sr, velocity = 0.7, seed = 1, tune = 0) {
  const rng = mulberry32(seed * 7919 + 17);
  const v = clamp(velocity, 0.02, 1);
  const pitch = 2 ** (tune / 12);
  const len = Math.round(CYMBAL_SECONDS * sr);
  const L = new Float32Array(len);
  const R = new Float32Array(len);
  const fc = 2600 + 7400 * v ** 1.2;
  const N = 230;
  const fLo = 260, fHi = 12500;
  for (let k = 0; k < N; k++) {
    const f = pitch * fLo * (fHi / fLo) ** ((k + rng()) / N);
    if (f > sr * 0.45) continue;
    const x = f / 1900;
    const env = (2 * x) / (1 + x * x); // 1.9kHz 付近が最大
    const a = env * malletWeight(f, fc) * (0.2 + 0.8 * rng()) ** 2 * (rng() < 0.5 ? -1 : 1);
    const tau = clamp(1.25 * (f / 1000) ** -0.5 * (0.55 + 0.9 * rng()), 0.15, 2.8);
    // 高いモードほどエネルギーが遅れて立ち上がる（非線形な「シャーン」の膨らみ）
    const rise = f > 2200 ? (0.004 + 0.03 * rng()) * (0.4 + v) : 0.0012;
    const sp = 0.25 + 0.5 * rng();
    const aL = a * (1 - sp + 0.5);
    const aR = a * (sp + 0.5);
    const w = (TAU * f) / sr;
    const c = Math.cos(w), s = Math.sin(w);
    let re = 1, im = 0;
    const kd = Math.exp(-1 / (tau * sr));
    const kr = Math.exp(-1 / (rise * sr));
    let ed = 1, er = 1;
    const n = Math.min(len, Math.ceil(tau * 7 * sr));
    for (let i = 0; i < n; i++) {
      const y = im * ed * (1 - er);
      L[i] += y * aL;
      R[i] += y * aR;
      ed *= kd; er *= kr;
      const nr = re * c - im * s;
      im = re * s + im * c;
      re = nr;
      if ((i & 1023) === 1023) { const m = Math.hypot(re, im); re /= m; im /= m; }
    }
  }
  // 打ち合わせた瞬間の「ジャッ」
  addNoise(L, R, sr, { type: 'bandpass', f: 4800 * pitch, q: 0.6, level: 0.9 * v ** 0.5, decay: 0.07 }, 0.25, rng);
  addNoise(L, R, sr, { type: 'highpass', f: 8000, q: 0.7, level: 0.5 * v ** 0.5, decay: 0.025 }, 0.25, rng);
  // 余韻の「シャー」というきらめき（密なモードの集まりを雑音で近似）
  addNoise(L, R, sr, { type: 'bandpass', f: 6200 * pitch, q: 0.9, level: 0.05 * v, decay: 0.45 }, 1, rng);
  // 二枚が完全には同時に当たらない（2〜6ms のずれ）
  const dly = Math.round((0.002 + 0.004 * rng()) * sr);
  const g2 = 0.5 + 0.2 * rng();
  for (let i = len - 1; i >= dly; i--) {
    L[i] += L[i - dly] * g2;
    R[i] += R[i - dly] * g2;
  }
  // 末尾フェード
  const fade = Math.round(0.4 * sr);
  for (let i = 0; i < fade; i++) {
    const g = i / fade;
    L[len - 1 - i] *= g;
    R[len - 1 - i] *= g;
  }
  // 正規化（強打で 1.0 付近）＋ ベロシティ
  let peak = 1e-9;
  for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const g = (v ** 1.1) / peak * (0.55 + 0.45 * v ** 0.6);
  for (let i = 0; i < len; i++) { L[i] *= g; R[i] *= g; }
  return [L, R];
}

// ---------------------------------------------------------------- 残響（堂内の響き）: 初期反射＋高域ほど早く減衰する後部残響
export const REVERBS = {
  hondo: { name: '本堂（木造の広間）', rt: 2.3, pre: 0.016, hf: 6000, hfHalf: 0.45, er: 12, erSpan: 0.07 },
  shodo: { name: '小堂・和室', rt: 0.85, pre: 0.005, hf: 4800, hfHalf: 0.25, er: 10, erSpan: 0.035 },
  garan: { name: '大伽藍', rt: 4.4, pre: 0.032, hf: 7500, hfHalf: 0.9, er: 14, erSpan: 0.11 },
  yamadera: { name: '山寺（屋外・山びこ）', rt: 0.7, pre: 0.008, hf: 7000, hfHalf: 0.3, er: 5, erSpan: 0.05, echoes: [[0.34, 0.22], [0.78, 0.1], [1.3, 0.04]] },
};

export function makeImpulseResponse(sr, preset, seed = 7) {
  const P = typeof preset === 'string' ? REVERBS[preset] : preset;
  const rng = mulberry32(seed);
  const echoEnd = P.echoes ? Math.max(...P.echoes.map((e) => e[0])) + 0.4 : 0;
  const len = Math.round((Math.max(P.rt * 1.4, echoEnd) + P.pre) * sr);
  const out = [new Float32Array(len), new Float32Array(len)];
  for (let ch = 0; ch < 2; ch++) {
    const y = out[ch];
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr - P.pre;
      if (t < 0) continue;
      const fadeIn = Math.min(1, t / (P.erSpan * 0.9));
      const amp = Math.exp((-6.9 * t) / P.rt) * fadeIn * fadeIn;
      const fcut = Math.max(250, P.hf * 2 ** (-t / P.hfHalf));
      const a = Math.exp((-TAU * fcut) / sr);
      lp = (1 - a) * (rng() * 2 - 1) + a * lp;
      y[i] = lp * amp * (1 + 0.6 * (fcut / P.hf)); // 一極 LPF の目減り補正
    }
    for (let k = 0; k < P.er; k++) {
      const t = P.pre + rng() * P.erSpan;
      const i = Math.round(t * sr);
      if (i < len) y[i] += (rng() < 0.5 ? -1 : 1) * 0.9 * Math.exp(-(t - P.pre) / (P.erSpan * 0.8)) * (0.4 + 0.6 * rng());
    }
    for (const [et, eg] of P.echoes ?? []) {
      for (let k = 0; k < 24; k++) {
        const t = et + rng() * 0.05 + ch * 0.004;
        const i = Math.round(t * sr);
        if (i < len) y[i] += (rng() < 0.5 ? -1 : 1) * eg * (0.3 + 0.7 * rng());
      }
    }
  }
  // 末尾フェード
  const fade = Math.round(Math.min(0.3, P.rt * 0.2) * sr);
  for (let ch = 0; ch < 2; ch++) for (let i = 0; i < fade; i++) out[ch][len - 1 - i] *= i / fade;
  return out;
}
