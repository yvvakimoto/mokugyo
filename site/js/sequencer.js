// 先読み型のスケジューラ。タイマーは Worker で回し、背景タブでも拍が乱れにくくする。
import { INSTRUMENTS, gauss, mulberry32 } from './synth.js';

export const RES = 4; // 1 拍を 16 分音符 4 つに分けて持つ
export const SLOTS = 32 * RES; // 最大 32 拍
export const CELL_VEL = [0, 0.42, 0.7, 1.0]; // 0:なし 1:弱 2:中 3:強

const TIMER_SRC = `let id=null;onmessage=e=>{clearInterval(id);id=null;if(e.data==='start')id=setInterval(()=>postMessage(0),20)}`;

export class Sequencer {
  /**
   * @param {import('./engine.js').Engine} engine
   * @param {() => object} getState  現在の設定（bpm, beats, subdiv, pattern, humanize, ramp）
   */
  constructor(engine, getState) {
    this.engine = engine;
    this.getState = getState;
    this.playing = false;
    this.rng = mulberry32((Math.random() * 1e9) >>> 0);
    this.onStep = null;
    this.onStop = null;
    try {
      this.timer = new Worker(URL.createObjectURL(new Blob([TIMER_SRC], { type: 'text/javascript' })));
      this.timer.onmessage = () => this.tick();
    } catch {
      this.timer = null;
    }
  }

  async start() {
    await this.engine.init();
    this.engine.restoreFader();
    this.playing = true;
    this.slot = 0;
    this.next = this.engine.now + 0.08;
    this.startTime = this.next;
    this.resyncAt = null;
    this.muteFrom = this.muteTo = null;
    this.sleepAt = null;
    this.fading = false;
    this.armSleep();
    if (this.timer) this.timer.postMessage('start');
    else this.fallback = setInterval(() => this.tick(), 20);
    this.tick();
  }

  stop() {
    this.playing = false;
    if (this.timer) this.timer.postMessage('stop');
    clearInterval(this.fallback);
    this.onStop?.();
  }

  /** 就寝タイマー（分）。再生中に変えた場合はその時点から数え直す */
  armSleep() {
    const m = this.getState().sleepMin;
    this.sleepAt = m > 0 ? performance.now() + m * 60000 : null;
    this.fading = false;
    this.engine.restoreFader();
  }

  /**
   * 成仏: 次の拍から 8 拍かけて盛り上げ、1 拍の無音のあと全楽器で「ドーン」。
   * 再生していなくても単独で鳴る。ドロップの時刻（AudioContext 時間）を返す。
   */
  async drop() {
    await this.engine.init();
    const e = this.engine;
    const now = e.now;
    if (this.dropAt && this.dropAt > now) return null; // 盛り上げ中は受け付けない
    const spb = 60 / (this.playing ? this.currentBpm : this.getState().bpm);
    let start;
    if (this.playing) {
      const toBeat = (RES - (this.slot % RES)) % RES;
      start = this.next + (toBeat * spb) / RES;
      while (start < now + 0.05) start += spb;
    } else start = now + 0.08;
    const BUILD = 8;
    const silence = start + BUILD * spb;
    const dropT = silence + spb;
    this.dropAt = dropT;
    if (this.playing) {
      this.muteFrom = silence - 0.02;
      this.muteTo = dropT - 0.02;
      this.resyncAt = dropT;
    }
    // 拍子木のロールが 8 分 → 16 分 → 32 分と細かくなり、法鼓が四つ打ちで迫る
    for (let b = 0; b < BUILD; b++) {
      const div = b < 4 ? 2 : b < 6 ? 4 : 8;
      for (let k = 0; k < div; k++) {
        const pos = b + k / div;
        e.play('hyoshigi', 0.22 + 0.75 * (pos / BUILD) ** 1.5, start + pos * spb);
      }
      e.play('taiko', 0.3 + 0.65 * (b / BUILD), start + b * spb);
      if (b >= 6) e.play('inkin', 0.4 + 0.3 * (b - 6), start + b * spb);
    }
    e.play('keisu', 0.45, start);
    e.buildUp(start, silence, dropT);
    for (const [id, v] of [['taiko', 1], ['nyohachi', 1], ['bonsho', 0.95], ['keisu', 1], ['mokugyo_l', 1], ['rin', 0.9]]) e.play(id, v, dropT);
    return { start, silence, drop: dropT };
  }

  bpmAt(time) {
    const s = this.getState();
    if (!s.ramp.on || !this.playing) return s.bpm;
    const k = Math.min(1, Math.max(0, (time - this.startTime) / Math.max(1, s.ramp.seconds)));
    // 読経のように、はじめゆっくり→だんだん速く（緩やかな S 字）
    const e = k * k * (3 - 2 * k);
    // delta があれば到達テンポは「開始 BPM + delta」（BPM を変えても上げ幅は一定）
    const target = s.ramp.delta != null ? Math.min(600, s.bpm + s.ramp.delta) : s.ramp.target;
    return s.bpm + (target - s.bpm) * e;
  }

  get currentBpm() { return this.bpmAt(this.engine.now); }

  tick() {
    if (!this.playing) return;
    if (this.sleepAt && !this.fading && performance.now() >= this.sleepAt) {
      this.fading = true;
      this.engine.fadeOut(10);
      setTimeout(() => { if (this.playing && this.fading) this.stop(); this.engine.restoreFader(); }, 10500);
    }
    const ahead = document.hidden ? 1.5 : 0.15;
    const now = this.engine.now;
    if (this.next < now - 0.2) this.next = now + 0.05; // 長く止まっていたら追いつかせない
    while (this.next < now + ahead) {
      // 成仏のドロップで型を頭から始め直す
      if (this.resyncAt && this.next >= this.resyncAt - 0.03) {
        this.next = this.resyncAt;
        this.slot = 0;
        this.resyncAt = null;
      }
      this.scheduleSlot(this.slot, this.next);
      const spb = 60 / this.bpmAt(this.next);
      this.next += spb / RES;
      this.slot = (this.slot + 1) % SLOTS;
      const s = this.getState();
      if (this.slot >= s.beats * RES) this.slot = 0;
    }
  }

  scheduleSlot(slot, time) {
    const s = this.getState();
    const n = s.beats * RES;
    if (slot >= n) return;
    const stride = RES / s.subdiv; // この刻みで表示・演奏する間隔
    if (slot % stride) return;
    const spb = 60 / this.bpmAt(time);
    // スウィング: いちばん細かい刻みの裏を、刻み幅 × swing だけ遅らせる
    const step = (slot / stride) | 0;
    const swingDelay = s.subdiv > 1 && step % 2 === 1 ? (s.swing ?? 0) * (spb / s.subdiv) : 0;
    time += swingDelay;
    if (this.muteFrom && time >= this.muteFrom && time < this.muteTo) { this.onStep?.(slot, time); return; }
    for (const def of INSTRUMENTS) {
      const cell = s.pattern[def.id]?.[slot] ?? 0;
      if (!cell) continue;
      const hv = s.humanize.vel / 100;
      const ht = s.humanize.time / 1000;
      let vel = CELL_VEL[cell] * (1 + gauss(this.rng) * hv * 0.5);
      vel = Math.min(1, Math.max(0.05, vel));
      // 揺らぎは拍の長さに比例して控えめに（速いテンポで崩れないように）
      const lim = (spb / s.subdiv) * 0.2;
      const jitter = Math.max(-lim, Math.min(lim, gauss(this.rng) * ht * 0.5));
      this.engine.play(def.id, vel, time + jitter);
    }
    this.onStep?.(slot, time);
  }
}
