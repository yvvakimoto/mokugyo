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
    id: 'mokugyo_l', name: '大木魚', reading: 'おおもくぎょ', key: 'S', code: 'KeyS', kind: 'modal', pitched: true,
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
    id: 'mokugyo', name: '木魚', reading: 'もくぎょ', key: 'D', code: 'KeyD', kind: 'modal', pitched: true,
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
    id: 'hyoshigi', name: '拍子木', reading: 'ひょうしぎ', key: 'A', code: 'KeyA', kind: 'modal', pitched: true,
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
    id: 'keisu', name: '鏧子', reading: 'けいす', key: 'K', code: 'KeyK', kind: 'modal', pitched: true,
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
    id: 'rin', name: 'りん', reading: 'りん', key: 'J', code: 'KeyJ', kind: 'modal', pitched: true,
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
    id: 'inkin', name: '引磬', reading: 'いんきん', key: 'L', code: 'KeyL', kind: 'modal', pitched: true,
    desc: '柄の付いた小さな鈴。金属棒で打つ高く鋭い音',
    f0: 1490,
    modes: bowlModes([1, 0.5, 0.3, 0.16, 0.08], [2.6, 1.3, 0.75, 0.45, 0.3], [2.2, 3.6, 4.8, 5.5, 6.2]),
    fc: [6000, 11000], tc: [0.0003, 0.00015], sizeTau: 0.8,
    velCurve: 1.15, freqJitter: 0.001, ampJitter: 0.1,
    noises: [{ type: 'highpass', f: 7000, q: 0.7, level: 0.09, decay: 0.0015 }],
    pulse: 0.0, gain: 0.28, pan: -0.28,
  },
  {
    id: 'nyohachi', name: '鐃鈸', reading: 'にょうはち', key: 'U', code: 'KeyU', kind: 'buffer', render: 'cymbal', pitched: true,
    desc: '二枚を打ち合わせるシンバル。「ジャーン」',
    gain: 0.6, pan: -0.2, slow: true, // 描画が重い（1 枚 1 秒ほど）ので、他の音の後に用意する
  },
  {
    id: 'taiko', name: '法鼓', reading: 'ほうく（太鼓）', key: 'F', code: 'KeyF', kind: 'modal', pitched: true,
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
    id: 'bonsho', name: '梵鐘', reading: 'ぼんしょう', key: ';', code: 'Semicolon', kind: 'modal', pitched: true,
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
  // ---- ここから下は事前に描画する音（kind: 'buffer'）。render は BUFFER_RENDERERS の名前。
  //      variants: 変種の数 / choke: 鳴らし直すと前の音を止める（口や貝はひとつ）/ rateJitter: 毎打の再生速度のゆらぎ
  {
    id: 'horagai', name: '法螺貝', reading: 'ほらがい', key: 'E', code: 'KeyE', kind: 'buffer', render: 'horagai', pitched: true,
    desc: '山伏が吹く貝のラッパ。「ブオォー」',
    f0: 220, variants: 2, choke: true, gain: 0.4, pan: 0.1,
  },
  {
    id: 'juzu', name: '数珠', reading: 'じゅず', key: 'Q', code: 'KeyQ', kind: 'buffer', render: 'juzu', pitched: true,
    desc: '珠を擦り合わせる「ジャッ」。細かい刻みに',
    variants: 4, rateJitter: 0.02, gain: 0.5, pan: 0.25,
  },
  {
    id: 'shakujo', name: '錫杖', reading: 'しゃくじょう', key: 'W', code: 'KeyW', kind: 'buffer', render: 'shakujo', pitched: true,
    desc: '杖を突くと頭の輪が鳴る。「シャリン」',
    variants: 3, rateJitter: 0.008, gain: 0.6, pan: -0.15,
  },
  {
    id: 'om', name: 'おーん', reading: '唱和（オーム）', key: 'I', code: 'KeyI', kind: 'buffer', render: 'om', pitched: true,
    desc: '僧侶たちの低い唱和。「おーーん」',
    f0: 110, variants: 2, choke: true, gain: 0.48, pan: 0.0,
  },
  {
    id: 'katsu', name: '喝！', reading: 'かつ', key: 'O', code: 'KeyO', kind: 'buffer', render: 'katsu', pitched: true,
    desc: '人間離れしたハイトーンの絶叫。「カァァーーッツ！」',
    variants: 3, choke: true, gain: 0.72, pan: 0.05,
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

// ================================================================ 事前描画する音の共通部品（法螺貝・数珠・錫杖・声）
const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

function noiseBuf(n, rng) {
  const b = new Float32Array(n);
  for (let i = 0; i < n; i++) b[i] = rng() * 2 - 1;
  return b;
}

/** ゆっくりした不規則なゆらぎ（息・唇・喉の揺れ）。-1..1 程度 */
function wander(rng, rates) {
  const ph = rates.map(() => rng() * TAU);
  const fr = rates.map((r) => r * (0.8 + 0.4 * rng()));
  return (t) => {
    let s = 0;
    for (let i = 0; i < fr.length; i++) s += Math.sin(TAU * fr[i] * t + ph[i]);
    return s / fr.length;
  };
}

/** 等パワーのパン（p: -1 左 .. +1 右） */
function panGains(p) {
  const a = (clamp(p, -1, 1) + 1) * Math.PI * 0.25;
  return [Math.cos(a), Math.sin(a)];
}

/** 末尾フェード → ピーク正規化 → ベロシティ（鐃鈸と同じ曲線。強打で 1.0 付近） */
function finishBuffer(L, R, sr, v, fadeSec) {
  const len = L.length;
  const fade = Math.min(len, Math.round(fadeSec * sr));
  for (let i = 0; i < fade; i++) {
    const g = i / fade;
    L[len - 1 - i] *= g;
    R[len - 1 - i] *= g;
  }
  let peak = 1e-9;
  for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const g = (v ** 1.1) / peak * (0.55 + 0.45 * v ** 0.6);
  for (let i = 0; i < len; i++) { L[i] *= g; R[i] *= g; }
  return [L, R];
}

// ---------------------------------------------------------------- 法螺貝: 唇の振動で鳴らす円錐管（金管と同じ仕組み）
//  - 吹き始めは唇が定まらず、下からしゃくり上げて音程に乗る（「ブ」）
//  - 強く吹くほど唇が打ち合うように閉じ、倍音が増える（金管的な明るさの増加）
//  - 貝殻の内部の共鳴が「オ」に近い色を付ける
//  - 息が尽きると音量と一緒に音程も落ちる（「ォー↘」）
export const HORAGAI_SECONDS = 3.0;
const HORAGAI_F0 = 220; // INSTRUMENTS の f0 と同じ

export function renderHoragai(sr, velocity = 0.7, seed = 1, tune = 0) {
  const rng = mulberry32(seed * 6151 + 29);
  const v = clamp(velocity, 0.02, 1);
  const pitch = 2 ** (tune / 12);
  const f0 = HORAGAI_F0 * pitch;
  const len = Math.round(HORAGAI_SECONDS * sr);
  const L = new Float32Array(len);
  const R = new Float32Array(len);

  const blow = 1.95 + 0.5 * v + 0.15 * rng(); // 息を吹き込んでいる時間
  const rel = 0.32; // 息が尽きて落ちていく時間
  const att = 0.11 - 0.05 * v;
  const scoop = 2.2 + 1.6 * rng(); // しゃくり上げ（半音）
  const fall = 3.2 + 2.3 * rng(); // 吹き終わりの落ち（半音）
  const vibHz = 4.8 + 0.8 * rng();
  const vibPh = rng() * TAU;
  const lip = wander(rng, [0.6, 1.7, 3.1]);
  const lipFast = wander(rng, [19, 31, 47]);
  const breath = wander(rng, [0.9, 2.3, 4.7]);

  // 貝殻の共鳴（中心周波数, 半値幅, 強さ）
  const sk = pitch ** 0.6;
  const shell = [[500, 140, 2.4], [1090, 200, 1.5], [2300, 380, 0.9], [3500, 600, 0.45]].map(([f, w, g]) => [f * sk, w * sk, g]);
  const shellGain = (f) => {
    let h = 0.55;
    for (const [fc, w, g] of shell) { const x = (f - fc) / w; h += g / (1 + x * x); }
    const y = f / (5200 * sk);
    return h / (1 + y * y * y * y);
  };

  const K = clamp(Math.floor((7500 * pitch ** 0.5) / f0), 8, 40);
  const pL = new Float64Array(K + 1);
  const pR = new Float64Array(K + 1);
  for (let k = 1; k <= K; k++) {
    const w = (k <= 3 ? 0.1 : 0.45) * (rng() * 2 - 1);
    pL[k] = 1 - w; pR[k] = 1 + w;
  }

  const envAt = (t) => {
    const up = smooth(t / att);
    const swell = 0.7 + 0.3 * smooth(t / (0.45 * blow));
    const sag = 1 - 0.14 * smooth((t - 0.6 * blow) / (0.4 * blow));
    const down = 1 - smooth((t - blow) / rel);
    return up * swell * sag * down * down * (1 + 0.05 * breath(t));
  };
  const semisAt = (t) =>
    -scoop * Math.exp(-t / 0.04)
    + 0.45 * Math.exp(-t / 0.035) * lipFast(t) // 吹き始めの唇のばたつき
    + 0.1 * (0.3 + 0.7 * smooth((t - 0.4) / 0.9)) * (0.6 + 0.6 * v) * Math.sin(TAU * vibHz * t + vibPh)
    + 0.07 * lip(t)
    - fall * smooth((t - (blow - 0.14)) / (rel + 0.14)) ** 1.4;

  const B = 32;
  const g0 = new Float64Array(K + 1);
  const g1 = new Float64Array(K + 1);
  const envs = new Float32Array(len); // 息の雑音用
  const buzz = new Float32Array(len);
  const fill = (t, g) => {
    const e = envAt(t);
    const f = f0 * 2 ** (semisAt(t) / 12);
    const bright = clamp(e ** 1.3 * (0.12 + 0.88 * v), 0, 1) * (1 + 0.7 * Math.exp(-t / 0.06));
    const fb = lerp(150, 820, Math.min(1.15, bright)) * pitch ** 0.5;
    for (let k = 1; k <= K; k++) {
      const fk = k * f;
      g[k] = fk < sr * 0.45 ? e * Math.exp(-(fk - f) / fb) * shellGain(fk) : 0;
    }
    return [f, e];
  };
  let [fA, eA] = fill(0, g0);
  let ph = 0;
  for (let i = 0; i < len; i += B) {
    const n = Math.min(B, len - i);
    const [fB, eB] = fill((i + n) / sr, g1);
    for (let j = 0; j < n; j++) {
      const x = j / n;
      ph += (TAU * (fA + (fB - fA) * x)) / sr;
      if (ph > TAU) ph -= TAU;
      const s1 = Math.sin(ph);
      const c2 = 2 * Math.cos(ph);
      let sp = 0, s = s1, l = 0, r = 0;
      for (let k = 1; k <= K; k++) {
        const g = (g0[k] + (g1[k] - g0[k]) * x) * s;
        l += g * pL[k]; r += g * pR[k];
        const sn = c2 * s - sp; sp = s; s = sn;
      }
      L[i + j] = l; R[i + j] = r;
      envs[i + j] = eA + (eB - eA) * x;
      buzz[i + j] = 0.6 + 0.4 * s1;
    }
    g0.set(g1); fA = fB; eA = eB;
  }

  // 息の雑音（管を抜ける風の音。唇の開閉で脈打つ）＋吹き始めの「フッ」
  const nLvl = 0.1 + 0.08 * (1 - v);
  for (const [buf, seedMul] of [[L, 1], [R, 2]]) {
    const nz = noiseBuf(len, mulberry32(seed * 131 + seedMul));
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      nz[i] *= envs[i] ** 0.6 * buzz[i] * nLvl + 0.22 * smooth(t / 0.012) * Math.exp(-t / 0.045);
    }
    filterInPlace(nz, biquadCoeffs('bandpass', 1500 * sk, 0.7, sr));
    for (let i = 0; i < len; i++) buf[i] += nz[i];
  }
  return finishBuffer(L, R, sr, v, 0.08);
}

// ---------------------------------------------------------------- 数珠: 手のひらで擦り合わせた珠どうしの無数の小さな衝突
//  珠ひとつひとつを短く鳴る共振器とし、衝突（インパルス）を確率的に降らせる（シェイカーの物理モデル）
export const JUZU_SECONDS = 0.32;

export function renderJuzu(sr, velocity = 0.7, seed = 1, tune = 0) {
  const rng = mulberry32(seed * 4447 + 71);
  const v = clamp(velocity, 0.02, 1);
  const pitch = 2 ** (tune / 12);
  const len = Math.round(JUZU_SECONDS * sr);
  const L = new Float32Array(len);
  const R = new Float32Array(len);
  const nyq = sr * 0.45;
  const fc = lerp(3200, 13000, v ** 1.1); // 強く擦るほど硬く当たり、明るい
  const tauR = 0.0025 + 0.0025 * rng(); // 擦り始めの立ち上がり
  const tau = lerp(0.024, 0.042, v) * (0.85 + 0.3 * rng());
  const back = 0.045 + 0.03 * rng(); // 手が戻るときの二度目の「ジャ」
  const backLvl = 0.25 + 0.4 * rng();
  const total = Math.round(lerp(90, 420, v) * (0.85 + 0.3 * rng()));

  // 珠（小さい珠 12 個＋親珠 2 個）
  const beads = [];
  for (let k = 0; k < 14; k++) {
    const big = k >= 12;
    const f = pitch * (big ? 1250 + 500 * rng() : 2100 * (9800 / 2100) ** ((k + rng()) / 12));
    beads.push({ f: Math.min(f, nyq), q: big ? 7 + 4 * rng() : 9 + 14 * rng(), pan: (rng() * 2 - 1) * 0.7, ex: new Float32Array(len), w: big ? 0.7 : 1 });
  }
  const start = Math.round(0.001 * sr);
  const hiss = new Float32Array(len); // 擦れる音の包絡
  for (let n = 0; n < total; n++) {
    const second = rng() < backLvl / (1 + backLvl);
    const t = (second ? back : 0) - tauR * Math.log(Math.max(1e-9, rng())) - tau * (second ? 0.7 : 1) * Math.log(Math.max(1e-9, rng()));
    const i = start + Math.round(t * sr);
    if (t > 0.22) continue;
    const b = beads[Math.floor(rng() * beads.length)];
    // 遅れて当たる珠ほど勢いがない
    const a = (0.35 + 0.65 * rng()) * (rng() < 0.5 ? -1 : 1) * (second ? 0.75 : 1) * Math.exp(-(t - (second ? back : 0)) / (2.5 * tau));
    b.ex[i] += a;
    hiss[i] += Math.abs(a);
  }
  for (const b of beads) {
    // 帯域通過フィルタのインパルス応答の大きさをそろえてから、当たりの硬さで重み付け
    const w0 = (TAU * b.f) / sr;
    const g = (b.q / Math.sin(w0)) * malletWeight(b.f, fc) * b.w;
    filterInPlace(b.ex, biquadCoeffs('bandpass', b.f, b.q, sr));
    const [gl, gr] = panGains(b.pan);
    for (let i = 0; i < len; i++) { const y = b.ex[i] * g; L[i] += y * gl; R[i] += y * gr; }
  }
  // 珠が擦れる「ジャ」という雑音（衝突の密度に沿う）
  let e = 0;
  const k = Math.exp(-1 / (0.004 * sr));
  for (let i = 0; i < len; i++) { e = e * k + hiss[i] * (1 - k) * 40; hiss[i] = e; }
  const hLvl = 0.05 + 0.08 * v;
  for (const [buf, s] of [[L, 5], [R, 6]]) {
    const nz = noiseBuf(len, mulberry32(seed * 977 + s));
    for (let i = 0; i < len; i++) nz[i] *= hiss[i] * hLvl;
    filterInPlace(nz, biquadCoeffs('highpass', Math.min(nyq, lerp(4200, 6500, v) * pitch ** 0.5), 0.8, sr));
    for (let i = 0; i < len; i++) buf[i] += nz[i];
  }
  return finishBuffer(L, R, sr, v, 0.03);
}

// ---------------------------------------------------------------- 錫杖: 杖を突く「トン」＋頭の輪に掛かった遊環（金属の輪）が跳ねて鳴る「シャリン」
//  輪の曲げ振動は非調和（面内: 1, 2.83, 5.42, 8.77 …。面外はわずかに低く、対でうなる）
//  輪は突いた衝撃で跳ね、だんだん間隔を詰めながら何度もぶつかる
export const SHAKUJO_SECONDS = 1.2;
const RING_MODES = [[1, 1], [2.83, 0.85], [5.42, 0.6], [8.77, 0.35]];
const RING_OUT = [0.973, 0.987, 0.992, 0.995];

export function renderShakujo(sr, velocity = 0.7, seed = 1, tune = 0) {
  const rng = mulberry32(seed * 3301 + 53);
  const v = clamp(velocity, 0.02, 1);
  const pitch = 2 ** (tune / 12);
  const len = Math.round(SHAKUJO_SECONDS * sr);
  const L = new Float32Array(len);
  const R = new Float32Array(len);
  const nyq = sr * 0.45;
  const fc = lerp(3500, 14000, v ** 1.1);
  const t0 = 0.003;
  const sizes = [1.0, 1.035, 0.96, 1.07, 0.84, 1.19]; // 六つの輪（少しずつ大きさが違う）
  const chink = new Float32Array(len); // 金属どうしが当たる瞬間の雑音の包絡
  const head = new Float32Array(len); // 輪が当たる相手（杖の頭の金具）への励振

  sizes.forEach((size, j) => {
    const f1 = (pitch * 2080 * (1 + 0.02 * gauss(rng))) / size;
    const tau1 = (0.07 + 0.09 * rng()) * size;
    const pan = (j % 2 ? 1 : -1) * (0.25 + 0.5 * rng());
    const [gl, gr] = panGains(pan);
    // 衝突の時刻表: 最初の衝撃 → 跳ねながら間隔が詰まる
    const ex = new Float32Array(len);
    let t = t0 + 0.014 * rng();
    let d = lerp(0.03, 0.075, rng()) * (0.65 + 0.55 * v);
    let a = 0.55 + 0.45 * rng();
    const maxHits = Math.round(lerp(2.6, 7, v) + rng());
    for (let n = 0; n < maxHits && a > 0.05 && d > 0.003; n++) {
      const i = Math.round(t * sr);
      if (i >= len) break;
      const s = rng() < 0.5 ? -a : a;
      ex[i] += s;
      head[i] += s;
      chink[i] += a;
      t += d * (0.85 + 0.3 * rng());
      d *= 0.58 + 0.2 * rng();
      a *= 0.66 + 0.26 * rng();
    }
    const tmp = new Float32Array(len);
    RING_MODES.forEach(([r, amp], m) => {
      for (const out of [1, RING_OUT[m]]) {
        const f = f1 * r * out * (1 + 0.004 * gauss(rng));
        if (f > nyq) continue;
        const tauM = tau1 * r ** -0.55 * (0.8 + 0.4 * rng());
        const q = Math.PI * f * tauM;
        const w0 = (TAU * f) / sr;
        const g = (q / Math.sin(w0)) * amp * malletWeight(f, fc) * (0.6 + 0.6 * rng()) * 0.5;
        tmp.set(ex);
        filterInPlace(tmp, biquadCoeffs('bandpass', f, q, sr));
        const w = 0.25 * (rng() * 2 - 1);
        for (let i = 0; i < len; i++) { const y = tmp[i] * g; L[i] += y * gl * (1 - w); R[i] += y * gr * (1 + w); }
      }
    });
  });

  // 杖の頭の金具（輪より大きく、短く鳴る）
  {
    const tmp = new Float32Array(len);
    for (const [f, tauM, amp] of [[760, 0.05, 0.5], [1230, 0.06, 0.6], [1810, 0.045, 0.45], [2950, 0.03, 0.3]]) {
      const ff = f * pitch * (1 + 0.01 * gauss(rng));
      const q = Math.PI * ff * tauM;
      const g = (q / Math.sin((TAU * ff) / sr)) * amp * malletWeight(ff, fc) * 0.3;
      tmp.set(head);
      filterInPlace(tmp, biquadCoeffs('bandpass', ff, q, sr));
      for (let i = 0; i < len; i++) { L[i] += tmp[i] * g; R[i] += tmp[i] * g; }
    }
  }
  // 当たる瞬間の「チッ」
  {
    let e = 0;
    const k = Math.exp(-1 / (0.0012 * sr));
    for (let i = 0; i < len; i++) { e = e * k + chink[i]; chink[i] = e; }
    for (const [buf, s] of [[L, 3], [R, 4]]) {
      const nz = noiseBuf(len, mulberry32(seed * 613 + s));
      for (let i = 0; i < len; i++) nz[i] *= chink[i] * 0.28 * v ** 0.5;
      filterInPlace(nz, biquadCoeffs('highpass', 5500, 0.7, sr));
      for (let i = 0; i < len; i++) buf[i] += nz[i];
    }
  }
  // 杖の石突きが地面を突く「トン」（木の柄の鈍い胴鳴り＋低い衝撃）
  {
    const g = 1.5 * (0.5 + 0.5 * v);
    const p3 = pitch ** 0.3;
    const i0 = Math.round(t0 * sr);
    const thud = [[92, 0.055, 1.0, 0.5], [318, 0.022, 0.5, 0], [655, 0.013, 0.32, 0], [1120, 0.008, 0.2, 0]];
    for (const [f, tauM, amp, glide] of thud) {
      const n = Math.min(len - i0, Math.ceil(tauM * 8 * sr));
      const a = amp * malletWeight(f * p3, lerp(300, 1200, v)) * g * (0.85 + 0.3 * rng());
      let ph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        ph += (TAU * f * p3 * (1 + glide * Math.exp(-t / 0.012))) / sr;
        const y = Math.sin(ph) * Math.exp(-t / tauM) * Math.min(1, t / 0.0015) * a;
        L[i0 + i] += y; R[i0 + i] += y;
      }
    }
    const nz = noiseBuf(Math.round(0.08 * sr), rng);
    for (let i = 0; i < nz.length; i++) nz[i] *= Math.exp(-i / (0.009 * sr)) * 0.5 * g * v ** 0.5;
    filterInPlace(nz, biquadCoeffs('lowpass', 520 * p3, 0.7, sr));
    for (let i = 0; i < nz.length; i++) { L[i0 + i] += nz[i]; R[i0 + i] += nz[i]; }
  }
  return finishBuffer(L, R, sr, v, 0.15);
}

// ---------------------------------------------------------------- 声: 声門の波（Rosenberg 型の流量の微分）→ 直列のフォルマント共振器（Klatt 型）
/**
 * out[i0..i1) に声を加算する。ctl(t, c) が 32 サンプルごとに制御値 c を更新する。
 *  c.f0 基本周波数 / c.voice 声帯の振動の強さ / c.asp 息の雑音 / c.amp 出力の大きさ
 *  c.oq 声門の開いている割合（小さいほど張った声）/ c.tilt 声門波の高域の落ち始め(Hz。弱い声ほど低い)
 *  c.rough 一周期おきの乱れ（がなり声）/ c.F, c.B フォルマントの周波数と帯域幅(Hz)
 * sync を渡すと、声門が開いている間だけ大きくなる包絡（声門の脈に同期した息の乱流用）を書き込む
 */
function renderVocal(out, sr, rng, i0, i1, ctl, jitter = 0.006, shimmer = 0.03, sync = null) {
  const NF = 5;
  const c = { f0: 110, voice: 1, asp: 0, amp: 0, oq: 0.6, tilt: 3000, rough: 0, F: new Float64Array(NF), B: new Float64Array(NF) };
  const A = new Float64Array(NF), Bc = new Float64Array(NF), Cc = new Float64Array(NF);
  const y1 = new Float64Array(NF), y2 = new Float64Array(NF);
  let ph = 0, jit = 1, shim = 1, odd = false, lp = 0, lp2 = 0, ampPrev = 0;
  for (let i = i0; i < i1; i += 32) {
    ctl((i - i0) / sr, c);
    for (let k = 0; k < NF; k++) {
      const r = Math.exp((-Math.PI * c.B[k]) / sr);
      Cc[k] = -r * r;
      Bc[k] = 2 * r * Math.cos((TAU * Math.min(c.F[k], sr * 0.45)) / sr);
      A[k] = 1 - Bc[k] - Cc[k];
    }
    const dt0 = c.f0 / sr;
    const tiltA = 1 - Math.exp((-TAU * c.tilt) / sr);
    const oq = c.oq, tp = oq * 0.68, tn = oq - tp;
    const end = Math.min(i1, i + 32);
    const dAmp = (c.amp - ampPrev) / (end - i);
    for (let n = i; n < end; n++) {
      const dt = dt0 * jit;
      ph += dt;
      if (ph >= 1) {
        ph -= 1;
        odd = !odd;
        jit = 1 + gauss(rng) * jitter + (odd ? 0.05 : -0.05) * c.rough;
        shim = (1 + gauss(rng) * shimmer) * (odd ? 1 - c.rough : 1);
      }
      let e;
      if (ph < tp) e = (tn / tp) * Math.sin((Math.PI * ph) / tp);
      else if (ph < oq) e = -Math.sin((0.5 * Math.PI * (ph - tp)) / tn);
      else e = 0;
      // 声門が閉じる瞬間の段差を帯域制限する（polyBLEP）
      const d = ph - oq;
      if (d >= 0 && d < dt) { const x = 1 - d / dt; e -= 0.5 * x * x; }
      else if (d < 0 && d > -dt) { const x = 1 + d / dt; e += 0.5 * x * x; }
      let x = e * shim * c.voice + (rng() * 2 - 1) * c.asp * (ph < oq ? 1 : 0.35);
      lp += tiltA * (x - lp);
      lp2 += tiltA * (lp - lp2);
      x = lp2;
      for (let k = 0; k < NF; k++) {
        const y = A[k] * x + Bc[k] * y1[k] + Cc[k] * y2[k];
        y2[k] = y1[k]; y1[k] = y; x = y;
      }
      ampPrev += dAmp;
      out[n] += x * ampPrev;
      if (sync) sync[n] = (ph < oq ? Math.sin((Math.PI * ph) / oq) ** 2 : 0.06) * shim * c.voice * ampPrev;
    }
  }
}

// ---------------------------------------------------------------- おーん: 僧侶たちの低い唱和。母音「お」から鼻に抜ける「ん」へ
export const OM_SECONDS = 2.7;
const OM_F0 = 110;
// 第3〜5フォルマントを寄せて、読経の声らしい「鳴り」（歌手のフォルマント）を作る
const VOWEL_O = { F: [470, 790, 2500, 2950, 3500], B: [70, 80, 120, 150, 200] };
const NASAL_N = { F: [255, 1150, 2250, 3300, 4100], B: [70, 260, 320, 400, 500] };

export function renderOm(sr, velocity = 0.7, seed = 1, tune = 0) {
  const rng = mulberry32(seed * 5231 + 11);
  const v = clamp(velocity, 0.02, 1);
  const pitch = 2 ** (tune / 12);
  const len = Math.round(OM_SECONDS * sr);
  const L = new Float32Array(len);
  const R = new Float32Array(len);
  // 導師（中央）＋左右の僧＋一オクターブ下の低い声
  const monks = [
    { st: 0, pan: 0, g: 1, tract: 1 },
    { st: -0.1 - 0.06 * rng(), pan: -0.6, g: 0.7, tract: 0.955 },
    { st: 0.09 + 0.07 * rng(), pan: 0.6, g: 0.7, tract: 1.05 },
    { st: -12 + 0.05, pan: 0.15, g: 0.5, tract: 0.92 },
  ];
  const tmp = new Float32Array(len);
  monks.forEach((mk, j) => {
    const delay = j === 0 ? 0 : 0.01 + 0.05 * rng();
    const tO = 0.95 + 0.25 * rng() + 0.1 * v; // 「お」を伸ばす長さ
    const tMorph = 0.2 + 0.1 * rng();
    const tEnd = 2.0 + 0.1 * rng() - delay;
    const relT = 0.45;
    const vibHz = 4.6 + 0.9 * rng();
    const vibPh = rng() * TAU;
    const drift = wander(rng, [0.5, 1.3, 2.9]);
    const flut = wander(rng, [0.8, 2.1]);
    const tk = mk.tract * pitch ** 0.15;
    const base = OM_F0 * pitch * 2 ** (mk.st / 12);
    tmp.fill(0);
    renderVocal(tmp, sr, rng, Math.round(delay * sr), len, (t, c) => {
      const m = smooth((t - tO) / tMorph); // 0:「お」 1:「ん」
      const semis = -1.3 * Math.exp(-t / 0.05) + 0.09 * smooth((t - 0.4) / 0.8) * Math.sin(TAU * vibHz * t + vibPh)
        + 0.07 * drift(t) - 0.5 * smooth((t - tEnd) / relT);
      c.f0 = base * 2 ** (semis / 12);
      const rel = 1 - smooth((t - tEnd) / relT);
      c.voice = 1;
      c.amp = smooth(t / 0.09) * (0.8 + 0.2 * smooth(t / 0.5)) * lerp(1, 1.0, m) * rel * rel * (1 + 0.04 * flut(t));
      c.asp = 0.015 + 0.08 * Math.exp(-t / 0.05) + 0.03 * (1 - rel);
      c.oq = lerp(0.72, 0.48, v) + 0.1 * m;
      const tilt = lerp(700, 5200, v ** 1.4);
      c.tilt = tilt * (Math.min(tilt, 650) / tilt) ** m;
      const open = 0.75 + 0.25 * smooth(t / 0.07); // 口が開いていく
      for (let k = 0; k < 5; k++) {
        c.F[k] = lerp(VOWEL_O.F[k] * (k === 0 ? open : 1), NASAL_N.F[k], m) * tk;
        c.B[k] = lerp(VOWEL_O.B[k], NASAL_N.B[k], m);
      }
    }, 0.005, 0.03);
    const [gl, gr] = panGains(mk.pan);
    for (let i = 0; i < len; i++) { L[i] += tmp[i] * mk.g * gl; R[i] += tmp[i] * mk.g * gr; }
  });
  return finishBuffer(L, R, sr, v, 0.1);
}

// ---------------------------------------------------------------- 喝！: 人間離れしたハイトーンの絶叫「カァァーーッ…ツ！」
//  /k/ の破裂 → 地声の「カ」 → 裏返って突き抜ける高い叫び（速く深くなるビブラート）→ 最後にしゃくり上げるか落ちる → 「ツ！」
//  声帯の乱れ（一周期おきの乱れ＝倍周期）、仮声帯のがなり、1 オクターブ下と 5 度上の「もう一人」、
//  マイクとアンプが歪んだような飽和で、人の声でありながら人でない感じにする
export const KATSU_SECONDS = 2.1; // 最大の長さ（実際の長さは強さで変わる）
/**
 * ざらつき（grit）の既定値。0 = これまでの音、3 = 最大。renderKatsu の第 5 引数 { grit } でも指定できる。
 * 上げるほど: 声門の脈に同期した 3〜9kHz の乱流、倍周期の乱れ、仮声帯のばりばり、アンプの歪みの「ジリジリ」、
 * 声の一瞬のひび割れ、が増える
 */
export const KATSU_GRIT = 3;

/**
 * 鼻腔共鳴（nasal）の既定値。0 = これまでの音、3 = 最大。renderKatsu の第 5 引数 { nasal } でも指定できる。
 * 上げるほど: 3〜4kHz に寄せた鋭いフォルマントの束（トゥワング）、鼻腔の共鳴（2.5k・3.9kHz 付近）と
 * 反共鳴（1.4kHz 付近の谷）が強くなり、鼻に抜ける突き刺すような高音になる
 */
export const KATSU_NASAL = 3;

/**
 * 高域の雑音（air）の既定値。0 = これまでの音、3 = 最大。renderKatsu の第 5 引数 { air } でも指定できる。
 * grit の上にさらに重ねる: 声門の脈に同期した 5〜14kHz の息の乱流（歪みの前と後の両方）、声門を抜ける息、
 * アンプの最高域の「シャリシャリ」。どれも声の大きさと脈に従うので、声の無いところでは鳴らない
 */
export const KATSU_AIR = 3;

// 高域の雑音（air）の配分: 声門を抜ける息の増し / 歪みの前の乱流 / 歪みを通らない乱流 / アンプの最高域の潰れ
const AIR_ASP = 0.6, AIR_PRE = 2, AIR_POST = 4, AIR_FIZZ = 1.6;
export function renderKatsu(sr, velocity = 0.7, seed = 1, tune = 0, { grit = KATSU_GRIT, nasal = KATSU_NASAL, air = KATSU_AIR } = {}) {
  const gN = clamp(grit, 0, 4) / 3; // 0..1（3 で 1）
  const nN = clamp(nasal, 0, 4) / 3;
  const v0 = clamp(velocity, 0.02, 1);
  // 段階ごとの増え方を揃えるため少し寝かせる。弱い叫びほど息の雑音も控えめに（強いほど明るい、を保つ）
  const aN = (clamp(air, 0, 4) / 3) ** 0.75 * Math.sqrt(v0);
  const rng = mulberry32(seed * 2749 + 97);
  const v = clamp(velocity, 0.02, 1);
  const pitch = 2 ** (tune / 12);
  const tk = pitch ** 0.25;
  const iV = Math.round(0.004 * sr);
  const tV = 0.03; // 破裂から声が出るまで（有気音）
  const dChest = 0.06 + 0.03 * rng(); // 地声の「カ」
  const tJ = tV + dChest; // 裏返り始め
  const dJ = 0.055 + 0.02 * rng();
  const dS = lerp(0.5, 1.15, v) * (0.92 + 0.16 * rng()); // 叫びを伸ばす長さ
  const tC = tJ + dJ + dS; // 舌先で息を止める
  const dF = 0.11 + 0.05 * rng(); // 最後の音程の跳ね
  const rip = rng() < 0.5 ? 2.5 + 2 * rng() : -(5 + 4 * rng()); // しゃくり上げ or 落ち（半音）
  const fChest = lerp(250, 330, v) * pitch * (1 + 0.03 * gauss(rng));
  const fScream = lerp(700, 1050, v) * pitch * (1 + 0.02 * gauss(rng));
  const vibHz0 = 6.0 + 0.6 * rng();
  const tS = tC + 0.04 + 0.012 * rng(); // /ts/ の開放
  const len = Math.min(Math.round(KATSU_SECONDS * sr), Math.round((tS + 0.26) * sr));
  const L = new Float32Array(len);
  const R = new Float32Array(len);
  const raspSeed = [rng(), rng(), rng(), rng(), rng(), rng()];
  // 声のひび割れ（一瞬だけ声が途切れて裏返る）の時刻。ざらつきを上げると増える
  const gr = mulberry32(seed * 5519 + 41);
  const cracks = [];
  for (let n = Math.round(gN * (3 + 5 * v)); n > 0; n--) cracks.push([tJ + dJ + 0.08 + gr() * Math.max(0.05, dS - 0.2), 0.006 + 0.012 * gr(), 0.5 + 0.5 * gr()]);
  const crackAt = (t) => {
    let c = 0;
    for (const [tc, w, a] of cracks) { const x = (t - tc) / w; if (x > -3 && x < 3) c += a * Math.exp(-x * x); }
    return Math.min(1, c);
  };

  // 声の層: mult = 音程の倍率、layer = 0 主役 / 1 下の声 / 2 上の声
  const makeCtl = (mult, layer) => {
    let vibPh = 0;
    const r2 = mulberry32(seed * 811 + layer * 53 + 7);
    const rasp = wander(r2, [3.1, 7.3, 13.7]);
    return (t, c) => {
      const s = smooth((t - tJ) / dJ); // 0: 地声 1: 叫び
      const u = clamp((t - tJ - dJ) / dS, 0, 1);
      vibPh += (TAU * (vibHz0 + 1.6 * u) * 32) / sr;
      const vib = (0.2 + 1.0 * smooth(u / 0.7)) * (0.55 + 0.5 * v) * s * Math.sin(vibPh);
      const crack = gN ? crackAt(t) : 0;
      const semis = vib + 4 * crack
        + 1.0 * Math.exp(-Math.max(0, t - tJ - dJ) / 0.045) * s // 裏返った勢いで行き過ぎる
        + rip * smooth((t - (tC - dF)) / dF) ** 1.5;
      const f0 = fChest * (0.85 + 0.15 * smooth((t - tV) / 0.03)) * (fScream / fChest) ** s * 2 ** (semis / 12);
      c.f0 = f0 * mult;
      c.voice = smooth((t - tV + 0.006) / 0.014);
      c.asp = 0.03 + 0.5 * Math.exp(-Math.max(0, t - 0.004) / 0.014) + (0.07 + 0.13 * v) * s * (1 + AIR_ASP * aN); // 仮声帯を抜ける息
      const flip = Math.exp(-(((t - tJ - dJ * 0.5) / 0.018) ** 2)); // 裏返る瞬間に声が一瞬かすれる
      c.amp = (1 - 0.35 * flip) * (0.85 + 0.15 * u) * (1 - smooth((t - tC) / 0.02)) * (layer ? smooth((t - tJ) / 0.1) : 1) * (1 - 0.65 * crack);
      c.oq = lerp(0.46, 0.5 - 0.1 * v, s);
      c.tilt = lerp(lerp(2800, 6000, v), lerp(3600, 9500, v), s);
      // 声帯の乱れは出たり引っ込んだりする
      c.rough = clamp((0.12 + 0.3 * v) * (0.55 + 0.6 * rasp(t)) + (layer === 1 ? 0.3 : 0) + 0.2 * flip + gN * s * (0.12 + 0.2 * Math.abs(rasp(t * 1.7))) + 0.3 * crack, 0, 0.7 + 0.18 * gN);
      const k = smooth(t / 0.05); // 軟口蓋の閉鎖から /a/ へ
      const e = smooth((t - (tC - 0.035)) / 0.04); // /a/ から歯茎の閉鎖へ
      // 高い声では第1フォルマントを基本周波数に寄せる（大きく口を開ける）
      const F1 = lerp(lerp(420, 880, k) * tk, clamp(f0 * 1.06, 950 * tk, 1350 * tk), s);
      // 鼻腔共鳴: 喉の奥を絞って第3〜5フォルマントを 3〜4kHz に寄せ、鋭くする（トゥワング）。第1は少し下げる
      const tw = nN * (0.35 + 0.65 * s);
      c.F[0] = lerp(F1, 480 * tk, e) * (1 - 0.06 * tw);
      c.F[1] = lerp(lerp(lerp(1800, 1330, k), 1650, s), 1850, e) * tk * (1 + 0.06 * tw);
      c.F[2] = lerp(lerp(lerp(2150, 2700, k), 2900, s), 3000, tw) * tk;
      c.F[3] = lerp(lerp(3550, 3450, s), 3480, tw) * tk;
      c.F[4] = lerp(lerp(4500, 4150, s), 4000, tw) * tk;
      c.B[0] = lerp(95, 130, s); c.B[1] = lerp(105, 140, s); c.B[2] = lerp(170, 85, tw); c.B[3] = lerp(210, 95, tw); c.B[4] = lerp(300, 130, tw);
    };
  };
  const iEnd = Math.min(len, Math.round((tC + 0.06) * sr));
  const layers = [[1, 0, 1], [0.5 * 1.004, 1, 0.3 + 0.25 * v], [1.5 * 0.997, 2, 0.12 + 0.14 * v]].map(([mult, layer, g]) => {
    const b = new Float32Array(len);
    const sync = (gN || aN) && layer < 2 ? new Float32Array(len) : null;
    renderVocal(b, sr, mulberry32(seed * 1231 + layer * 17 + 3), iV, iEnd, makeCtl(mult, layer), 0.022 + 0.02 * gN, 0.09 + 0.1 * gN, sync);
    let p = 1e-9;
    for (let i = 0; i < len; i++) p = Math.max(p, Math.abs(b[i]));
    return [b, g / p, sync];
  });

  // 仮声帯のがなり（70〜100Hz くらいの不規則な震え）と、歪み（マイクとアンプの飽和）
  const drive = lerp(1.5, 6.5, v) * (1 + 0.9 * gN);
  const bias = 0.18 + 0.14 * gN; // 非対称に潰すほど偶数次の濁りが増える
  const sat = (x) => Math.tanh(drive * x + bias);
  const sat0 = Math.tanh(bias);
  const growlHz = 72 + 30 * raspSeed[0];
  const growlW = wander(mulberry32(seed * 97 + 5), [2.3, 5.9]);
  const mix = [[1, 1.25, 0.7], [1, 0.75, 1.3]]; // 下の声は左寄り、上の声は右寄り
  [L, R].forEach((out, ch) => {
    let gph = raspSeed[1] * TAU, prev = 0, pk = 1e-9;
    const x = new Float32Array(len);
    const buzz = gN || aN ? new Float32Array(len) : null; // 仮声帯の脈（ざらつきの粒をこの周期で束ねる）
    for (let i = 0; i < iEnd; i++) {
      let y = 0;
      for (let k = 0; k < 3; k++) y += layers[k][0][i] * layers[k][1] * mix[ch][k];
      const t = (i - iV) / sr;
      const s = smooth((t - tJ) / (dJ + 0.1));
      gph += (TAU * growlHz * (1 + 0.2 * growlW(t))) / sr;
      const g = 0.5 + 0.5 * Math.sin(gph);
      y *= 1 - Math.min(0.9, 0.2 + 0.35 * v + 0.3 * gN) * s * g * g;
      x[i] = y;
      pk = Math.max(pk, Math.abs(y));
      if (buzz) buzz[i] = s * (0.3 + 0.7 * (1 - g) ** 3);
    }
    if (nN) {
      // 鼻腔への分岐: 反共鳴（谷）と鼻腔の共鳴（山）を歪みの前の声に加える
      const z = Float32Array.from(x), p1 = Float32Array.from(x), p2 = Float32Array.from(x);
      filterInPlace(z, biquadCoeffs('bandpass', 1450 * tk, 2.5, sr));
      filterInPlace(p1, biquadCoeffs('bandpass', 2550 * tk, 6, sr));
      filterInPlace(p2, biquadCoeffs('bandpass', 3900 * tk, 7, sr));
      pk = 1e-9;
      for (let i = 0; i < len; i++) {
        x[i] += nN * (-0.75 * z[i] + 1.6 * p1[i] + 1.4 * p2[i]);
        pk = Math.max(pk, Math.abs(x[i]));
      }
    }
    // ざらつき: 声門の脈（主役と下の声）と仮声帯の脈に同期した乱流。歪みの前に混ぜて声と一体にする
    let hf = null;
    if (gN) {
      hf = noiseBuf(len, mulberry32(seed * 7103 + ch * 13 + 1));
      const s0 = layers[0][2], s1 = layers[1][2];
      for (let i = 0; i < len; i++) hf[i] *= (0.65 * s0[i] + 0.35 * s1[i]) * buzz[i];
      const hf2 = Float32Array.from(hf);
      filterInPlace(hf, biquadCoeffs('highpass', 3000 * tk, 0.9, sr));
      filterInPlace(hf2, biquadCoeffs('bandpass', 5600 * tk, 1.3, sr));
      for (let i = 0; i < len; i++) hf[i] += hf2[i] * 0.8;
      for (let i = 0; i < iEnd; i++) x[i] += hf[i] * pk * 0.75 * gN;
    }
    // 高域の雑音: 声門が開いている間だけ吹き出す 5kHz から上の息の乱流。鼻腔の鳴り（3〜4kHz）には被せない
    let sz = null;
    if (aN) {
      sz = noiseBuf(len, mulberry32(seed * 9341 + ch * 29 + 5));
      const s0 = layers[0][2], s1 = layers[1][2];
      for (let i = 0; i < len; i++) {
        // 地声の「カ」では控えめに、叫びに入ってから吹き出す。仮声帯の脈でも少し束ねる
        const sc = smooth(((i - iV) / sr - tJ) / (dJ + 0.1));
        sz[i] *= (0.7 * s0[i] + 0.3 * s1[i]) * (0.1 + 0.35 * sc + 0.55 * buzz[i]);
      }
      const sz2 = Float32Array.from(sz);
      filterInPlace(sz, biquadCoeffs('highpass', 5200 * tk, 0.8, sr));
      filterInPlace(sz, biquadCoeffs('highpass', 4600 * tk, 0.7, sr));
      filterInPlace(sz2, biquadCoeffs('bandpass', 8600 * tk, 1.0, sr));
      for (let i = 0; i < len; i++) sz[i] += sz2[i] * 1.2;
      for (let i = 0; i < iEnd; i++) x[i] += sz[i] * pk * AIR_PRE * aN;
    }
    for (let i = 0; i < iEnd; i++) {
      // 2 倍のオーバーサンプリングで折り返しを減らす
      const a = x[i] / pk;
      const y = 0.5 * (sat(0.5 * (prev + a)) + sat(a)) - sat0;
      prev = a;
      x[i] = y;
    }
    // マイクとスピーカーの色: 低域を切り、3kHz 付近を突き出し、超高域を丸める
    const pres = Float32Array.from(x);
    filterInPlace(pres, biquadCoeffs('bandpass', 3100 * tk, 1.1, sr));
    for (let i = 0; i < len; i++) x[i] += pres[i] * (0.5 + 0.5 * v);
    if (nN) {
      // 歪みで均された山と谷を、歪みの後でもう一度立てる（鼻に抜ける「キーン」という鳴り）
      const z = Float32Array.from(x), r1 = Float32Array.from(x), r2 = Float32Array.from(x);
      filterInPlace(z, biquadCoeffs('bandpass', 1400 * tk, 2, sr));
      filterInPlace(r1, biquadCoeffs('bandpass', 2750 * tk, 4.5, sr));
      filterInPlace(r2, biquadCoeffs('bandpass', 3800 * tk, 5, sr));
      for (let i = 0; i < len; i++) x[i] += nN * (-0.4 * z[i] + 1.0 * r1[i] + 0.9 * r2[i]);
    }
    if (gN) {
      // アンプの「ジリジリ」: 歪んだ音の高域だけをさらに潰した帯域＋歪みを通らない乱流を少し
      const fz = Float32Array.from(x);
      filterInPlace(fz, biquadCoeffs('highpass', 3800 * tk, 0.8, sr));
      for (let i = 0; i < len; i++) fz[i] = Math.tanh(fz[i] * 9) * Math.min(1, Math.abs(x[i]) * 3);
      filterInPlace(fz, biquadCoeffs('bandpass', 6200 * tk, 0.8, sr));
      for (let i = 0; i < len; i++) x[i] += fz[i] * 0.5 * gN + hf[i] * 0.9 * gN;
    }
    if (aN) {
      // アンプの最高域の「シャリシャリ」（歪んだ音の 5kHz から上をさらに潰す）＋歪みを通らない息の乱流
      const fz = Float32Array.from(x);
      filterInPlace(fz, biquadCoeffs('highpass', 5200 * tk, 0.8, sr));
      for (let i = 0; i < len; i++) fz[i] = Math.tanh(fz[i] * 14) * Math.min(1, (Math.abs(x[i]) * 2.5) ** 2) * (0.25 + 0.75 * smooth(((i - iV) / sr - tJ) / (dJ + 0.1)));
      filterInPlace(fz, biquadCoeffs('bandpass', 9000 * tk, 0.7, sr));
      filterInPlace(fz, biquadCoeffs('highpass', 5000 * tk, 0.7, sr));
      for (let i = 0; i < len; i++) x[i] += fz[i] * AIR_FIZZ * aN + Math.tanh(sz[i] * 4) * 0.25 * AIR_POST * aN; // 乱流の粒の頭は丸める（ピークを食わない）
    }
    filterInPlace(x, biquadCoeffs('highpass', 170, 0.7, sr));
    filterInPlace(x, biquadCoeffs('lowpass', Math.min(sr * 0.45, (lerp(9500, 13000, gN) + 3000 * aN) * tk), 0.7, sr));
    for (let i = 0; i < len; i++) out[i] += x[i];
  });
  let vp = 1e-9;
  for (let i = 0; i < len; i++) vp = Math.max(vp, Math.abs(L[i]), Math.abs(R[i]));
  for (let i = 0; i < len; i++) { L[i] /= vp; R[i] /= vp; }

  // 子音の雑音（左右で別の雑音にして少し広げる）
  const dTs = 0.034 + 0.02 * v;
  const sLvl = 0.4 + 0.4 * v;
  for (const [buf, s] of [[L, 1], [R, 2]]) {
    const r2 = mulberry32(seed * 389 + s);
    // /k/ の破裂: 軟口蓋の破裂は 2kHz 付近にまとまる
    const kb = noiseBuf(Math.round(0.06 * sr), r2);
    for (let i = 0; i < kb.length; i++) { const t = i / sr; kb[i] *= Math.min(1, t / 0.0006) * Math.exp(-t / 0.007); }
    const kb2 = Float32Array.from(kb);
    filterInPlace(kb, biquadCoeffs('bandpass', 1950 * tk, 2.2, sr));
    filterInPlace(kb2, biquadCoeffs('bandpass', 3700 * tk, 2.5, sr));
    const i0 = Math.round(0.003 * sr);
    for (let i = 0; i < kb.length; i++) buf[i0 + i] += (kb[i] * 1.6 + kb2[i] * 0.8) * (0.6 + 0.4 * v);
    // /ts/: 鋭い開放のあと高い摩擦音が尾を引く
    const sb = noiseBuf(Math.round(0.22 * sr), r2);
    for (let i = 0; i < sb.length; i++) {
      const t = i / sr;
      sb[i] *= (1 - Math.exp(-t / 0.0012)) * (0.6 * Math.exp(-t / 0.005) + 0.4 * Math.exp(-t / dTs)) * (1 - smooth((t - 0.15) / 0.07));
    }
    const sb2 = Float32Array.from(sb);
    filterInPlace(sb, biquadCoeffs('highpass', 4300 * tk, 1.1, sr));
    filterInPlace(sb2, biquadCoeffs('bandpass', 6800 * tk, 1.6, sr));
    const i1 = Math.round(tS * sr);
    for (let i = 0; i < sb.length && i1 + i < len; i++) buf[i1 + i] += (sb[i] + sb2[i] * 0.8) * sLvl;
  }
  return finishBuffer(L, R, sr, v, 0.03);
}

// ---------------------------------------------------------------- 事前描画する音の一覧（kind: 'buffer' の楽器が render で指す）
export const BUFFER_LAYERS = [0.4, 0.7, 1.0];
export const BUFFER_RENDERERS = {
  cymbal: renderCymbal,
  horagai: renderHoragai,
  juzu: renderJuzu,
  shakujo: renderShakujo,
  om: renderOm,
  katsu: renderKatsu,
};

/** ベロシティ層 layer・変種 variant の乱数の種（鐃鈸の従来の値と同じ） */
export const bufferSeed = (layer, variant) => variant * 31 + layer + 1;

/** kind: 'buffer' の楽器を [L, R] (Float32Array) に描画する */
export function renderBuffer(id, sr, velocity = 0.7, seed = 1, tune = 0) {
  const def = INSTRUMENT_MAP[id];
  const fn = def && def.kind === 'buffer' ? BUFFER_RENDERERS[def.render] : null;
  if (!fn) throw new Error(`${id} is not a buffer instrument`);
  return fn(sr, velocity, seed, tune);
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
