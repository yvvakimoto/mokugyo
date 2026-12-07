// Web Audio で Voice 仕様を鳴らすエンジン
import { INSTRUMENTS, INSTRUMENT_MAP, BUFFER_LAYERS, makeVoice, renderBuffer, bufferSeed, makeImpulseResponse, pulseShape, gauss, mulberry32 } from './synth.js';

// 事前描画する楽器（kind: 'buffer'）: ベロシティ層 × 変種ごとにバッファを持つ
const BUFFER_INSTRUMENTS = INSTRUMENTS.filter((d) => d.kind === 'buffer');
const layersOf = (def) => def.layers ?? BUFFER_LAYERS;
const variantsOf = (def) => def.variants ?? 3;
const WARM_LAYER_ORDER = [1, 2, 0]; // よく使う中くらいの強さから用意する
// 同じ楽器を重ねて鳴らせる数。超えたら最も古い音をすばやく消す（速い連打で発振器が数百も溜まり、音が途切れるのを防ぐ）
const MAX_VOICES = { mokugyo_l: 4, mokugyo: 4, hyoshigi: 4, taiko: 3, keisu: 3, rin: 3, inkin: 3, bonsho: 2 };
const VOICE_FLOOR = 1e-4; // これより小さくなった倍音は止める（約 -80 dB）

export class Engine {
  constructor() {
    this.ctx = null;
    this.seed = (Math.random() * 1e9) >>> 0;
    this.rng = mulberry32(this.seed);
    this.inst = Object.fromEntries(INSTRUMENTS.map((d) => [d.id, { vol: 0.8, tune: 0 }]));
    this.masterVol = 0.8;
    this.wetAmount = 0.35;
    this.reverbName = 'hondo';
    this.bufCache = new Map(); // `${id}|${tune}|${layer}|${variant}` → AudioBuffer
    this.bufPending = new Set();
    this.bufQueue = [];
    this.bufJob = null; // 描画中のジョブ
    this.choked = {}; // choke な楽器の、いま鳴っている音
    this.pulseCache = new Map();
    this.active = new Set();
    this.voices = {}; // 楽器ごとの鳴っている声 [{ end, gains, oscs }]
    this.onHit = null;
  }

  get ready() { return !!this.ctx; }
  get now() { return this.ctx ? this.ctx.currentTime : 0; }
  get latency() { return this.ctx ? (this.ctx.outputLatency || 0) + (this.ctx.baseLatency || 0) : 0; }

  /** ユーザー操作の中で呼ぶ（ブラウザの自動再生制限のため） */
  async init() {
    if (this.ctx) {
      if (this.ctx.state !== 'running') await this.ctx.resume();
      return;
    }
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* 未対応 */ }
    const ctx = (this.ctx = new AudioContext({ latencyHint: 'interactive' }));

    this.fader = ctx.createGain();
    this.master = ctx.createGain();
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -4; lim.knee.value = 4; lim.ratio.value = 12;
    lim.attack.value = 0.002; lim.release.value = 0.25;
    // 成仏（ビルドアップ）用: 明るさのフィルタと、ドロップ直前の無音を作るダッカー
    this.tone = ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.frequency.value = 20000;
    this.tone.Q.value = 4; // 少し癖のある（dB）共振でスイープを目立たせる
    this.duck = ctx.createGain();
    this.master.connect(this.tone).connect(this.duck).connect(this.fader).connect(lim).connect(ctx.destination);

    this.dry = ctx.createGain();
    this.dry.connect(this.master);
    this.convolver = ctx.createConvolver();
    this.wet = ctx.createGain();
    this.convolver.connect(this.wet).connect(this.master);

    this.buses = {};
    for (const def of INSTRUMENTS) {
      const g = ctx.createGain();
      const p = ctx.createStereoPanner();
      p.pan.value = def.pan ?? 0;
      g.connect(p);
      p.connect(this.dry);
      p.connect(this.convolver);
      this.buses[def.id] = g;
    }

    const n = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = this.rng() * 2 - 1;

    this.applyAll();
    this.setReverb(this.reverbName);
    this.startBufferWorker();
    this.warmBuffers();
    setInterval(() => this.prune(), 2000);
  }

  // ------------------------------------------------------------ 設定
  applyAll() {
    if (!this.ctx) return;
    this.master.gain.value = this.masterVol;
    this.wet.gain.value = this.wetAmount * 1.6;
    this.dry.gain.value = 1 - this.wetAmount * 0.35;
    for (const def of INSTRUMENTS) this.buses[def.id].gain.value = this.inst[def.id].vol ** 2 * 1.4;
  }
  setMaster(v) { this.masterVol = v; this.applyAll(); }
  setWet(v) { this.wetAmount = v; this.applyAll(); }
  setInstVolume(id, v) { this.inst[id].vol = v; this.applyAll(); }
  setInstTune(id, semis) {
    this.inst[id].tune = semis;
    if (INSTRUMENT_MAP[id].kind === 'buffer' && this.ctx) this.warmBuffers(id);
  }
  setReverb(name) {
    this.reverbName = name;
    if (!this.ctx) return;
    const [L, R] = makeImpulseResponse(this.ctx.sampleRate, name);
    const buf = this.ctx.createBuffer(2, L.length, this.ctx.sampleRate);
    buf.copyToChannel(L, 0);
    buf.copyToChannel(R, 1);
    this.convolver.normalize = true;
    this.convolver.buffer = buf;
  }

  // ------------------------------------------------------------ 発音
  /** id の楽器を velocity(0..1) で時刻 when に鳴らす */
  play(id, velocity = 0.72, when = 0) {
    if (!this.ctx) return;
    const t = Math.max(when, this.ctx.currentTime + 0.002);
    const def = INSTRUMENT_MAP[id];
    if (def.kind === 'buffer') this.playBuffer(def, velocity, t);
    else {
      const spec = makeVoice(id, {
        velocity,
        tune: this.inst[id].tune,
        seed: (this.rng() * 2 ** 31) >>> 0,
        sampleRate: this.ctx.sampleRate,
      });
      this.playSpec(spec, t, this.buses[id], id);
    }
    this.onHit?.(id, t, velocity);
  }

  playSpec(spec, t, dest, id) {
    const ctx = this.ctx;
    if (id) this.limitVoices(id, t);
    const merger = ctx.createChannelMerger(2);
    merger.connect(dest);
    let end = t;
    // 発音が終わったら、この声のノード（ゲイン・フィルター・マージャー）を外す。
    // 外さないと無音のノードが楽器のバスにつながったまま溜まり、速い曲では処理が追いつかず音が途切れる
    const voice = { start: t, end: t, gains: [], nodes: [], parts: [merger], left: 0 };
    const done = () => { if (--voice.left === 0) for (const n of voice.parts) { try { n.disconnect(); } catch { /* 済 */ } } };
    for (const p of spec.partials) {
      // 聞こえないほど小さい倍音は作らず、小さい倍音は早めに止める
      const pk = Math.max(Math.abs(p.aL), Math.abs(p.aR)) * spec.gain;
      if (pk < VOICE_FLOOR) continue;
      const osc = ctx.createOscillator();
      osc.frequency.value = p.f;
      if (spec.glide) {
        osc.frequency.setValueAtTime(p.f * (1 + spec.glide.amount), t);
        osc.frequency.setTargetAtTime(p.f, t, spec.glide.tau);
      }
      const stopAt = t + p.attack + p.tau * Math.min(6.5, Math.log(pk / VOICE_FLOOR));
      for (const [amp, ch] of [[p.aL, 0], [p.aR, 1]]) {
        const g = ctx.createGain();
        const peak = amp * spec.gain;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(peak, t + p.attack);
        g.gain.setTargetAtTime(0, t + p.attack, p.tau);
        osc.connect(g).connect(merger, 0, ch);
        voice.gains.push(g);
        voice.parts.push(g);
      }
      osc.start(t);
      osc.stop(stopAt);
      voice.left++;
      this.track(osc, stopAt, done);
      voice.nodes.push(osc);
      voice.parts.push(osc);
      end = Math.max(end, stopAt);
    }
    for (const nz of spec.noises) {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const f = ctx.createBiquadFilter();
      f.type = nz.type;
      f.frequency.value = Math.min(nz.f, ctx.sampleRate * 0.45);
      // Web Audio の lowpass/highpass の Q は dB 単位
      f.Q.value = nz.type === 'bandpass' ? nz.q : 20 * Math.log10(nz.q ?? 0.7071);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(nz.level * spec.gain, t + 0.0005);
      g.gain.setTargetAtTime(0, t + 0.0005, nz.decay);
      src.connect(f).connect(g);
      g.connect(merger, 0, 0);
      g.connect(merger, 0, 1);
      const stopAt = t + nz.decay * 9 + 0.01;
      src.start(t, this.rng() * 1.5);
      src.stop(stopAt);
      voice.left++;
      this.track(src, stopAt, done);
      voice.gains.push(g);
      voice.nodes.push(src);
      voice.parts.push(src, f, g);
      end = Math.max(end, stopAt);
    }
    if (spec.pulse) {
      const key = Math.round(spec.pulse.width * 1e5);
      let buf = this.pulseCache.get(key);
      if (!buf) {
        const shape = pulseShape(spec.pulse.width, ctx.sampleRate);
        buf = ctx.createBuffer(1, shape.length, ctx.sampleRate);
        buf.copyToChannel(shape, 0);
        this.pulseCache.set(key, buf);
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const g = ctx.createGain();
      g.gain.value = spec.pulse.level * spec.gain;
      src.connect(g);
      g.connect(merger, 0, 0);
      g.connect(merger, 0, 1);
      src.start(t);
      voice.left++;
      src.onended = done;
      voice.parts.push(src, g);
    }
    if (!voice.left) merger.disconnect();
    voice.end = end;
    if (id) (this.voices[id] ??= []).push(voice);
    return end;
  }

  /** id の楽器の声が上限に達していたら、古いものから時刻 t で素早く消す */
  limitVoices(id, t) {
    const max = MAX_VOICES[id];
    const list = this.voices[id];
    if (!max || !list) return;
    for (let i = list.length - 1; i >= 0; i--) if (list[i].end <= t) list.splice(i, 1);
    // 先読みで予約済みの（t より後に始まる）声は消さない。始まっているものを古い順に
    list.sort((a, b) => a.start - b.start);
    while (list.length >= max && list[0].start <= t) {
      const v = list.shift();
      for (const g of v.gains) g.gain.setTargetAtTime(0, t, 0.012);
      for (const n of v.nodes) { try { n.stop(t + 0.08); } catch { /* 済 */ } }
    }
  }

  track(node, end, onEnd) {
    const item = { node, end };
    this.active.add(item);
    node.onended = () => { this.active.delete(item); onEnd?.(); };
  }
  prune() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const it of this.active) if (it.end < now - 1) this.active.delete(it);
  }

  /** 鳴っている音をすべて素早く止める */
  silence() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.fader.gain.cancelScheduledValues(now);
    this.fader.gain.setValueAtTime(this.fader.gain.value, now);
    this.fader.gain.linearRampToValueAtTime(0, now + 0.12);
    setTimeout(() => {
      for (const it of this.active) { try { it.node.stop(); } catch { /* 済 */ } }
      this.active.clear();
      this.voices = {};
      const n2 = this.ctx.currentTime;
      this.fader.gain.cancelScheduledValues(n2);
      this.fader.gain.setValueAtTime(1, n2 + 0.05);
    }, 160);
  }

  /**
   * 成仏のビルドアップ: start から silence まで、こもった音が開いていき、残響が膨らみ、
   * 雑音のライザーが上がる。silence〜drop は無音、drop で全開に戻る。
   */
  buildUp(start, silence, drop) {
    const ctx = this.ctx;
    const f = this.tone.frequency;
    f.cancelScheduledValues(start);
    f.setValueAtTime(20000, start);
    f.exponentialRampToValueAtTime(380, start + Math.min(0.4, (silence - start) * 0.1));
    f.exponentialRampToValueAtTime(16000, silence);
    f.setValueAtTime(20000, drop - 0.002);

    const w = this.wet.gain;
    const wetNow = this.wetAmount * 1.6;
    w.cancelScheduledValues(start);
    w.setValueAtTime(wetNow, start);
    w.linearRampToValueAtTime(Math.max(wetNow, 2.4), silence);
    w.setValueAtTime(wetNow, drop - 0.002);

    const d = this.duck.gain;
    d.cancelScheduledValues(start);
    d.setValueAtTime(1, silence);
    d.linearRampToValueAtTime(0.02, silence + 0.04);
    d.setValueAtTime(0.02, drop - 0.004);
    d.linearRampToValueAtTime(1, drop);

    // ライザー（帯域を上げていく雑音）
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 2.5;
    bp.frequency.setValueAtTime(250, start);
    bp.frequency.exponentialRampToValueAtTime(7500, silence);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(0.32 * this.masterVol, silence);
    g.gain.linearRampToValueAtTime(0, silence + 0.03);
    src.connect(bp).connect(g).connect(this.fader);
    src.start(start);
    src.stop(silence + 0.05);
    this.track(src, silence + 0.05);
  }

  /** 全体を seconds 秒かけてフェードアウト（就寝タイマー用） */
  fadeOut(seconds) {
    const now = this.ctx.currentTime;
    this.fader.gain.cancelScheduledValues(now);
    this.fader.gain.setValueAtTime(this.fader.gain.value, now);
    this.fader.gain.linearRampToValueAtTime(0, now + seconds);
  }
  restoreFader() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.fader.gain.cancelScheduledValues(now);
    this.fader.gain.setValueAtTime(1, now);
  }

  // ------------------------------------------------------------ 事前に描画したバッファで鳴らす楽器（鐃鈸・法螺貝・数珠・錫杖・声）
  startBufferWorker() {
    try {
      this.worker = new Worker(new URL('./buffer-worker.js', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e) => {
        const { key, L, R } = e.data;
        this.bufJob = null;
        this.storeBuffer(key, L, R);
        this.pumpBuffers();
      };
      this.worker.onerror = () => {
        // ワーカーが使えない → 残りはメインスレッドで少しずつ描画する
        this.worker = null;
        if (this.bufJob) { this.bufQueue.unshift(this.bufJob); this.bufJob = null; }
        this.pumpBuffers();
      };
    } catch {
      this.worker = null;
    }
  }
  bufferKey(id, layer, variant, tune = this.inst[id].tune) { return `${id}|${tune}|${layer}|${variant}`; }
  storeBuffer(key, L, R) {
    const buf = this.ctx.createBuffer(2, L.length, this.ctx.sampleRate);
    buf.copyToChannel(L, 0);
    buf.copyToChannel(R, 1);
    this.bufCache.set(key, buf);
    this.bufPending.delete(key);
    // 今の音程の分が揃ったら、その楽器の他の音程のバッファは捨てる（メモリ節約）
    const id = key.slice(0, key.indexOf('|'));
    const def = INSTRUMENT_MAP[id];
    const own = `${id}|`;
    const prefix = `${id}|${this.inst[id].tune}|`;
    const keys = [...this.bufCache.keys()].filter((k) => k.startsWith(own));
    if (keys.filter((k) => k.startsWith(prefix)).length >= layersOf(def).length * variantsOf(def)) {
      for (const k of keys) if (!k.startsWith(prefix)) this.bufCache.delete(k);
    }
  }
  /**
   * 足りないバッファの描画を予約する（id を省くと全楽器）。
   * まず各楽器の最初の一枚、次に描画の軽い楽器の残り、最後に重い楽器（slow）の残り、の順。
   */
  warmBuffers(id) {
    const defs = id ? [INSTRUMENT_MAP[id]] : BUFFER_INSTRUMENTS;
    if (id) {
      // 音程を動かしている途中の、もう要らない予約は捨てる
      this.bufQueue = this.bufQueue.filter((j) => {
        if (j.id !== id || j.tune === this.inst[id].tune) return true;
        this.bufPending.delete(j.key);
        return false;
      });
    }
    const maxV = Math.max(...defs.map(variantsOf));
    const first = [], rest = [], slow = [];
    for (let v = 0; v < maxV; v++) {
      for (const l of WARM_LAYER_ORDER) {
        for (const def of defs) {
          if (v >= variantsOf(def) || l >= layersOf(def).length) continue;
          const tune = this.inst[def.id].tune;
          const key = this.bufferKey(def.id, l, v);
          if (this.bufCache.has(key) || this.bufPending.has(key)) continue;
          this.bufPending.add(key);
          const list = v === 0 && l === WARM_LAYER_ORDER[0] ? first : def.slow ? slow : rest;
          list.push({ key, id: def.id, sr: this.ctx.sampleRate, velocity: layersOf(def)[l], seed: bufferSeed(l, v), tune });
        }
      }
    }
    if (id) this.bufQueue.unshift(...first, ...rest, ...slow); // 音程を変えた楽器は先に
    else this.bufQueue.push(...first, ...rest, ...slow);
    this.pumpBuffers();
  }
  /** 予約を一つずつ描画する（ワーカーがあればワーカーで） */
  pumpBuffers() {
    if (this.bufJob) return;
    let job;
    while ((job = this.bufQueue.shift())) {
      if (this.bufCache.has(job.key)) { this.bufPending.delete(job.key); continue; }
      if (job.tune === this.inst[job.id].tune) break;
      this.bufPending.delete(job.key); // 待っている間に音程が変わった
    }
    if (!job) return;
    this.bufJob = job;
    if (this.worker) this.worker.postMessage(job);
    else {
      setTimeout(() => {
        this.bufJob = null;
        if (!this.bufCache.has(job.key)) {
          const [L, R] = renderBuffer(job.id, job.sr, job.velocity, job.seed, job.tune);
          this.storeBuffer(job.key, L, R);
        }
        this.pumpBuffers();
      }, 50);
    }
  }
  playBuffer(def, velocity, t) {
    const id = def.id;
    const layers = layersOf(def);
    let layer = velocity < 0.55 ? 0 : velocity < 0.85 ? 1 : 2;
    const variant = Math.floor(this.rng() * variantsOf(def));
    const tune = this.inst[id].tune;
    let buf = this.bufCache.get(this.bufferKey(id, layer, variant));
    let rate = 1;
    if (!buf) {
      // 準備中なら用意できているものを流用する（同じ強さの層を優先。音程が違えば再生速度で合わせる）。
      // 何もなければその場で描画
      let best = -1;
      const own = `${id}|`;
      for (const [k, b] of this.bufCache) {
        if (!k.startsWith(own)) continue;
        const [bt, bl] = k.slice(own.length).split('|').map(Number);
        const score = (bl === layer ? 4 : 0) + (bt === tune ? 2 : 0) - Math.abs(bl - layer) * 0.5;
        if (score > best) { best = score; buf = b; rate = 2 ** ((tune - bt) / 12); layer = bl; }
      }
      if (!buf) {
        const key = this.bufferKey(id, layer, variant);
        const [L, R] = renderBuffer(id, this.ctx.sampleRate, layers[layer], bufferSeed(layer, variant), tune);
        this.storeBuffer(key, L, R);
        buf = this.bufCache.get(key);
      }
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate * (1 + gauss(this.rng) * (def.rateJitter ?? 0.004));
    const g = this.ctx.createGain();
    g.gain.value = def.gain * (velocity / layers[layer]) ** 1.2;
    src.connect(g).connect(this.buses[id]);
    src.start(t);
    const end = t + buf.duration / rate;
    this.track(src, end, () => { try { g.disconnect(); } catch { /* 済 */ } });
    if (def.choke) {
      // 口や貝はひとつ: 鳴らし直したら前の音は素早く引っ込める
      const prev = this.choked[id];
      if (prev && prev.end > t) {
        prev.g.gain.setTargetAtTime(0, t, 0.018);
        try { prev.src.stop(t + 0.15); } catch { /* 済 */ }
      }
      this.choked[id] = { src, g, end };
    }
  }
}
