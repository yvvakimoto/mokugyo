import { INSTRUMENTS, INSTRUMENT_MAP, REVERBS } from './synth.js';
import { Engine } from './engine.js';
import { Sequencer, SLOTS, CELL_VEL } from './sequencer.js';
import { ICONS } from './icons.js';

const $ = (s) => document.querySelector(s);
const STORE = 'mokugyo-settings-v1';
const CELL_LABEL = ['', '弱', '中', '強'];
const CHAR = { '.': 0, w: 1, m: 2, S: 3 };

// 型（プリセット）。文字列は 1 文字 = 1 刻み。. なし / w 弱 / m 中 / S 強
// marks: 小節線を引く刻みの位置（裏拍込みの番号）。省略時は 4 拍ごと。
const PRESETS = [
  { name: '読経（基本）', desc: '木魚が一定の拍を刻み、一巡の頭で鏧子が鳴る。いちばん素朴な形。',
    bpm: 84, beats: 8, subdiv: 1, p: { mokugyo: 'Smmmmmmm', keisu: 'm.......' } },
  { name: '般若心経', desc: '一字一打の速い木魚。四分ほどかけて、だんだん速くなっていく。',
    bpm: 112, beats: 16, subdiv: 1, ramp: { on: true, target: 150, seconds: 240 },
    p: { mokugyo: 'S' + 'm'.repeat(15), keisu: 'S...............' } },
  { name: '坐禅・瞑想', desc: '鏧子とりんだけが間をおいて響く。長い余韻のための型。',
    bpm: 40, beats: 16, subdiv: 1, p: { keisu: 'm...............', rin: '........w.......' } },
  { name: '法要の鳴り物', desc: '木魚に法鼓と鐃鈸、引磬が加わる、にぎやかな法要。',
    bpm: 96, beats: 8, subdiv: 2,
    p: { mokugyo: 'S.m.m.m.m.m.m.m.', taiko: 'S.......m...m.w.', nyohachi: '........S.......', inkin: 'm...............' } },
  { name: '夜のお勤め', desc: '大木魚の低い拍と、ときどき小さくりん。',
    bpm: 66, beats: 8, subdiv: 1, p: { mokugyo_l: 'Smmmmmmm', rin: '....w...' } },
  { name: '暮れ六つの鐘', desc: '梵鐘だけを、余韻が消えかけるころに撞く。',
    bpm: 20, beats: 8, subdiv: 1, p: { bonsho: 'S.......' } },
  { name: '開式の拍子木', desc: '拍子木が二つ鳴って、鏧子で始まりを告げる。',
    bpm: 60, beats: 8, subdiv: 2, p: { hyoshigi: 'S...S.......m.m.', keisu: '........S.......' } },
  { name: '木魚だけ', desc: '木魚の四拍子。作業用の BGM に。',
    bpm: 100, beats: 4, subdiv: 1, p: { mokugyo: 'Smmm' } },
  // ---- 作曲例（全楽器）
  { name: '法堂グルーヴ', tag: '作曲例', desc: '木魚の呼びかけに拍子木と鈴が応え、梵鐘と鏧子が半周ごとに交代で場を満たす四拍子の法要グルーヴ。',
    bpm: 88, beats: 32, subdiv: 2,
    p: {
      bonsho:    'w...............................................................',
      keisu:     '................................S...............w...............',
      rin:       '........m.................w.............m.......................',
      inkin:     '....w...............w.w.............m...............m..w........',
      nyohachi:  '........................m...............................w.......',
      taiko:     '..............w.m...........m.mmS.............w.m...m...m...m.mS',
      hyoshigi:  '............m.w.............m.wm............m.w...w...w...m.m.wS',
      mokugyo_l: 'm..m..m.m..m....m..m..m.m...m...S..m..m.m..m....m..m..m.m...m.m.',
      mokugyo:   'm.mwm.mwm.mwm.w.m.mwm.mwm.w.wwmmm.mwm.mwm.mwm.w.mwmwmwmwm.w.wwmm',
    } },
  { name: '七九のお勤め', tag: '変拍子', desc: '七拍子（2+2+3）と九拍子（2+2+2+3）を交互に唱える、つまずきそうでつまずかない変拍子の読経。',
    bpm: 96, beats: 32, subdiv: 2, marks: [0, 7, 16, 23, 32, 39, 48, 55],
    p: {
      bonsho:    'w...............................................................',
      keisu:     '................................S...............................',
      rin:       '................m...............................m...............',
      inkin:     '...........w......w........................w......w.............',
      nyohachi:  '.......................w...............................m........',
      taiko:     '.......m...............m......m........m...............S.....m.m',
      hyoshigi:  '....m........m......m........m.w....m........m......m.w......mwm',
      mokugyo_l: 'S.m.m..S.m.m.m..S.m.m..S.m.m.m..S.m.m..S.m.m.m..S.m.m..S.m.m.m..',
      mokugyo:   '.w.w.ww.w.w.w.ww.w.w.ww.w.w.w.wwmwmwmwwmwmwmwmwwmwmwmwwmwmwmwmww',
    } },
];

function emptyPattern() {
  return Object.fromEntries(INSTRUMENTS.map((d) => [d.id, new Array(SLOTS).fill(0)]));
}

function patternFromPreset(pr) {
  const pat = emptyPattern();
  for (const [id, str] of Object.entries(pr.p)) {
    [...str].forEach((ch, i) => {
      const slot = pr.subdiv === 1 ? i * 2 : i;
      if (slot < SLOTS) pat[id][slot] = CHAR[ch] ?? 0;
    });
  }
  return pat;
}

const defaults = () => ({
  bpm: 84, beats: 8, subdiv: 1, preset: 0, marks: null,
  pattern: patternFromPreset(PRESETS[0]),
  humanize: { time: 8, vel: 14 },
  ramp: { on: false, target: 120, seconds: 180 },
  sleepMin: 0,
  reverb: 'hondo', wet: 0.35, master: 0.8,
  inst: Object.fromEntries(INSTRUMENTS.map((d) => [d.id, { vol: 0.8, tune: 0 }])),
});

function load() {
  const d = defaults();
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (!s) return d;
    const out = { ...d, ...s, humanize: { ...d.humanize, ...s.humanize }, ramp: { ...d.ramp, ...s.ramp }, inst: { ...d.inst } };
    for (const id of Object.keys(d.inst)) out.inst[id] = { ...d.inst[id], ...(s.inst?.[id] ?? {}) };
    out.pattern = emptyPattern();
    for (const id of Object.keys(out.pattern)) if (Array.isArray(s.pattern?.[id])) out.pattern[id] = s.pattern[id].slice(0, SLOTS).concat(new Array(SLOTS).fill(0)).slice(0, SLOTS);
    if (!REVERBS[out.reverb]) out.reverb = 'hondo';
    return out;
  } catch {
    return d;
  }
}

const state = load();
let saveTimer;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => localStorage.setItem(STORE, JSON.stringify(state)), 200);
}

const engine = new Engine();
engine.masterVol = state.master;
engine.wetAmount = state.wet;
engine.reverbName = state.reverb;
for (const d of INSTRUMENTS) engine.inst[d.id] = { ...state.inst[d.id] };
const seq = new Sequencer(engine, () => state);

// ---------------------------------------------------------------- 円相（えんそう）
function drawEnso() {
  const cx = 100, cy = 100, R = 78;
  const a0 = -Math.PI * 0.42, span = Math.PI * 2 * 0.9;
  const N = 120;
  const outer = [], inner = [];
  for (let i = 0; i <= N; i++) {
    const k = i / N;
    const a = a0 + span * k;
    // 入りは太く、終わりはかすれて細く
    const w = 15 * (1 - k) ** 0.6 * (0.85 + 0.15 * Math.sin(k * 23)) + 1.2 + 4 * Math.exp(-k * 18);
    const r = R + 2.5 * Math.sin(k * 5.3);
    outer.push([cx + (r + w / 2) * Math.cos(a), cy + (r + w / 2) * Math.sin(a)]);
    inner.push([cx + (r - w / 2) * Math.cos(a), cy + (r - w / 2) * Math.sin(a)]);
  }
  const pts = outer.concat(inner.reverse());
  $('#enso-path').setAttribute('d', 'M' + pts.map((p) => p.map((v) => v.toFixed(2)).join(',')).join('L') + 'Z');
}
drawEnso();

// ---------------------------------------------------------------- 鳴り物パッド
const padEls = {};
function buildPads() {
  const wrap = $('#pads');
  for (const d of INSTRUMENTS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pad';
    b.setAttribute('aria-label', `${d.name}（${d.reading}）キー ${d.key}`);
    b.dataset.id = d.id;
    b.title = d.desc;
    b.innerHTML = `<span class="pad-icon" data-id="${d.id}">${ICONS[d.id]}</span><span class="pad-name">${d.name}</span><kbd class="pad-key">${d.key}</kbd>`;
    b.addEventListener('pointerdown', async (e) => {
      e.preventDefault();
      const r = b.getBoundingClientRect();
      const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
      const vel = e.shiftKey ? 1 : 0.38 + 0.62 * (1 - y);
      await engine.init();
      engine.play(d.id, vel);
    });
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); });
    wrap.appendChild(b);
    padEls[d.id] = b;
  }
}
buildPads();

// ---------------------------------------------------------------- 拍の型（グリッド）
let cellEls = []; // [slot] => [elements]
function buildGrid() {
  const grid = $('#grid');
  grid.innerHTML = '';
  const cols = state.subdiv === 2 ? state.beats * 2 : state.beats;
  grid.style.setProperty('--cols', cols);
  cellEls = Array.from({ length: SLOTS }, () => []);
  const marks = new Set(state.marks ?? Array.from({ length: SLOTS / 8 }, (_, i) => i * 8));

  const corner = document.createElement('div');
  corner.className = 'g-corner';
  grid.appendChild(corner);
  for (let c = 0; c < cols; c++) {
    const slot = state.subdiv === 2 ? c : c * 2;
    const h = document.createElement('div');
    h.className = 'g-head' + (slot % 2 ? ' off' : '') + (marks.has(slot) ? ' bar' : '');
    h.textContent = slot % 2 ? '・' : String(slot / 2 + 1);
    grid.appendChild(h);
    cellEls[slot].push(h);
  }
  for (const d of INSTRUMENTS) {
    const lab = document.createElement('div');
    lab.className = 'g-label';
    lab.innerHTML = `${d.name}<kbd>${d.key}</kbd>`;
    grid.appendChild(lab);
    for (let c = 0; c < cols; c++) {
      const slot = state.subdiv === 2 ? c : c * 2;
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'g-cell' + (slot % 2 ? ' off' : '') + (marks.has(slot) ? ' bar' : '');
      const set = (v) => {
        state.pattern[d.id][slot] = v;
        cell.dataset.v = v;
        cell.textContent = CELL_LABEL[v];
        cell.setAttribute('aria-label', `${d.name} ${slot % 2 ? '裏' : ''}${Math.floor(slot / 2) + 1}拍 ${CELL_LABEL[v] || 'なし'}`);
        save();
      };
      set(state.pattern[d.id][slot]);
      cell.addEventListener('click', async () => {
        const v = [2, 0, 3, 1][state.pattern[d.id][slot]]; // なし→中→強→弱→なし
        set(v);
        markCustom();
        if (v && !seq.playing) { await engine.init(); engine.play(d.id, CELL_VEL[v]); }
      });
      cell.addEventListener('contextmenu', (e) => { e.preventDefault(); set(0); markCustom(); });
      grid.appendChild(cell);
      cellEls[slot].push(cell);
    }
  }
}

function markCustom() {
  if (state.preset !== -1) {
    state.preset = -1;
    renderPresetState();
    save();
  }
}

function buildPresets() {
  const wrap = $('#presets');
  PRESETS.forEach((pr, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip' + (pr.tag ? ' special' : '');
    b.setAttribute('role', 'radio');
    b.dataset.i = i;
    b.innerHTML = `<kbd>${(i + 1) % 10}</kbd>${pr.name}${pr.tag ? `<small>${pr.tag}</small>` : ''}`;
    b.addEventListener('click', () => applyPreset(i));
    wrap.appendChild(b);
  });
  const own = document.createElement('button');
  own.type = 'button';
  own.className = 'chip own';
  own.setAttribute('role', 'radio');
  own.dataset.i = -1;
  own.textContent = '自分の型';
  own.addEventListener('click', () => openSettings());
  wrap.appendChild(own);
}

function renderPresetState() {
  for (const b of document.querySelectorAll('#presets .chip')) {
    const on = +b.dataset.i === state.preset;
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', String(on));
  }
  const pr = PRESETS[state.preset];
  $('#preset-desc').textContent = pr ? pr.desc : '詳細設定で編んだ自分の型です。';
}

function fillSelects() {
  $('#beats').innerHTML = Array.from({ length: 32 }, (_, i) => `<option value="${i + 1}">${i + 1} 拍</option>`).join('');
  $('#reverb').innerHTML = Object.entries(REVERBS).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join('');
}

function applyPreset(i) {
  const pr = PRESETS[i];
  if (!pr) return;
  state.preset = i;
  state.bpm = pr.bpm;
  state.beats = pr.beats;
  state.subdiv = pr.subdiv;
  state.pattern = patternFromPreset(pr);
  state.marks = pr.marks ?? null;
  state.ramp = pr.ramp ? { ...pr.ramp } : { ...state.ramp, on: false };
  save();
  syncUI();
  buildGrid();
}

// ---------------------------------------------------------------- 楽器ごとの設定
const NOTE = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
function noteName(f) {
  const m = 69 + 12 * Math.log2(f / 440);
  const n = Math.round(m);
  const cents = Math.round((m - n) * 100);
  return `${NOTE[((n % 12) + 12) % 12]}${Math.floor(n / 12) - 1}${cents ? (cents > 0 ? ' +' : ' −') + Math.abs(cents) + '¢' : ''}`;
}
function buildInstSettings() {
  const wrap = $('#inst-settings');
  for (const d of INSTRUMENTS) {
    const row = document.createElement('div');
    row.className = 'inst-row';
    const tuneable = d.pitched;
    row.innerHTML = `
      <div class="inst-name">${d.name}<small>${d.reading}</small></div>
      <label class="inst-vol">音量<input type="range" min="0" max="1" step="0.01" value="${state.inst[d.id].vol}"></label>
      <label class="inst-tune">音程<input type="range" min="-12" max="12" step="0.5" value="${state.inst[d.id].tune}" ${tuneable ? '' : 'disabled'}>
        <output></output></label>`;
    const [vol, tune] = row.querySelectorAll('input');
    const out = row.querySelector('output');
    const showTune = () => {
      const t = state.inst[d.id].tune;
      const sign = t > 0 ? '+' : t < 0 ? '−' : '±';
      out.textContent = d.f0 ? `${sign}${Math.abs(t)} 半音 · ${noteName(d.f0 * 2 ** (t / 12))}` : `${sign}${Math.abs(t)} 半音`;
    };
    showTune();
    vol.addEventListener('input', () => { state.inst[d.id].vol = +vol.value; engine.setInstVolume(d.id, +vol.value); save(); });
    tune.addEventListener('input', () => { state.inst[d.id].tune = +tune.value; showTune(); save(); });
    tune.addEventListener('change', async () => {
      engine.setInstTune(d.id, +tune.value);
      await engine.init();
      engine.play(d.id, 0.7);
    });
    tune.addEventListener('dblclick', () => { tune.value = 0; tune.dispatchEvent(new Event('input')); tune.dispatchEvent(new Event('change')); });
    wrap.appendChild(row);
  }
}

// ---------------------------------------------------------------- テンポ・再生
function setBpm(v, { fromInput = false } = {}) {
  v = Math.round(Math.min(240, Math.max(20, Number(v) || state.bpm)));
  state.bpm = v;
  if (!fromInput) $('#bpm').value = v;
  $('#bpm-range').value = v;
  save();
}

let taps = [];
function tap() {
  const now = performance.now();
  if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
  taps.push(now);
  taps = taps.slice(-6);
  if (taps.length >= 2) {
    const iv = (taps[taps.length - 1] - taps[0]) / (taps.length - 1);
    setBpm(60000 / iv);
  }
  const b = $('#tap');
  b.animate([{ background: 'var(--gold-dim)' }, { background: 'transparent' }], { duration: 200 });
}

async function togglePlay() {
  if (seq.playing) seq.stop();
  else {
    await seq.start();
    updatePlayButton();
  }
}
seq.onStop = () => { updatePlayButton(); clearStepMark(); };
function updatePlayButton() {
  const b = $('#play');
  b.setAttribute('aria-pressed', String(seq.playing));
  b.querySelector('.play-label').textContent = seq.playing ? '停止' : '開始';
  document.body.classList.toggle('playing', seq.playing);
}

// ---------------------------------------------------------------- 視覚（音と同期）
const visQueue = [];
engine.onHit = (id, t, vel) => visQueue.push({ kind: 'hit', id, t, vel });
seq.onStep = (slot, t) => visQueue.push({ kind: 'step', slot, t });
let markedSlot = -1;
function clearStepMark() {
  if (markedSlot >= 0) for (const el of cellEls[markedSlot] ?? []) el.classList.remove('now');
  markedSlot = -1;
}
const enso = $('#enso');
function frame() {
  if (engine.ready) {
    const now = engine.now - engine.latency;
    while (visQueue.length && visQueue[0].t <= now) {
      const ev = visQueue.shift();
      if (ev.kind === 'hit') {
        const pad = padEls[ev.id];
        if (pad) {
          const icon = pad.firstElementChild;
          icon.classList.remove('hit');
          void icon.offsetWidth; // アニメーションを最初からやり直す
          icon.style.setProperty('--v', ev.vel.toFixed(2));
          icon.classList.add('hit');
          pad.animate(
            [{ boxShadow: `0 0 0 2px var(--gold), 0 0 ${14 + 24 * ev.vel}px var(--glow)` }, { boxShadow: '0 0 0 1px var(--line)' }],
            { duration: 380, easing: 'ease-out' },
          );
        }
        const big = ev.id === 'bonsho' || ev.id === 'keisu' || ev.id === 'taiko';
        enso.animate(
          [{ transform: `scale(${1 + (big ? 0.05 : 0.025) * ev.vel})`, opacity: 1 }, { transform: 'scale(1)', opacity: 0.85 }],
          { duration: big ? 900 : 260, easing: 'cubic-bezier(.2,.7,.3,1)' },
        );
      } else if (seq.playing) {
        clearStepMark();
        markedSlot = ev.slot;
        for (const el of cellEls[ev.slot] ?? []) el.classList.add('now');
      }
    }
    visQueue.sort((a, b) => a.t - b.t);
    if (visQueue.length > 400) visQueue.splice(0, visQueue.length - 400);
    if (seq.playing) {
      const b = seq.currentBpm;
      $('#bpm-now').textContent = state.ramp.on ? `いま ${b.toFixed(1)} BPM` : '';
      if (seq.sleepAt) {
        const left = Math.max(0, seq.sleepAt - performance.now());
        $('#sleep-left').textContent = seq.fading ? 'まもなく止まります…' : `あと ${Math.floor(left / 60000)} 分 ${String(Math.floor((left % 60000) / 1000)).padStart(2, '0')} 秒`;
      } else $('#sleep-left').textContent = '';
    } else {
      $('#bpm-now').textContent = '';
      $('#sleep-left').textContent = '';
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------------------------------------------------------------- UI の同期とイベント
function syncUI() {
  $('#bpm').value = state.bpm;
  $('#bpm-range').value = state.bpm;
  renderPresetState();
  $('#beats').value = String(state.beats);
  $('#subdiv').value = String(state.subdiv);
  $('#reverb').value = state.reverb;
  $('#wet').value = state.wet;
  $('#master').value = state.master;
  $('#ht').value = state.humanize.time;
  $('#hv').value = state.humanize.vel;
  $('#ht-val').textContent = `${state.humanize.time} ms`;
  $('#hv-val').textContent = `${state.humanize.vel} %`;
  $('#ramp-on').checked = state.ramp.on;
  $('#ramp-target').value = state.ramp.target;
  $('#ramp-sec').value = state.ramp.seconds;
  $('#ramp-target-val').textContent = `${state.ramp.target} BPM`;
  const s = state.ramp.seconds;
  $('#ramp-sec-val').textContent = s >= 60 ? `${Math.floor(s / 60)} 分${s % 60 ? ` ${s % 60} 秒` : ''}` : `${s} 秒`;
  $('#sleep').value = String(state.sleepMin);
}

fillSelects();
buildPresets();
buildInstSettings();
syncUI();
buildGrid();

$('#play').addEventListener('click', togglePlay);
$('#bpm').addEventListener('input', (e) => { if (e.target.value !== '') setBpm(e.target.value, { fromInput: true }); });
$('#bpm').addEventListener('change', (e) => setBpm(e.target.value));
$('#bpm-range').addEventListener('input', (e) => setBpm(e.target.value));
$('#bpm-down').addEventListener('click', () => setBpm(state.bpm - 1));
$('#bpm-up').addEventListener('click', () => setBpm(state.bpm + 1));
$('#tap').addEventListener('click', tap);
$('#silence').addEventListener('click', () => engine.silence());
$('#beats').addEventListener('change', (e) => { state.beats = +e.target.value; state.marks = null; markCustom(); save(); buildGrid(); });
$('#subdiv').addEventListener('change', (e) => { state.subdiv = +e.target.value; markCustom(); save(); buildGrid(); });
$('#clear').addEventListener('click', () => { state.pattern = emptyPattern(); markCustom(); save(); buildGrid(); });
$('#reverb').addEventListener('change', (e) => { state.reverb = e.target.value; engine.setReverb(state.reverb); save(); });
$('#wet').addEventListener('input', (e) => { state.wet = +e.target.value; engine.setWet(state.wet); save(); });
$('#master').addEventListener('input', (e) => { state.master = +e.target.value; engine.setMaster(state.master); save(); });
$('#ht').addEventListener('input', (e) => { state.humanize.time = +e.target.value; syncUI(); save(); });
$('#hv').addEventListener('input', (e) => { state.humanize.vel = +e.target.value; syncUI(); save(); });
$('#ramp-on').addEventListener('change', (e) => {
  state.ramp.on = e.target.checked;
  if (seq.playing) seq.startTime = engine.now; // 今から加速を始める
  save();
});
$('#ramp-target').addEventListener('input', (e) => { state.ramp.target = +e.target.value; syncUI(); save(); });
$('#ramp-sec').addEventListener('input', (e) => { state.ramp.seconds = +e.target.value; syncUI(); save(); });
$('#sleep').addEventListener('change', (e) => { state.sleepMin = +e.target.value; if (seq.playing) seq.armSleep(); save(); });

// ---------------------------------------------------------------- 詳細設定ダイアログ
const dlg = $('#settings');
function openSettings() {
  if (dlg.open) return;
  buildGrid();
  dlg.showModal();
}
$('#open-settings').addEventListener('click', openSettings);
$('#close-settings').addEventListener('click', () => dlg.close());
dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); }); // 外側クリックで閉じる

// ---------------------------------------------------------------- キーボード
const KEYMAP = Object.fromEntries(INSTRUMENTS.map((d) => [`Key${d.key}`, d.id]));
window.addEventListener('keydown', async (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const tag = e.target.tagName;
  const typing = (tag === 'INPUT' && !['range', 'checkbox'].includes(e.target.type)) || tag === 'TEXTAREA' || tag === 'SELECT';
  if (typing && e.key !== 'Escape') return;
  const isRange = tag === 'INPUT' && e.target.type === 'range';

  const id = KEYMAP[e.code] ?? (e.code === 'Space' ? 'mokugyo' : null);
  if (id) {
    e.preventDefault();
    if (e.repeat) return;
    await engine.init();
    engine.play(id, e.shiftKey ? 1.0 : 0.72);
    return;
  }
  if (e.repeat && !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
  switch (e.key) {
    case 'Enter':
      if (tag === 'BUTTON') return; // ボタン自身の操作を優先
      e.preventDefault(); togglePlay(); break;
    case 'p': case 'P':
      togglePlay(); break;
    case 't': case 'T':
      tap(); break;
    case 'Escape':
      if (dlg.open) return; // ダイアログを閉じるのを優先
      engine.silence(); break;
    case 'ArrowUp': case 'ArrowDown':
      if (isRange) return;
      e.preventDefault();
      setBpm(state.bpm + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1)); break;
    default:
      if (/^[0-9]$/.test(e.key)) applyPreset((+e.key + 9) % 10);
  }
});

// 画面を閉じても鳴り続けるよう、復帰時に AudioContext を起こす
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && engine.ready && engine.ctx.state !== 'running' && seq.playing) engine.ctx.resume();
});
