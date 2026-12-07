// 音ゲーモード: 型（パターン）を譜面にして、ホームポジションのキーで鳴り物を打つ。
// ミスが重なると怨念が溜まり、井戸の怨霊（と音量）が大きくなる。溢れたらゲームオーバー、
// 正確に打ち続けて成仏ゲージを満たせばクリア。3D の画面は game-scene.js（three.js を遅延読み込み）。
import { Sequencer, RES, CELL_VEL } from './sequencer.js';
import { DIFFS, buildChart } from './game-chart.js';
import { GhostVoice } from './game-audio.js';

const STORE = 'mokugyo-game-v1';      // { song, diff, offset }
const BEST = 'mokugyo-game-best-v1';  // { `${songId}|${diffId}`: { score, combo, clear, rank } }
const WIN = [0.035, 0.08, 0.12];      // 極・良・可（秒、±）
const GRADES = ['極', '良', '可', '不可', '空打ち'];
const GRADE_CLASS = ['goku', 'ryo', 'ka', 'fuka', 'kara'];
const LANE_COLORS = {
  KeyA: '#ff5d52', KeyS: '#ff9d3c', KeyD: '#f2d64a', KeyF: '#7fd95f', KeyJ: '#4ed1c8', KeyK: '#5c9bff', KeyL: '#b07cff', Semicolon: '#ff74c0',
  // 上の段（声と飾り）は淡い色で、中段のレーンと見分ける
  KeyQ: '#ffc2a8', KeyW: '#ffe3a0', KeyE: '#d8f0b0', KeyU: '#b8eee8', KeyI: '#c8d8ff', KeyO: '#f0c8ff',
};
const KANSUJI = ['', '一', '二', '三', '四'];
const BPM_MIN = 20, BPM_MAX = 600;

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const loadJSON = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? d; } catch { return d; } };
const saveJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 保存できない環境 */ } };

/** 伴奏用のシーケンサ。スロットを予約する直前に知らせる（前奏の間は無音にする・ずれを検知するため） */
class GameSequencer extends Sequencer {
  scheduleSlot(slot, time) {
    this.onSchedule?.(slot, time);
    super.scheduleSlot(slot, time);
  }
}

export function createGame({ engine, root, songs, getCustomSong, onJobutsu, onExit }) {
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const settings = { song: songs[0]?.id, diff: DIFFS[0].id, offset: 0, ...loadJSON(STORE, {}) };
  let best = loadJSON(BEST, {});
  const debug = { auto: false, lastDeltas: [], drift: 0 };

  let isOpen = false;
  let phase = 'menu'; // menu | starting | play | over | ascend | cleared | timeup
  let phaseAt = 0;    // performance.now()
  let SceneClass = null, scene = null, sceneError = null, sceneLoading = null;
  let raf = 0, lastFrame = 0;
  let speed = null;   // 速さ（BPM）。null なら曲の BPM
  let custom = null;

  // ---- 一回のプレイの状態
  const EMPTY = {};
  const gs = { bpm: 100, beats: 8, subdiv: 1, swing: 0, pattern: EMPTY, humanize: { time: 0, vel: 8 }, ramp: { on: false }, sleepMin: 0 };
  const seq = new GameSequencer(engine, () => gs);
  const voice = new GhostVoice(engine);
  let chart = null, diff = DIFFS[0], song = null;
  let t0 = 0, anchor = null, countUnit = 0;
  let laneQ = [], laneHead = [], codeLane = {};
  let head = 0;
  let onnen = 0, jobutsu = 0, score = 0, combo = 0, maxCombo = 0;
  let counts = [0, 0, 0, 0, 0], errSum = 0, errN = 0;
  let gainUnit = 0, missPen = 0.08;
  let asc = null;      // 成仏の進行 { start, silence, drop, done }
  let resultShown = false, timers = [];
  let clockOff = null;
  let silencedAt = -1e9;
  // engine.silence() は 160ms 後に鳴っている音をすべて止めるので、その間は次の音を予約しない
  const hush = () => { if (engine.ready) { engine.silence(); silencedAt = performance.now(); } };

  // ------------------------------------------------------------ 時計
  // AudioContext の時刻は段々にしか進まないので、performance.now() に寄せてなめらかにする
  function audioNow(perfMs = performance.now()) {
    const p = performance.now() / 1000;
    const d = engine.now - p;
    if (clockOff == null || Math.abs(d - clockOff) > 0.04) clockOff = d;
    else clockOff += (d - clockOff) * 0.03;
    return perfMs / 1000 + clockOff;
  }
  /** いま耳に届いている音の時刻（出力の遅れと、利用者の補正ぶんを引く） */
  const heardNow = (perfMs) => audioNow(perfMs) - engine.latency - settings.offset / 1000;

  // ------------------------------------------------------------ DOM
  root.classList.add('game-root');
  root.innerHTML = `
    <div class="game-menu">
      <header class="game-menu-head">
        <h2>音ゲー<small>怨霊を成仏させよ</small></h2>
        <p class="game-lead">流れてくる鳴り物を、判定線でキーを打って鳴らす。外すたびに井戸の怨霊（と音量）が大きくなり、溢れると祟られる。正確に打ち続ければ成仏。</p>
      </header>
      <div class="game-menu-body">
        <section class="game-songs" aria-label="曲">
          <h3>曲</h3>
          <div class="game-song-list" role="radiogroup" aria-label="曲を選ぶ"></div>
        </section>
        <section class="game-setup" aria-label="設定">
          <p class="game-song-desc"></p>
          <h3>難しさ</h3>
          <div class="game-diffs" role="radiogroup" aria-label="難しさ"></div>
          <div class="game-lanes" aria-label="レーンとキー"></div>
          <p class="game-chart-info"></p>
          <label class="game-field"><span>速さ <b class="game-bpm-val"></b> BPM</span>
            <input class="game-bpm" type="range" min="${BPM_MIN}" max="${BPM_MAX}" step="1">
            <button type="button" class="ghost game-bpm-reset">元の速さ</button></label>
          <label class="game-field"><span>判定の補正 <b class="game-offset-val"></b> ms</span>
            <input class="game-offset" type="range" min="-150" max="150" step="5">
            <small>いつも「遅」と出るなら ＋ へ、「早」なら − へ（無線イヤホンは ＋100〜200 が目安）</small></label>
          <p class="game-best"></p>
          <p class="game-msg" role="status" aria-live="polite"></p>
          <button type="button" class="game-start">はじめる<kbd>Space</kbd></button>
        </section>
      </div>
    </div>
    <div class="game-stage" hidden>
      <canvas class="game-canvas" aria-label="音ゲーの画面"></canvas>
      <div class="game-fx" aria-hidden="true"><div class="game-vignette"></div><div class="game-scan"></div><div class="game-flash"></div><div class="game-black"></div></div>
      <div class="game-hud">
        <div class="game-gauge is-onnen"><span class="game-gauge-label">怨念</span><div class="game-bar" role="meter" aria-label="怨念" aria-valuemin="0" aria-valuemax="100"><i></i></div></div>
        <div class="game-score"><b class="game-score-n">0</b><small class="game-song-name"></small></div>
        <div class="game-gauge is-jobutsu"><span class="game-gauge-label">成仏</span><div class="game-bar" role="meter" aria-label="成仏" aria-valuemin="0" aria-valuemax="100"><i></i></div></div>
      </div>
      <div class="game-combo" aria-hidden="true"><b></b><small>連</small></div>
      <div class="game-judge" aria-hidden="true"></div>
      <div class="game-banner" aria-live="assertive"></div>
      <div class="game-stage-btns">
        <button type="button" class="ghost game-full" title="全画面">全画面</button>
        <button type="button" class="ghost game-quit">やめる<kbd>Esc</kbd></button>
      </div>
      <div class="game-result" hidden role="dialog" aria-label="結果"></div>
    </div>`;
  const $ = (s) => root.querySelector(s);
  const el = {
    menu: $('.game-menu'), list: $('.game-song-list'), desc: $('.game-song-desc'), diffs: $('.game-diffs'), lanes: $('.game-lanes'),
    info: $('.game-chart-info'), bpm: $('.game-bpm'), bpmVal: $('.game-bpm-val'), offset: $('.game-offset'), offsetVal: $('.game-offset-val'),
    best: $('.game-best'), msg: $('.game-msg'), start: $('.game-start'),
    stage: $('.game-stage'), canvas: $('.game-canvas'), vignette: $('.game-vignette'), flash: $('.game-flash'),
    onnenBar: $('.game-gauge.is-onnen .game-bar'), jobutsuBar: $('.game-gauge.is-jobutsu .game-bar'),
    scoreN: $('.game-score-n'), songName: $('.game-song-name'), combo: $('.game-combo'), comboN: $('.game-combo b'),
    judge: $('.game-judge'), banner: $('.game-banner'), result: $('.game-result'),
  };

  // ------------------------------------------------------------ メニュー
  const allSongs = () => (custom ? [...songs, custom] : songs);
  const currentSong = () => allSongs().find((s) => s.id === settings.song) ?? songs[0];
  const currentDiff = () => DIFFS.find((d) => d.id === settings.diff) ?? DIFFS[0];
  const currentBpm = () => clamp(Math.round(speed ?? currentSong()?.bpm ?? 100), BPM_MIN, BPM_MAX);
  const bestKey = (s, d) => `${s.id}|${d.id}`;

  function renderMenu() {
    el.list.innerHTML = allSongs().map((s) => {
      const cleared = DIFFS.filter((d) => best[bestKey(s, d)]?.clear).length;
      return `<button type="button" role="radio" class="game-song" data-id="${esc(s.id)}" aria-checked="${s.id === settings.song}">
        <span class="game-song-title">${esc(s.name)}${s.tag ? `<small>${esc(s.tag)}</small>` : ''}</span>
        <span class="game-song-meta">${Math.round(s.bpm)} BPM${cleared ? `<i title="成仏させた難しさの数">${'卍'.repeat(cleared)}</i>` : ''}</span></button>`;
    }).join('');
    el.diffs.innerHTML = DIFFS.map((d) => `<button type="button" role="radio" class="game-diff" data-id="${d.id}" aria-checked="${d.id === settings.diff}">
      <b>${d.name}</b><small>${d.codes.length} レーン・${d.note}</small></button>`).join('');
    el.offset.value = settings.offset;
    renderSetup();
  }

  function renderSetup() {
    const s = currentSong(), d = currentDiff();
    if (!s) return;
    for (const b of el.list.children) b.setAttribute('aria-checked', b.dataset.id === s.id);
    for (const b of el.diffs.children) b.setAttribute('aria-checked', b.dataset.id === d.id);
    const bpm = currentBpm();
    el.desc.textContent = s.desc ?? '';
    el.bpm.value = bpm;
    el.bpmVal.textContent = bpm;
    el.offsetVal.textContent = (settings.offset > 0 ? '+' : '') + settings.offset;
    const c = buildChart(s, d, bpm);
    el.lanes.innerHTML = c.lanes.map((l) => `<span class="game-lane-chip${l.sub ? ' sub' : ''}" style="--c:${LANE_COLORS[l.code]}"><kbd>${esc(l.key)}</kbd>${esc(l.name)}</span>`).join('');
    const thinned = c.raw - c.perLoop;
    el.info.textContent = c.notes.length
      ? `音符 ${c.notes.length} 個・約 ${Math.round(c.duration)} 秒${thinned > 0 ? `（速い所は ${thinned} 個/周を伴奏に回して間引き）` : ''}${c.lanes.some((l) => l.sub) ? '。出番のないキーには別の鳴り物が入ります' : ''}`
      : 'この型には打てる音がありません。DTM で鳴り物を置いてください。';
    const b = best[bestKey(s, d)];
    el.best.textContent = b ? `自己最高 ${b.score.toLocaleString()} 点（${b.rank}・最大 ${b.combo} 連${b.clear ? '・成仏' : ''}）` : '自己最高 —';
    el.start.disabled = !c.notes.length || !!sceneError || !SceneClass;
    if (sceneError) el.msg.innerHTML = '3D の部品（three.js）を読み込めませんでした。ネットにつないで <button type="button" class="ghost game-retry">もう一度読み込む</button>';
    else if (!SceneClass) el.msg.textContent = '3D の部品を読み込んでいます…';
    else if (el.msg.dataset.keep) delete el.msg.dataset.keep;
    else el.msg.textContent = '';
  }

  el.list.addEventListener('click', (e) => {
    const b = e.target.closest('.game-song');
    if (!b) return;
    settings.song = b.dataset.id; speed = null;
    saveJSON(STORE, settings); renderSetup();
  });
  el.diffs.addEventListener('click', (e) => {
    const b = e.target.closest('.game-diff');
    if (!b) return;
    settings.diff = b.dataset.id;
    saveJSON(STORE, settings); renderSetup();
  });
  el.bpm.addEventListener('input', () => { speed = +el.bpm.value; renderSetup(); });
  $('.game-bpm-reset').addEventListener('click', () => { speed = null; renderSetup(); });
  el.offset.addEventListener('input', () => { settings.offset = +el.offset.value; saveJSON(STORE, settings); el.offsetVal.textContent = (settings.offset > 0 ? '+' : '') + settings.offset; });
  el.start.addEventListener('click', () => startGame());
  el.msg.addEventListener('click', (e) => { if (e.target.closest('.game-retry')) loadScene(true); });
  $('.game-quit').addEventListener('click', () => toMenu());
  $('.game-full').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else el.stage.requestFullscreen?.().catch(() => {});
  });
  el.result.addEventListener('click', (e) => {
    if (e.target.closest('.game-retry-play')) startGame();
    else if (e.target.closest('.game-back')) toMenu();
  });

  function moveChoice(list, cur, step) {
    const i = list.findIndex((x) => x.id === cur);
    return list[(i + step + list.length) % list.length].id;
  }

  // ------------------------------------------------------------ three.js の遅延読み込み
  function loadScene(retry = false) {
    if (SceneClass || (sceneLoading && !retry)) return sceneLoading;
    sceneError = null;
    sceneLoading = import(retry ? `./game-scene.js?retry=${Date.now()}` : './game-scene.js')
      .then((m) => { SceneClass = m.GameScene; })
      .catch((err) => { sceneError = err; console.warn('音ゲー: three.js を読み込めません', err); })
      .finally(() => { if (isOpen && phase === 'menu') renderSetup(); });
    if (isOpen && phase === 'menu') renderSetup();
    return sceneLoading;
  }
  function ensureScene() {
    if (scene) return true;
    try {
      scene = new SceneClass(el.canvas, { reducedMotion: reduced });
      return true;
    } catch (err) {
      sceneError = err;
      console.warn('音ゲー: WebGL を使えません', err);
      return false;
    }
  }
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => fitStage()) : null;
  ro?.observe(el.stage);
  function fitStage() {
    if (scene && !el.stage.hidden) scene.resize(el.stage.clientWidth, el.stage.clientHeight);
  }

  // ------------------------------------------------------------ 開始
  const later = (fn, ms) => { const id = setTimeout(fn, ms); timers.push(id); return id; };
  function clearTimers() { for (const id of timers) clearTimeout(id); timers = []; }

  async function startGame() {
    if (phase === 'starting' || !SceneClass) return;
    custom = readCustom();
    song = currentSong(); diff = currentDiff();
    const bpm = currentBpm();
    const c = buildChart(song, diff, bpm);
    if (!c.notes.length) { renderSetup(); return; }
    stopAudio();
    clearTimers();
    phase = 'starting';
    if (!ensureScene()) { phase = 'menu'; renderSetup(); return; }
    try { await engine.init(); } catch { /* 音が出せなくても画面は進める */ }
    const wait = silencedAt + 220 - performance.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    if (!isOpen) { phase = 'menu'; return; }

    chart = c;
    for (const nt of chart.notes) nt.done = 0;
    laneQ = chart.lanes.map(() => []);
    for (const nt of chart.notes) laneQ[nt.lane].push(nt);
    laneHead = chart.lanes.map(() => 0);
    codeLane = Object.fromEntries(chart.lanes.map((l, i) => [l.code, i]));
    head = 0; onnen = 0; jobutsu = 0; score = 0; combo = 0; maxCombo = 0;
    counts = [0, 0, 0, 0, 0]; errSum = 0; errN = 0; asc = null; resultShown = false;
    debug.lastDeltas = []; debug.drift = 0;
    const N = chart.notes.length;
    gainUnit = 1 / (0.6 * N);
    missPen = clamp(chart.duration / N / 6.5, 0.035, 0.1);

    // 画面
    el.menu.hidden = true; el.stage.hidden = false; el.result.hidden = true;
    el.stage.className = 'game-stage';
    el.banner.textContent = ''; el.banner.className = 'game-banner';
    el.songName.textContent = `${song.name}・${diff.name}`;
    scene.setLanes(chart.lanes.map((l) => ({ code: l.code, key: l.key, name: l.name, color: LANE_COLORS[l.code] })));
    fitStage();
    hud(true);

    // 伴奏: 前奏（4 拍以上・3 秒以上）のあいだは無音で回し、曲頭をスロット 0 に合わせる
    Object.assign(gs, { bpm, beats: song.beats, subdiv: song.subdiv, swing: song.swing ?? 0, pattern: EMPTY });
    anchor = null;
    await seq.start();
    const spb = 60 / bpm, step = spb / RES, n = song.beats * RES;
    const lead = Math.max(4, Math.ceil(3.2 / spb)) * RES;
    seq.slot = (n - (lead % n)) % n;
    anchor = { base: seq.next, k: 0, step };
    t0 = seq.next + lead * step;
    countUnit = spb * Math.max(1, Math.ceil(0.45 / spb));
    for (let i = 1; i <= 3; i++) engine.play('hyoshigi', i === 1 ? 0.62 : 0.45, t0 - i * countUnit);
    voice.start();
    clockOff = null;
    phase = 'play'; phaseAt = performance.now();
    startLoop();
  }

  seq.onSchedule = (slot, time) => {
    if (!anchor) { gs.pattern = EMPTY; return; }
    // 背景タブなどで予約が飛んだら、譜面の時刻も同じだけずらす
    const drift = time - (anchor.base + anchor.k * anchor.step);
    if (Math.abs(drift) > 0.004) { anchor.base += drift; t0 += drift; debug.drift += drift; }
    anchor.k++;
    const live = phase === 'play' || phase === 'ascend';
    gs.pattern = live && time >= t0 - anchor.step * 0.5 ? chart.backing : EMPTY;
  };

  function readCustom() {
    try {
      const c = getCustomSong?.();
      return c ? { tag: '', desc: 'DTM で作った自分の型。', ...c, id: 'custom', name: c.name ?? '自分の型' } : null;
    } catch { return null; }
  }

  // ------------------------------------------------------------ 判定
  function hitLane(l, perfMs) {
    const lane = chart?.lanes[l];
    if (!lane) return;
    scene?.pressLane(l);
    if (phase !== 'play') { if (phase === 'ascend') engine.play(lane.id, 0.6); return; }
    const t = heardNow(perfMs) - t0;
    const nt = laneQ[l][laneHead[l]];
    if (nt && Math.abs(nt.t - t) <= WIN[2]) {
      const d = t - nt.t; // ＋ は遅い
      const a = Math.abs(d);
      const grade = a <= WIN[0] ? 0 : a <= WIN[1] ? 1 : 2;
      laneHead[l]++;
      nt.done = 1;
      engine.play(lane.id, CELL_VEL[nt.cell] * [1, 0.92, 0.78][grade]);
      judge(grade, l, d);
    } else {
      engine.play(lane.id, 0.4);
      // 曲が始まる前と終わったあとは、空打ちを数えない
      const lastT = chart.notes[chart.notes.length - 1].t;
      if (t > -0.3 && t < lastT + 0.3) judge(4, l, 0);
    }
  }

  function judge(grade, l, d) {
    counts[grade]++;
    if (grade <= 2) {
      combo++;
      maxCombo = Math.max(maxCombo, combo);
      score += Math.round([1000, 600, 200][grade] * (1 + Math.min(combo, 100) / 100));
      jobutsu += gainUnit * [1, 0.65, 0.25][grade] * (1 + Math.min(combo, 40) / 100);
      onnen -= missPen * [0.3, 0.15, 0][grade];
      errSum += d; errN++;
      if (debug.lastDeltas.length < 4000) debug.lastDeltas.push(d);
      scene?.hit(l, grade);
    } else if (grade === 3) {
      combo = 0;
      onnen += missPen;
      jobutsu -= gainUnit * 0.4;
      scene?.miss(l, 1);
      voice.croak(onnen);
      bump(el.stage, 'is-hurt');
    } else {
      onnen += missPen * 0.35;
      scene?.miss(-1, 0.4);
    }
    onnen = clamp(onnen, 0, 1.2);
    jobutsu = clamp(jobutsu, 0, 1);
    showJudge(grade, d);
    if (onnen >= 1) gameOver();
    else if (jobutsu >= 1) clear();
  }

  function bump(node, cls) {
    node.classList.remove(cls);
    void node.offsetWidth;
    node.classList.add(cls);
  }
  function showJudge(grade, d) {
    const early = grade >= 1 && grade <= 2 ? (d < 0 ? '早' : '遅') : '';
    el.judge.innerHTML = `${GRADES[grade]}${early ? `<small>${early}</small>` : ''}`;
    el.judge.className = `game-judge ${GRADE_CLASS[grade]}`;
    bump(el.judge, 'pop');
    if (combo >= 5) { el.comboN.textContent = combo; el.combo.classList.add('on'); if (grade <= 2) bump(el.combo, 'pop'); }
    else el.combo.classList.remove('on');
  }

  // ------------------------------------------------------------ 結末
  function gameOver() {
    if (phase !== 'play') return;
    phase = 'over'; phaseAt = performance.now();
    seq.stop();
    voice.scream(0.42);
    later(() => { voice.stop(); hush(); }, 430);
    el.stage.classList.add('is-over');
    later(() => { el.stage.classList.add('is-blackout'); banner('祟られた', 'tatari', '怨念が溢れた…'); }, 760);
    later(() => showResult('over'), 2100);
  }

  async function clear() {
    if (phase !== 'play') return;
    phase = 'ascend'; phaseAt = performance.now();
    const st = heardNow() - t0;
    scene?.scatter(chart.notes, head, st, diff.approach);
    for (const nt of chart.notes) if (!nt.done) nt.done = 1;
    el.stage.classList.add('is-ascend');
    banner('', '', '');
    // ドロップ（8 拍の盛り上げ + 1 拍の無音 + ドーン）。遅すぎる・速すぎる曲は伴奏を止めて、ほどよい速さで
    const real = gs.bpm;
    let r = null;
    try {
      if (real < 80 || real > 200) {
        seq.stop();
        gs.bpm = real < 80 ? 96 : real / Math.ceil(real / 160);
      }
      r = await seq.drop();
    } catch { /* 音なしで進める */ } finally { gs.bpm = real; }
    if (phase !== 'ascend') return;
    const now = engine.now;
    asc = r ?? { start: now, silence: now + 3.5, drop: now + 4.2 };
    voice.fadeTo(asc.silence);
  }

  function onDrop() {
    phase = 'cleared'; phaseAt = performance.now();
    seq.stop();
    voice.stop();
    scene?.flashBurst();
    bump(el.stage, 'is-flash');
    banner('成仏した', 'jobutsu', '南無…');
    try { onJobutsu?.(); } catch (err) { console.warn(err); }
    later(() => showResult('clear'), 2400);
  }

  function timeUp() {
    phase = 'timeup'; phaseAt = performance.now();
    seq.stop();
    voice.stop();
    banner('未成仏', 'mijobutsu', '怨霊は井戸へ帰っていった。また来る');
    later(() => showResult('timeup'), 1500);
  }

  function banner(text, cls, sub) {
    el.banner.className = `game-banner ${cls ? "is-" + cls : ""}`;
    el.banner.innerHTML = text ? `<b>${text}</b>${sub ? `<small>${sub}</small>` : ''}` : '';
  }

  function rankOf(kind) {
    if (kind === 'over') return '祟';
    const total = counts[0] + counts[1] + counts[2] + counts[3];
    const acc = total ? (counts[0] + counts[1] * 0.6 + counts[2] * 0.2) / total : 0;
    return acc >= 0.93 ? '如来' : acc >= 0.82 ? '菩薩' : acc >= 0.68 ? '明王' : acc >= 0.5 ? '天' : '餓鬼';
  }

  function showResult(kind) {
    if (resultShown || !isOpen) return;
    resultShown = true;
    const rank = rankOf(kind);
    const key = bestKey(song, diff);
    const prev = best[key];
    const isBest = !prev || score > prev.score;
    if (isBest || (kind === 'clear' && !prev?.clear)) {
      best = loadJSON(BEST, {});
      best[key] = isBest
        ? { score, combo: maxCombo, clear: kind === 'clear' || !!prev?.clear, rank }
        : { ...prev, clear: true };
      saveJSON(BEST, best);
    }
    const mean = errN ? Math.round((errSum / errN) * 1000) : 0;
    const title = { clear: '成仏した', over: '祟られた', timeup: '未成仏' }[kind];
    const line = {
      clear: '怨霊は光の中へ消えていった。功徳を積みました。',
      over: '怨念が溢れ、井戸の底へ引きずり込まれた。',
      timeup: '成仏させきれなかった。怨霊はまだ井戸にいる。',
    }[kind];
    el.result.className = `game-result ${kind}`;
    el.result.innerHTML = `
      <h3>${title}<small>${esc(song.name)}・${diff.name}</small></h3>
      <p class="game-result-line">${line}</p>
      <div class="game-result-main"><span class="game-rank" title="位">${rank}</span>
        <span class="game-result-score"><b>${score.toLocaleString()}</b> 点${isBest && score > 0 ? '<em>自己最高</em>' : prev ? `<small>最高 ${prev.score.toLocaleString()}</small>` : ''}</span></div>
      <dl class="game-counts">
        <div><dt>極</dt><dd>${counts[0]}</dd></div><div><dt>良</dt><dd>${counts[1]}</dd></div><div><dt>可</dt><dd>${counts[2]}</dd></div>
        <div><dt>不可</dt><dd>${counts[3]}</dd></div><div><dt>空打ち</dt><dd>${counts[4]}</dd></div><div><dt>最大連</dt><dd>${maxCombo}</dd></div>
      </dl>
      <p class="game-result-hint">${errN >= 8 ? `打鍵のずれ 平均 ${mean > 0 ? '+' : ''}${mean} ms（${Math.abs(mean) < 15 ? 'ちょうどよい' : mean > 0 ? '遅め。判定の補正を ＋ へ' : '早め。判定の補正を − へ'}）` : ''}</p>
      <div class="game-result-btns">
        <button type="button" class="game-retry-play">もう一度<kbd>Enter</kbd></button>
        <button type="button" class="ghost game-back">曲選択へ<kbd>Esc</kbd></button>
      </div>`;
    el.result.hidden = false;
    el.stage.classList.add('is-has-result');
    el.result.querySelector('.game-retry-play').focus({ preventScroll: true });
  }

  // ------------------------------------------------------------ 毎フレーム
  let hudState = {};
  function hud(force) {
    const o = Math.round(clamp(onnen) * 1000), j = Math.round(jobutsu * 1000);
    if (force || o !== hudState.o) {
      hudState.o = o;
      el.onnenBar.firstElementChild.style.transform = `scaleX(${o / 1000})`;
      el.onnenBar.setAttribute('aria-valuenow', Math.round(o / 10));
      el.vignette.style.opacity = 0.9 * (o / 1000) ** 1.7;
      el.stage.classList.toggle('is-danger', o > 700);
    }
    if (force || j !== hudState.j) {
      hudState.j = j;
      el.jobutsuBar.firstElementChild.style.transform = `scaleX(${j / 1000})`;
      el.jobutsuBar.setAttribute('aria-valuenow', Math.round(j / 10));
    }
    if (force || score !== hudState.s) { hudState.s = score; el.scoreN.textContent = score.toLocaleString(); }
    if (force) { el.combo.classList.remove('on'); el.judge.textContent = ''; }
  }

  function startLoop() {
    cancelAnimationFrame(raf);
    lastFrame = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function stopLoop() { cancelAnimationFrame(raf); raf = 0; }

  function frame(nowMs) {
    raf = requestAnimationFrame(frame);
    if (debug.freeze) return;
    const perf = performance.now();
    const dt = Math.min(0.1, Math.max(0.001, (perf - lastFrame) / 1000));
    lastFrame = perf;
    debug.frames = (debug.frames ?? 0) + 1;
    const heard = heardNow(perf);
    const st = heard - t0;
    const modeT = (perf - phaseAt) / 1000;
    let rise = 0;

    if (phase === 'play') {
      // 前奏の数え
      if (st < 0) {
        const k = Math.ceil(-st / countUnit);
        const txt = k <= 3 ? KANSUJI[k] : '';
        if (el.banner.dataset.k !== txt) { el.banner.dataset.k = txt; banner(txt, 'count', k === 3 ? '合掌' : ''); }
      } else if (el.banner.dataset.k !== '') { el.banner.dataset.k = ''; banner('', '', ''); }
      // 自動演奏（確認用）
      if (debug.auto) {
        for (let l = 0; l < laneQ.length && phase === 'play'; l++) {
          const nt = laneQ[l][laneHead[l]];
          if (nt && nt.t <= st + (debug.autoError ?? 0)) hitLane(l, perf);
        }
      }
      // 打たれずに通り過ぎた音符
      for (let l = 0; l < laneQ.length && phase === 'play'; l++) {
        const q = laneQ[l];
        while (laneHead[l] < q.length && q[laneHead[l]].t < st - WIN[2]) {
          q[laneHead[l]].done = 2;
          laneHead[l]++;
          judge(3, l, 0);
          if (phase !== 'play') break;
        }
      }
      while (head < chart.notes.length && chart.notes[head].t < st - 0.6) head++;
      if (phase === 'play' && st > chart.notes[chart.notes.length - 1].t + 1.6) timeUp();
    } else if (phase === 'ascend' && asc) {
      const a = engine.now;
      rise = clamp((a - asc.start) / (asc.drop - asc.start));
      if (seq.playing && a >= asc.silence - 0.03) seq.stop();
      if (a >= asc.drop + engine.latency) onDrop();
    }
    if (phase === 'play') voice.set(onnen);
    hud(false);

    const mode = phase === 'play' ? 'play' : phase === 'over' ? 'over' : phase === 'ascend' ? 'ascend' : phase === 'cleared' ? 'cleared' : 'idle';
    scene.frame({ dt, notes: chart.notes, from: head, songTime: st, approach: diff.approach, onnen, jobutsu, mode, modeT, rise });
  }

  // ------------------------------------------------------------ 終了・片づけ
  function stopAudio() {
    if (seq.playing) seq.stop();
    voice.stop();
    anchor = null;
    gs.pattern = EMPTY;
  }

  function toMenu(message) {
    const wasLive = phase === 'play' || phase === 'ascend' || phase === 'starting';
    clearTimers();
    stopAudio();
    if (wasLive) hush();
    stopLoop();
    if (document.fullscreenElement === el.stage) document.exitFullscreen?.();
    phase = 'menu';
    el.stage.hidden = true; el.menu.hidden = false;
    custom = readCustom();
    if (message) { el.msg.textContent = message; el.msg.dataset.keep = '1'; }
    renderMenu();
    el.start.focus({ preventScroll: true });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && isOpen && (phase === 'play' || phase === 'starting') && !debug.keepAlive) toMenu('画面が隠れたので中断しました。');
  });

  // 画面を触って打つ（スマホ）
  el.canvas.addEventListener('pointerdown', (e) => {
    if (!scene || !chart || (phase !== 'play' && phase !== 'ascend')) return;
    e.preventDefault();
    hitLane(scene.laneAt(e.clientX, e.clientY), e.timeStamp || performance.now());
  });
  el.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  function eventTime(e) {
    // キーが押された瞬間の時刻（処理が遅れたぶんを戻す）
    const now = performance.now();
    const ts = e.timeStamp;
    return ts > 0 && ts <= now && now - ts < 120 ? ts : now;
  }

  const api = {
    open() {
      isOpen = true;
      custom = readCustom();
      if (!allSongs().some((s) => s.id === settings.song)) settings.song = songs[0]?.id;
      phase = 'menu';
      el.stage.hidden = true; el.menu.hidden = false;
      renderMenu();
      loadScene();
    },
    close() {
      if (!isOpen) return;
      const wasLive = phase === 'play' || phase === 'ascend' || phase === 'starting';
      isOpen = false;
      clearTimers();
      stopAudio();
      if (wasLive) hush();
      stopLoop();
      if (document.fullscreenElement === el.stage) document.exitFullscreen?.();
      phase = 'menu';
      el.stage.hidden = true; el.menu.hidden = false;
    },
    /** keydown。処理したら true（既定の動作も止める） */
    handleKey(e) {
      if (!isOpen || e.ctrlKey || e.metaKey || e.altKey) return false;
      const code = e.code;
      const tag = e.target?.tagName;
      const onControl = tag === 'BUTTON' || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'A';
      if (phase === 'menu') {
        if (code === 'Escape') { if (!onExit) return false; e.preventDefault(); onExit(); return true; }
        if (onControl && e.target !== el.start && !e.target.closest?.('.game-song, .game-diff')) return false;
        if (code === 'Space' || code === 'Enter') {
          if (onControl && e.target !== el.start && code === 'Enter') return false;
          e.preventDefault();
          if (!e.repeat) startGame();
          return true;
        }
        if (code === 'ArrowUp' || code === 'ArrowDown') {
          e.preventDefault();
          settings.song = moveChoice(allSongs(), currentSong().id, code === 'ArrowDown' ? 1 : -1);
          speed = null; saveJSON(STORE, settings); renderSetup();
          el.list.querySelector('[aria-checked="true"]')?.scrollIntoView({ block: 'nearest' });
          return true;
        }
        if (code === 'ArrowLeft' || code === 'ArrowRight') {
          e.preventDefault();
          settings.diff = moveChoice(DIFFS, currentDiff().id, code === 'ArrowRight' ? 1 : -1);
          saveJSON(STORE, settings); renderSetup();
          return true;
        }
        return false;
      }
      // プレイ中・結果表示中はこちらで受ける（ほかのショートカットを動かさない）。F5 や Tab はブラウザに任せる
      if (/^F\d+$/.test(code) || code === 'Tab') return false;
      e.preventDefault();
      if (code === 'Escape') { toMenu(); return true; }
      if (e.repeat) return true;
      if (resultShown) {
        if (code === 'Enter' || code === 'Space' || code === 'KeyR') startGame();
        return true;
      }
      const l = codeLane[code];
      if (l != null && (phase === 'play' || phase === 'ascend')) hitLane(l, eventTime(e));
      return true;
    },
    handleKeyUp() { return isOpen && phase !== 'menu'; },
    get playing() { return isOpen && (phase === 'play' || phase === 'ascend' || phase === 'starting'); },
    /** 確認用: debug.auto = true で自動演奏。state() でいまの状態 */
    debug: Object.assign(debug, {
      state: () => ({ phase, onnen, jobutsu, score, combo, maxCombo, counts: [...counts], notes: chart?.notes.length ?? 0, head, t0, songTime: engine.ready ? heardNow() - t0 : 0, sceneReady: !!SceneClass, sceneError: sceneError ? String(sceneError) : null }),
      set: (v) => { if (v.onnen != null) onnen = v.onnen; if (v.jobutsu != null) jobutsu = v.jobutsu; },
      hit: (l) => hitLane(l, performance.now()),
      scene: () => scene,
    }),
  };
  return api;
}
