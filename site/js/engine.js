// Web Audio で Voice 仕様を鳴らすエンジン
import { INSTRUMENTS, INSTRUMENT_MAP, makeVoice, renderCymbal, makeImpulseResponse, pulseShape, gauss, mulberry32 } from './synth.js';

const CYMBAL_LAYERS = [0.4, 0.7, 1.0];
const CYMBAL_VARIANTS = 3;

export class Engine {
  constructor() {
    this.ctx = null;
    this.seed = (Math.random() * 1e9) >>> 0;
    this.rng = mulberry32(this.seed);
    this.inst = Object.fromEntries(INSTRUMENTS.map((d) => [d.id, { vol: 0.8, tune: 0 }]));
    this.masterVol = 0.8;
    this.wetAmount = 0.35;
    this.reverbName = 'hondo';
    this.cymbalCache = new Map();
    this.cymbalPending = new Set();
    this.pulseCache = new Map();
    this.active = new Set();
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
    this.master.connect(this.fader).connect(lim).connect(ctx.destination);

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
    this.startCymbalWorker();
    this.warmCymbals();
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
    if (id === 'nyohachi' && this.ctx) this.warmCymbals();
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
    if (def.kind === 'cymbal') this.playCymbal(velocity, t);
    else {
      const spec = makeVoice(id, {
        velocity,
        tune: this.inst[id].tune,
        seed: (this.rng() * 2 ** 31) >>> 0,
        sampleRate: this.ctx.sampleRate,
      });
      this.playSpec(spec, t, this.buses[id]);
    }
    this.onHit?.(id, t, velocity);
  }

  playSpec(spec, t, dest) {
    const ctx = this.ctx;
    const merger = ctx.createChannelMerger(2);
    merger.connect(dest);
    let end = t;
    for (const p of spec.partials) {
      const osc = ctx.createOscillator();
      osc.frequency.value = p.f;
      if (spec.glide) {
        osc.frequency.setValueAtTime(p.f * (1 + spec.glide.amount), t);
        osc.frequency.setTargetAtTime(p.f, t, spec.glide.tau);
      }
      const stopAt = t + p.attack + p.tau * 6.5;
      for (const [amp, ch] of [[p.aL, 0], [p.aR, 1]]) {
        const g = ctx.createGain();
        const peak = amp * spec.gain;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(peak, t + p.attack);
        g.gain.setTargetAtTime(0, t + p.attack, p.tau);
        osc.connect(g).connect(merger, 0, ch);
      }
      osc.start(t);
      osc.stop(stopAt);
      this.track(osc, stopAt);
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
      this.track(src, stopAt);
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
    }
    return end;
  }

  track(node, end) {
    const item = { node, end };
    this.active.add(item);
    node.onended = () => this.active.delete(item);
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
      const n2 = this.ctx.currentTime;
      this.fader.gain.cancelScheduledValues(n2);
      this.fader.gain.setValueAtTime(1, n2 + 0.05);
    }, 160);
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

  // ------------------------------------------------------------ 鐃鈸（事前に描画したバッファ）
  startCymbalWorker() {
    try {
      this.worker = new Worker(new URL('./cymbal-worker.js', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e) => {
        const { key, L, R } = e.data;
        this.storeCymbal(key, L, R);
      };
      this.worker.onerror = () => { this.worker = null; };
    } catch {
      this.worker = null;
    }
  }
  cymbalKey(layer, variant) { return `${this.inst.nyohachi.tune}|${layer}|${variant}`; }
  storeCymbal(key, L, R) {
    const buf = this.ctx.createBuffer(2, L.length, this.ctx.sampleRate);
    buf.copyToChannel(L, 0);
    buf.copyToChannel(R, 1);
    this.cymbalCache.set(key, buf);
    this.cymbalPending.delete(key);
    // 今の音程の分が揃ったら、他の音程のバッファは捨てる（メモリ節約）
    const prefix = `${this.inst.nyohachi.tune}|`;
    const ready = [...this.cymbalCache.keys()].filter((k) => k.startsWith(prefix)).length;
    if (ready >= CYMBAL_LAYERS.length * CYMBAL_VARIANTS) {
      for (const k of [...this.cymbalCache.keys()]) if (!k.startsWith(prefix)) this.cymbalCache.delete(k);
    }
  }
  warmCymbals() {
    const tune = this.inst.nyohachi.tune;
    const jobs = [];
    for (let v = 0; v < CYMBAL_VARIANTS; v++) for (let l = 0; l < CYMBAL_LAYERS.length; l++) jobs.push([l, v]);
    for (const [l, v] of jobs) {
      const key = this.cymbalKey(l, v);
      if (this.cymbalCache.has(key) || this.cymbalPending.has(key)) continue;
      this.cymbalPending.add(key);
      const msg = { key, sr: this.ctx.sampleRate, velocity: CYMBAL_LAYERS[l], seed: v * 31 + l + 1, tune };
      if (this.worker) this.worker.postMessage(msg);
      else setTimeout(() => { const [L, R] = renderCymbal(msg.sr, msg.velocity, msg.seed, msg.tune); this.storeCymbal(key, L, R); }, 50);
    }
  }
  playCymbal(velocity, t) {
    const layer = velocity < 0.55 ? 0 : velocity < 0.85 ? 1 : 2;
    const variant = Math.floor(this.rng() * CYMBAL_VARIANTS);
    const tune = this.inst.nyohachi.tune;
    let buf = this.cymbalCache.get(this.cymbalKey(layer, variant));
    let rate = 1;
    if (!buf) {
      // 準備中なら用意できているものを流用（音程が違えば再生速度で合わせる）、なければその場で描画
      for (const [k, b] of this.cymbalCache) {
        const [t, l] = k.split('|').map(Number);
        if (l === layer && (!buf || t === tune)) { buf = b; rate = 2 ** ((tune - t) / 12); }
      }
      if (!buf) {
        const [L, R] = renderCymbal(this.ctx.sampleRate, CYMBAL_LAYERS[layer], variant * 31 + layer + 1, tune);
        this.storeCymbal(this.cymbalKey(layer, variant), L, R);
        buf = this.cymbalCache.get(this.cymbalKey(layer, variant));
      }
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate * (1 + gauss(this.rng) * 0.004);
    const g = this.ctx.createGain();
    g.gain.value = INSTRUMENT_MAP.nyohachi.gain * (velocity / CYMBAL_LAYERS[layer]) ** 1.2;
    src.connect(g).connect(this.buses.nyohachi);
    src.start(t);
    this.track(src, t + buf.duration / rate);
  }
}
