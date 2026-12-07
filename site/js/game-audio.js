// 怨霊の声: 低いうなり + ささやき（濾した雑音）+ 高い泣き声。怨念が溜まるほど大きくなる。
// すべて engine.master につなぐ（成仏のフィルタ・無音・リミッタがそのまま効く）。

export class GhostVoice {
  constructor(engine) {
    this.engine = engine;
    this.nodes = null;
    this.level = 0;
  }

  start() {
    this.stop();
    const e = this.engine, ctx = e.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const bus = ctx.createGain();
    bus.gain.value = 0;
    bus.connect(e.master);
    const sources = [];

    // うなり: 少しずらした低い鋸波と、三全音
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 160; lp.Q.value = 3;
    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.42;
    lp.connect(droneGain).connect(bus);
    for (const [f, g] of [[49, 1], [49.7, 0.9], [69.3, 0.5], [98.6, 0.25]]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth'; o.frequency.value = f;
      const og = ctx.createGain(); og.gain.value = g;
      o.connect(og).connect(lp);
      o.start(t); sources.push(o);
    }

    // ささやき: 雑音を二つの帯域で濾し、ゆっくり不規則に揺らす
    const noise = ctx.createBufferSource();
    noise.buffer = e.noise; noise.loop = true;
    noise.start(t, Math.random()); sources.push(noise);
    const whisper = ctx.createGain(); whisper.gain.value = 0.5;
    const formants = [];
    for (const [f, q, g] of [[1900, 5, 1], [720, 4, 0.7]]) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
      const fg = ctx.createGain(); fg.gain.value = g;
      noise.connect(bp).connect(fg).connect(whisper);
      formants.push(bp);
    }
    whisper.connect(bus);
    for (const [rate, depth] of [[0.31, 0.3], [0.83, 0.2], [6.3, 0.1]]) {
      const l = ctx.createOscillator(); l.frequency.value = rate;
      const lg = ctx.createGain(); lg.gain.value = depth;
      l.connect(lg).connect(whisper.gain);
      l.start(t); sources.push(l);
    }
    const sweep = ctx.createOscillator(); sweep.frequency.value = 0.17;
    const sweepG = ctx.createGain(); sweepG.gain.value = 600;
    sweep.connect(sweepG).connect(formants[0].frequency);
    sweep.start(t); sources.push(sweep);

    // 泣き声: 半音でぶつかる高い正弦波（怨念が半分を超えると聞こえてくる）
    const wail = ctx.createGain(); wail.gain.value = 0;
    wail.connect(bus);
    const vib = ctx.createOscillator(); vib.frequency.value = 5.3;
    const vibG = ctx.createGain(); vibG.gain.value = 9;
    vib.connect(vibG); vib.start(t); sources.push(vib);
    for (const f of [932, 988, 1397]) {
      const o = ctx.createOscillator(); o.frequency.value = f;
      vibG.connect(o.frequency);
      const og = ctx.createGain(); og.gain.value = f > 1000 ? 0.3 : 0.5;
      o.connect(og).connect(wail);
      o.start(t); sources.push(o);
    }

    this.nodes = { bus, lp, wail, sources };
    this.level = -1;
    this.set(0);
  }

  /** 怨念 0..1 に合わせて声と全体の音量を上げる */
  set(o) {
    const n = this.nodes;
    if (!n) return;
    o = Math.min(1.2, Math.max(0, o));
    if (Math.abs(o - this.level) < 0.004) return;
    this.level = o;
    const e = this.engine, t = e.ctx.currentTime;
    n.bus.gain.setTargetAtTime(0.02 + 0.62 * o ** 1.4, t, 0.12);
    n.lp.frequency.setTargetAtTime(150 + 700 * o * o, t, 0.2);
    n.wail.gain.setTargetAtTime(Math.max(0, o - 0.45) * 0.3, t, 0.2);
    // 伴奏ごと少しうるさくなる（最大 +30%。その先はリミッタが受ける）
    e.master.gain.setTargetAtTime(e.masterVol * (1 + 0.3 * o), t, 0.15);
  }

  /** ミスのたびに鳴る、喉の奥のカタカタいう音 */
  croak(o = 0.5) {
    const e = this.engine, ctx = e.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + 0.005;
    const src = ctx.createBufferSource();
    src.buffer = e.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.Q.value = 7;
    bp.frequency.setValueAtTime(520 - 150 * Math.random(), t);
    bp.frequency.exponentialRampToValueAtTime(190, t + 0.5);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    const peak = (0.35 + 0.75 * o) * e.masterVol;
    let at = t, gap = 0.024;
    const clicks = 7 + Math.floor(o * 7);
    for (let i = 0; i < clicks; i++) {
      g.gain.setValueAtTime(peak * (1 - (i / clicks) * 0.5), at);
      g.gain.exponentialRampToValueAtTime(0.0008, at + gap * 0.55);
      at += gap;
      gap *= 1.13;
    }
    g.gain.setValueAtTime(0, at);
    src.connect(bp).connect(g).connect(e.master);
    src.start(t, Math.random() * 1.2);
    src.stop(at + 0.02);
  }

  /** ゲームオーバー: 一瞬の絶叫。このあと呼び出し側が全体を無音にする */
  scream(dur = 0.4) {
    const e = this.engine, ctx = e.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + 0.005;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.85, t + 0.03);
    g.gain.setValueAtTime(0.85, t + dur - 0.02);
    g.gain.linearRampToValueAtTime(0, t + dur);
    g.connect(e.master);
    const noise = ctx.createBufferSource();
    noise.buffer = e.noise; noise.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.Q.value = 1.5;
    bp.frequency.setValueAtTime(900, t);
    bp.frequency.exponentialRampToValueAtTime(3400, t + dur);
    noise.connect(bp).connect(g);
    noise.start(t); noise.stop(t + dur + 0.02);
    for (const f of [311, 466, 622, 933, 1245]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f * 0.7, t);
      o.frequency.exponentialRampToValueAtTime(f * 1.5, t + dur);
      const og = ctx.createGain(); og.gain.value = 0.16;
      o.connect(og).connect(g);
      o.start(t); o.stop(t + dur + 0.02);
    }
  }

  /** 成仏: until（AudioContext 時間）までに声が消えていく */
  fadeTo(until) {
    const n = this.nodes;
    if (!n) return;
    const e = this.engine, t = e.ctx.currentTime;
    this.level = 99; // 以後 set() の小さな変化で上書きされないよう、別物として扱う
    for (const p of [n.bus.gain, n.wail.gain]) {
      p.cancelScheduledValues(t);
      p.setValueAtTime(p.value, t);
      p.linearRampToValueAtTime(0, Math.max(t + 0.3, until));
    }
    e.master.gain.cancelScheduledValues(t);
    e.master.gain.setTargetAtTime(e.masterVol, t, 0.3);
    this.faded = true;
  }

  stop() {
    const n = this.nodes;
    const e = this.engine;
    if (e.ctx) {
      // 上げた全体音量を元に戻す
      e.master.gain.cancelScheduledValues(e.ctx.currentTime);
      e.master.gain.value = e.masterVol;
    }
    if (!n) return;
    this.nodes = null;
    this.faded = false;
    const t = e.ctx.currentTime;
    n.bus.gain.cancelScheduledValues(t);
    n.bus.gain.setTargetAtTime(0, t, 0.03);
    for (const s of n.sources) { try { s.stop(t + 0.2); } catch { /* 済 */ } }
    setTimeout(() => { try { n.bus.disconnect(); } catch { /* 済 */ } }, 400);
  }
}
