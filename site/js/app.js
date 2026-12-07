import { INSTRUMENTS, INSTRUMENT_MAP, REVERBS } from './synth.js';
import { Engine } from './engine.js';
import { Sequencer, SLOTS, RES, CELL_VEL } from './sequencer.js';
import { ICONS } from './icons.js';

const $ = (s) => document.querySelector(s);
const BPM_MAX = 600;
const STORE = 'mokugyo-settings-v2';
const STORE_V1 = 'mokugyo-settings-v1';
const CELL_LABEL = ['', '弱', '中', '強'];
const CHAR = { '.': 0, w: 1, m: 2, S: 3 };
// URL で自分の型を表す楽器の文字（キー配置を変えても、共有済みの URL が壊れないよう固定）
const URL_LETTER = { mokugyo_l: 'a', mokugyo: 's', hyoshigi: 'd', keisu: 'f', rin: 'g', inkin: 'h', nyohachi: 'j', taiko: 'k', bonsho: 'l', horagai: 'z', juzu: 'x', shakujo: 'c', om: 'v', katsu: 'n' };

// 型（プリセット）。文字列は 1 文字 = 1 刻み。. なし / w 弱 / m 中 / S 強
// id: URL（?kata=id）で使う名前。marks: 小節線を引く刻みの位置（その型の刻み単位）。省略時は 4 拍ごと。
// swing: 刻みの裏を遅らせる割合（0〜0.6）。
const PRESETS = [
  { id: 'dokyo', name: '読経（基本）', desc: '木魚が一定の拍を刻み、一巡の頭で鏧子が鳴る。いちばん素朴な形。',
    bpm: 84, beats: 8, subdiv: 1, p: { mokugyo: 'Smmmmmmm', keisu: 'm.......' } },
  { id: 'hannya-rta', alias: ['hannya'], name: '般若心経', tag: 'RTA', rta: true,
    desc: '木魚の一打で一字。開始のテンポから少しずつ速くなり（開始 +38 BPM まで）、読み切るまでのタイムを計る。速さは開始 BPM で決める。',
    bpm: 112, beats: 16, subdiv: 1, ramp: { on: true, delta: 38, seconds: 240 },
    p: { mokugyo: 'S' + 'm'.repeat(15), keisu: 'S...............' } },
  { id: 'zazen', name: '坐禅・瞑想', desc: '鏧子とりんだけが間をおいて響く。長い余韻のための型。',
    bpm: 40, beats: 16, subdiv: 1, p: { keisu: 'm...............', rin: '........w.......' } },
  { id: 'hoyo', name: '法要の鳴り物', desc: '木魚に法鼓と鐃鈸、引磬が加わる、にぎやかな法要。',
    bpm: 96, beats: 8, subdiv: 2,
    p: { mokugyo: 'S.m.m.m.m.m.m.m.', taiko: 'S.......m...m.w.', nyohachi: '........S.......', inkin: 'm...............' } },
  { id: 'yoru', name: '夜のお勤め', desc: '大木魚の低い拍と、ときどき小さくりん。',
    bpm: 66, beats: 8, subdiv: 1, p: { mokugyo_l: 'Smmmmmmm', rin: '....w...' } },
  { id: 'kureroku', name: '暮れ六つの鐘', desc: '梵鐘だけを、余韻が消えかけるころに撞く。',
    bpm: 20, beats: 8, subdiv: 1, p: { bonsho: 'S.......' } },
  { id: 'kaishiki', name: '開式の拍子木', desc: '拍子木が二つ鳴って、鏧子で始まりを告げる。',
    bpm: 60, beats: 8, subdiv: 2, p: { hyoshigi: 'S...S.......m.m.', keisu: '........S.......' } },
  { id: 'mokugyo', name: '木魚だけ', desc: '木魚の四拍子。作業用の BGM に。',
    bpm: 100, beats: 4, subdiv: 1, p: { mokugyo: 'Smmm' } },
  // ---- 作曲例（全楽器）
  { id: 'gokuraku-funk', alias: ['hodo-groove'], name: '極楽ファンク', tag: '作曲例',
    desc: '法鼓のキックと拍子木のスネアに数珠のハットが絡み、「喝！」でブレイク、法螺貝で極楽へ突入する跳ねた寺院ファンク。',
    bpm: 104, beats: 32, subdiv: 4, swing: 0.25, marks: [0, 16, 32, 48, 64, 80, 96, 112],
    p: {
      bonsho:    'w...............................................................................................................................',
      keisu:     '................................................................S...............................m...............................',
      rin:       '..............................m.........................m.....................................w.....m...........................',
      inkin:     '......................w...................w...............................m...............m...............w.....................',
      nyohachi:  '................................w...............................m...............................................................',
      horagai:   '........................................................S...............................................................w.......',
      om:        'm...............................w...............................................................S...............................',
      katsu:     '......................................................S.......................................m.................................',
      shakujo:   '............................w...............w.......m.......................m...............m...................m...............',
      juzu:      '..w...w...w...w...w...w...w...w.w.m.w.m.w.m.w.m.w.m.w.m.........w.mww.mww.mww.mww.mww.mww.mww.mw................w.w.w.w.wwwwmmmm',
      taiko:     'S..m..m...m.....S..m..m...m..m.mS..m..m...m.....S..m..m.........S..m..m...m.....S..m..m...m..m.mS...............m.....m...m.wmmS',
      hyoshigi:  '....S..w....S.......S..w.w..S.ww....S..w....S.......S...w.wwm.mS....S..w....S.......S..w.w..S.ww............m.......m...m...S.mS',
      mokugyo_l: 'm.....m..m....m.m..m.....m..m...m.....m..m....m.m..m............S.....m..m....m.m..m.....m..m...m.....w...m.....m...m...m.m.m.mm',
      mokugyo:   'm.wm.wmwm.wm.wmwm.wm.wmwm.wm.wmwm.wm.wmwm.wm.wmwm.wm.wmww.w.w.w.mwwmwwmwmwwmwwmwmwwmwwmwmwwmwwmwm..w..w.m..w..w.m.wmw.wmmwwmmwmm',
    } },
  { id: 'shichiku', name: '七九のお勤め・突破', tag: '変拍子',
    desc: '七拍子（2+2+3）と九拍子（2+2+2+3）の読経に数珠と錫杖が加わり、法螺貝に煽られて「喝！」の一声で突き抜ける。',
    bpm: 104, beats: 32, subdiv: 4, marks: [0, 14, 32, 46, 64, 78, 96, 110], ramp: { on: true, target: 126, seconds: 240 },
    p: {
      bonsho:    'w...............................................................................................................................',
      keisu:     '................................................................S...............................................................',
      rin:       '................................m.................................................w.............m...............................',
      inkin:     '......................w.....................w.......................w.......w.........w.......w.....w.......w.........w.........',
      nyohachi:  '..............................................w...............................w...............................S.................',
      horagai:   '........................................................................................................S.......................',
      om:        'm.............w.................w...............................m...............................................................',
      katsu:     '..............................................................m...............................................S.................',
      shakujo:   '..........................w.....m.........................w.....m.........................m.....m...............................',
      juzu:      '................................m.w.m.w.m.w.w.m.w.m.w.m.w.m.w.w.mwwwmwwwmwwwwwmwwwmwwwmwwwmwwwwwmwwwmwwwmwwwwwmwwwmwwwmwwwmmmmmm',
      taiko:     '..............m...............................m.............m.........m.......m.....m.......m...m.....m.......S.....m...m.m.m.mS',
      hyoshigi:  '........m.................m.............m...w.............m..w.w........S.................S..w..........S..w.w............S.wmwS',
      mokugyo_l: 'S...m...m.....S...m...m...m.....S...m...m.....S...m...m...m.....S...m...m.....S...m...m...m.....S...m...m.....S...m...m...m.....',
      mokugyo:   '..w...w...w.w...w...w...w...w.w...ww..ww..w.ww..ww..ww..ww..w.wwm.wwm.wwm.w.wwm.wwm.wwm.wwm.w.wwm.wwm.wwm.w.wwm.wwm.wwm.wwmwmwmm',
    } },
  { id: 'jomon-goma-trance', name: '縄文護摩 ─ 火と森の三密', tag: 'ポリリズム',
    desc: '空海の真言の底に眠る縄文の森の恍惚を、三・四・五の拍が絡み合う護摩火のポリリズムで呼び覚ます。',
    bpm: 112, beats: 30, subdiv: 4, marks: [0, 12, 24, 36, 48, 60, 72, 84, 96, 108],
    ramp: { on: true, target: 138, seconds: 240 }, reverb: 'yamadera', wet: 0.38,
    p: {
      mokugyo_l: 'S...m...m...m...m...m...m...m...m...m...m...m...m...m...m...S...m...m...m...m...m...m...m...m...m...m...m...m...m...m...',
      mokugyo:   'm..w..m..w..m..w..m..w..m..w..m..w..m..w..m..w..m..w..m..w..m..w..m..w..m..w..m..w..m..w..m..w..m..w..m..w..m..w..m..w..',
      hyoshigi:  'm....w....m....w....m....w....m....w....m....w....m....w....S....m....S....m....S....m....S....m....S....m....S....m....',
      shakujo:   '....w.......w.......w.......w.......w.......w.......w.......m.......m.......m.......m.......m.......m.......m.......m...',
      juzu:      '.wmw.wmw.wmw.wmw.wmw.wmw.wmw.wmw.wmw.wmw.wmw.wmw.wmw.wmw.wmw.wmw.wmw.wmw.wmw.wmw.wmw.wmw.wmw.wmw.wmw.wmw.wmw.wmw.wmw.wmw',
      taiko:     'S...........m..w....m...m.....S.....m...m....w..m.....w.w.m.S.....w.....m.....w.m...m.....S.....m...m.w..m..m.w.m.m.SwSm',
      om:        'm.......................w.......................w.......................m.......................w.......................',
      horagai:   '..............................w...........................................................S.............................',
      keisu:     '............................................................m...........................................................',
      rin:       '....................w...........................................................w.......................................',
      inkin:     '...............w.............................w.............................w............................................',
      nyohachi:  'm...........................................................w...........................................................',
      bonsho:    'w.......................................................................................................................',
      katsu:     '.........................................................................................................w..............',
    } },
  { id: 'bonno-blast', name: '百八煩悩・秒殺ブラスト', tag: 'スピードコア',
    desc: '木魚は一巡でちょうど百八打。法鼓と拍子木のブラストビートで煩悩を秒で滅し、「喝！」で息継ぎ、108 秒かけて BPM 600 の彼岸へ爆走する寺院スピードコア。',
    bpm: 300, beats: 32, subdiv: 4, marks: [0, 16, 32, 48, 64, 80, 96, 112],
    ramp: { on: true, target: 600, seconds: 108 }, reverb: 'shodo', wet: 0.2,
    p: {
      bonsho:    'S...............................................................................................................................',
      keisu:     '................................................................S...............................................................',
      rin:       '....................................................................w.......m...................................................',
      inkin:     '......................................w.......w.......w.................................m...m.m.................................',
      nyohachi:  'm...............................................................m...............................S...............................',
      horagai:   '................................................................................S...............................................',
      om:        'm...............................................................S...............................................................',
      katsu:     '............................................................S...............................................................S...',
      shakujo:   '........m...............m.......m...............m...................w.......w...m...m...m...m...S.......m.......m.......m.......',
      juzu:      '..w...w...w...w...w...w...w...w.wmwwwmwwwmwwwmwwwmwwwmwwwmww............................wwwwmmmmmwmwmwmwmwmwmwmwmwmwmwmwmmmm....',
      taiko:     'S.m.m.m.S.m.m.m.S.m.m.m.S.m.m.mmS...S...S...S.mmS...S...S.mmS...S.......m.......m...m...m.m.m.mmS.m.S.m.S.m.S.mmS.m.S.m.SmSm....',
      hyoshigi:  '.w.m.w.m.w.m.w.m.w.m.w.m.w.m.mSS....S..w....S.ww....S..w..wwS...........S.......w.w.w.w.wwwwmmSS.m.m.m.m.m.m.m.m.m.m.m.mSSSS....',
      mokugyo_l: 'S...m...m...m...S...m...m...m.....m...m...m...m...m...m...m.....S..m..m...S..m..m.......m...m.m.S..m..m.S..m..m.S..m..m.S.m.S...',
      mokugyo:   'SwmwSwmwSwmwSwmwSwmwSwmwSwmwSwmwmwm.mwm.mwm.mwm.mwm.mwm.mwm.mwm.S.m.m.m.m.m.m.m.wwwwwwwwmmmmmmSSSwmwSwmwSwmwSwmwSmmmSmmmSmmm....',
    } },
];

function emptyPattern() {
  return Object.fromEntries(INSTRUMENTS.map((d) => [d.id, new Array(SLOTS).fill(0)]));
}

function patternFromPreset(pr) {
  const pat = emptyPattern();
  for (const [id, str] of Object.entries(pr.p)) {
    [...str].forEach((ch, i) => {
      const slot = i * (RES / pr.subdiv);
      if (slot < SLOTS) pat[id][slot] = CHAR[ch] ?? 0;
    });
  }
  return pat;
}

const defaults = () => ({
  bpm: 84, beats: 8, subdiv: 1, swing: 0, preset: 0, marks: null,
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
    let s = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (!s) {
      // 旧形式（裏拍単位・64 刻み）からの移行
      s = JSON.parse(localStorage.getItem(STORE_V1) || 'null');
      if (!s) return d;
      for (const id of Object.keys(s.pattern ?? {})) {
        const old = s.pattern[id];
        s.pattern[id] = new Array(SLOTS).fill(0);
        old.forEach((v, j) => { if (j * 2 < SLOTS) s.pattern[id][j * 2] = v; });
      }
      if (s.marks) s.marks = s.marks.map((m) => m * 2);
    }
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
  saveTimer = setTimeout(() => {
    localStorage.setItem(STORE, JSON.stringify(state));
    history.replaceState(null, '', shareURL());
  }, 200);
}

// ---------------------------------------------------------------- URL で型を指定
// ?kata=hodo-groove           … 型を名前で（番号 ?kata=9 でも可）
// ?kata=hodo-groove&bpm=120   … テンポだけ変える
// ?kata=custom&bpm=90&beats=8&sub=2&swing=0.2&s=S.m.m.m.&f=m        … 自分の型
//    楽器は URL_LETTER の文字（キー配置とは別に固定。a 大木魚, s 木魚, d 拍子木, f 鏧子 …）
//    1 文字 = 1 刻み（. なし / w 弱 / m 中 / S 強）。末尾の . は省略できる
function shareURL() {
  const q = new URLSearchParams();
  const pr = PRESETS[state.preset];
  if (pr) {
    q.set('kata', pr.id);
    if (state.bpm !== pr.bpm) q.set('bpm', state.bpm);
  } else {
    q.set('kata', 'custom');
    q.set('bpm', state.bpm);
    q.set('beats', state.beats);
    q.set('sub', state.subdiv);
    if (state.swing) q.set('swing', state.swing);
    const stride = RES / state.subdiv;
    for (const d of INSTRUMENTS) {
      let str = '';
      for (let i = 0; i < state.beats * state.subdiv; i++) str += '.wmS'[state.pattern[d.id][i * stride]];
      str = str.replace(/\.+$/, '');
      if (str) q.set(URL_LETTER[d.id], str);
    }
    if (state.marks) q.set('marks', state.marks.map((m) => m / stride).join('.'));
  }
  if (mode !== 'play') q.set('mode', mode);
  return `${location.pathname}?${q.toString().replace(/%2E/g, '.')}`;
}

function applyURL() {
  const q = new URLSearchParams(location.search);
  const kata = q.get('kata');
  if (!kata) return false;
  const clampInt = (v, a, b, dflt) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : dflt; };
  let idx = PRESETS.findIndex((p) => p.id === kata || p.alias?.includes(kata));
  if (idx < 0 && /^\d+$/.test(kata)) idx = +kata - 1;
  if (PRESETS[idx]) {
    applyPresetState(idx);
  } else if (kata === 'custom') {
    state.preset = -1;
    state.beats = clampInt(q.get('beats'), 1, 32, 8);
    state.subdiv = [1, 2, 4].includes(+q.get('sub')) ? +q.get('sub') : 1;
    state.swing = Math.min(0.6, Math.max(0, parseFloat(q.get('swing')) || 0));
    state.ramp = { ...state.ramp, on: false, delta: undefined };
    const stride = RES / state.subdiv;
    state.pattern = emptyPattern();
    for (const d of INSTRUMENTS) {
      const str = q.get(URL_LETTER[d.id]) ?? '';
      [...str].slice(0, state.beats * state.subdiv).forEach((ch, i) => { state.pattern[d.id][i * stride] = CHAR[ch] ?? 0; });
    }
    const m = q.get('marks');
    state.marks = m ? m.split('.').map(Number).filter(Number.isFinite).map((x) => x * stride) : null;
  } else return false;
  if (q.has('bpm')) state.bpm = clampInt(q.get('bpm'), 20, BPM_MAX, state.bpm);
  return true;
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
  const cols = state.beats * state.subdiv;
  const stride = RES / state.subdiv;
  grid.style.setProperty('--cols', cols);
  grid.dataset.subdiv = state.subdiv;
  cellEls = Array.from({ length: SLOTS }, () => []);
  const marks = new Set(state.marks ?? Array.from({ length: SLOTS / (RES * 4) }, (_, i) => i * RES * 4));

  const corner = document.createElement('div');
  corner.className = 'g-corner';
  grid.appendChild(corner);
  for (let c = 0; c < cols; c++) {
    const slot = c * stride;
    const h = document.createElement('div');
    h.className = 'g-head' + (slot % RES ? ' off' : '') + (marks.has(slot) ? ' bar' : '');
    h.textContent = slot % RES ? '・' : String(slot / RES + 1);
    grid.appendChild(h);
    cellEls[slot].push(h);
  }
  for (const d of INSTRUMENTS) {
    const lab = document.createElement('div');
    lab.className = 'g-label';
    lab.innerHTML = `${d.name}<kbd>${d.key}</kbd>`;
    grid.appendChild(lab);
    for (let c = 0; c < cols; c++) {
      const slot = c * stride;
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'g-cell' + (slot % RES ? ' off' : '') + (marks.has(slot) ? ' bar' : '');
      const set = (v) => {
        state.pattern[d.id][slot] = v;
        cell.dataset.v = v;
        cell.textContent = CELL_LABEL[v];
        cell.setAttribute('aria-label', `${d.name} ${Math.floor(slot / RES) + 1}拍${slot % RES ? `の${(slot % RES) / stride + 1}つ目` : ''} ${CELL_LABEL[v] || 'なし'}`);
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
    b.innerHTML = `${i < 10 ? `<kbd>${(i + 1) % 10}</kbd>` : ''}${pr.name}${pr.tag ? `<small>${pr.tag}</small>` : ''}`;
    b.addEventListener('click', () => applyPreset(i));
    wrap.appendChild(b);
  });
  const own = document.createElement('button');
  own.type = 'button';
  own.className = 'chip own';
  own.setAttribute('role', 'radio');
  own.dataset.i = -1;
  own.textContent = '自分の型';
  own.addEventListener('click', () => setMode('dtm'));
  wrap.appendChild(own);
  // DTM の型選び（同じものをセレクトで）
  $('#dtm-preset').innerHTML = PRESETS.map((pr, i) => `<option value="${i}">${pr.name}${pr.tag ? `（${pr.tag}）` : ''}</option>`).join('')
    + '<option value="-1">自分の型</option>';
}

function renderPresetState() {
  for (const b of document.querySelectorAll('#presets .chip')) {
    const on = +b.dataset.i === state.preset;
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', String(on));
  }
  renderRta();
  const pr = PRESETS[state.preset];
  $('#preset-desc').textContent = pr ? pr.desc : 'DTM で編んだ自分の型です。';
  $('#dtm-preset').value = String(state.preset);
}

function fillSelects() {
  $('#beats').innerHTML = Array.from({ length: 32 }, (_, i) => `<option value="${i + 1}">${i + 1} 拍</option>`).join('');
  $('#reverb').innerHTML = Object.entries(REVERBS).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join('');
}

function applyPreset(i) {
  if (!PRESETS[i]) return;
  applyPresetState(i);
  save();
  syncUI();
  buildGrid();
}

function applyPresetState(i) {
  const pr = PRESETS[i];
  state.preset = i;
  state.bpm = pr.bpm;
  state.beats = pr.beats;
  state.subdiv = pr.subdiv;
  state.swing = pr.swing ?? 0;
  state.pattern = patternFromPreset(pr);
  state.marks = pr.marks ? pr.marks.map((m) => m * (RES / pr.subdiv)) : null;
  state.ramp = pr.ramp ? { target: state.ramp.target, ...pr.ramp } : { ...state.ramp, on: false, delta: undefined };
  // 響きを指定している型（深い残響が要る曲など）は、場所と量も切り替える
  if (pr.reverb && REVERBS[pr.reverb]) { state.reverb = pr.reverb; engine.setReverb(pr.reverb); }
  if (typeof pr.wet === 'number') { state.wet = pr.wet; engine.setWet(pr.wet); }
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
  v = Math.round(Math.min(BPM_MAX, Math.max(20, Number(v) || state.bpm)));
  state.bpm = v;
  if (!fromInput) { $('#bpm').value = v; $('#dtm-bpm').value = v; }
  $('#bpm-range').value = v;
  if (state.ramp.delta != null) syncUI(); // 到達テンポ（開始 + 差）の表示を更新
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
  const b = mode === 'dtm' ? $('#dtm-tap') : $('#tap');
  b.animate([{ background: 'var(--gold-dim)' }, { background: 'transparent' }], { duration: 200 });
}

async function togglePlay() {
  if (seq.playing) seq.stop();
  else {
    rtaReset();
    await seq.start();
    updatePlayButton();
  }
}
seq.onStop = () => { updatePlayButton(); clearStepMark(); };
function updatePlayButton() {
  for (const b of [$('#play'), $('#dtm-play')]) {
    b.setAttribute('aria-pressed', String(seq.playing));
    b.querySelector('.play-label').textContent = seq.playing ? '停止' : '開始';
  }
  document.body.classList.toggle('playing', seq.playing);
}

// ---------------------------------------------------------------- 視覚（音と同期）
const visQueue = [];
let noKudoku = false; // 輪廻の音は功徳に数えない
// 音ゲー中は伴奏も鳴るので一打ごとには数えない（成仏させたら +100）
engine.onHit = (id, t, vel) => visQueue.push({ kind: 'hit', id, t, vel, noKudoku: noKudoku || mode === 'game' });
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
        if (!ev.noKudoku) addKudoku(1, pad);
        if (ev.id === 'mokugyo' && !ev.noKudoku) rtaAdvance();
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
      } else if (ev.kind === 'build') {
        document.body.classList.add('building');
      } else if (ev.kind === 'drop') {
        document.body.classList.remove('building');
        const fl = $('#flash');
        fl.textContent = '成仏';
        fl.classList.remove('go', 'rinne');
        void fl.offsetWidth;
        fl.classList.add('go');
        addKudoku(100, $('#enso-wrap'));
      } else if (seq.playing) {
        clearStepMark();
        markedSlot = ev.slot;
        for (const el of cellEls[ev.slot] ?? []) el.classList.add('now');
      }
    }
    visQueue.sort((a, b) => a.t - b.t);
    if (visQueue.length > 400) visQueue.splice(0, visQueue.length - 400);
    if (rta.t0 && !rta.done) $('#rta-time').textContent = fmtTime((performance.now() - rta.t0) / 1000);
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

// ---------------------------------------------------------------- 功徳カウンター
const KUDOKU = 'mokugyo-kudoku';
let kudoku = Number(localStorage.getItem(KUDOKU)) || 0;
let kudokuSave;
function renderKudoku() {
  $('#kudoku-n').textContent = kudoku.toLocaleString('ja-JP');
  document.body.classList.toggle('enlightened', kudoku >= 1000);
}
function addKudoku(n, anchor) {
  const prev = kudoku;
  kudoku += n;
  renderKudoku();
  const counter = $('#kudoku');
  counter.animate([{ transform: 'scale(1.12)' }, { transform: 'scale(1)' }], { duration: 160 });
  if (anchor && anchor.querySelectorAll('.float').length < 6) {
    const f = document.createElement('span');
    f.className = 'float' + (n >= 100 ? ' big' : '');
    f.textContent = `功徳 +${n}`;
    f.style.left = `${35 + Math.random() * 30}%`;
    f.addEventListener('animationend', () => f.remove());
    anchor.appendChild(f);
  }
  const m0 = Math.floor(prev / 108), m1 = Math.floor(kudoku / 108);
  if (m1 > m0 && m1 <= 108) {
    // 108 ごとに煩悩がひとつ消える。最初と 10 個ごとには梵鐘、それ以外はりん
    if (m1 === 1 || m1 % 10 === 0) engine.play('bonsho', 0.45, engine.now + 0.25);
    else engine.play('rin', 0.35, engine.now + 0.1);
    toast(m1 === 108 ? '煩悩 108 個、すべて消えた。解脱。' : `煩悩がひとつ消えた（${m1} / 108）`);
  }
  if (prev < 1000 && kudoku >= 1000) toast('功徳 1,000。後光が差してきた。');
  clearTimeout(kudokuSave);
  kudokuSave = setTimeout(() => localStorage.setItem(KUDOKU, String(kudoku)), 500);
}
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}
renderKudoku();

// ---------------------------------------------------------------- 成仏（ビルドアップ → ドロップ）
async function jobutsu() {
  const r = await seq.drop();
  if (!r) return;
  visQueue.push({ kind: 'build', t: r.start }, { kind: 'drop', t: r.drop });
}
$('#jobutsu').addEventListener('click', jobutsu);

// ---------------------------------------------------------------- 輪廻（功徳リセット。成仏の対）
// 誤って功徳を失わないよう、1 回目で構え、3 秒以内にもう一度押すと生まれ直す
let rinneArmed = 0, rinneTimer, rinneAnim;
async function rinne() {
  const btn = $('#rinne');
  if (performance.now() - rinneArmed > 3000) {
    rinneArmed = performance.now();
    btn.classList.add('armed');
    btn.firstChild.textContent = 'もう一度で輪廻 ';
    clearTimeout(rinneTimer);
    rinneTimer = setTimeout(disarmRinne, 3000);
    toast(kudoku ? `功徳 ${kudoku.toLocaleString('ja-JP')} を手放しますか？もう一度押すと輪廻します` : 'まだ功徳がありません。もう一度押しても何も起きません');
    return;
  }
  disarmRinne();
  const lost = kudoku;
  kudoku = 0;
  clearTimeout(kudokuSave);
  localStorage.setItem(KUDOKU, '0');
  // 数字がぐるぐる減っていく
  cancelAnimationFrame(rinneAnim);
  const t0 = performance.now(), dur = Math.min(1600, 400 + lost);
  const spin = () => {
    const k = Math.min(1, (performance.now() - t0) / dur);
    $('#kudoku-n').textContent = Math.round(lost * (1 - k) ** 2).toLocaleString('ja-JP');
    if (k < 1) rinneAnim = requestAnimationFrame(spin);
    else renderKudoku();
  };
  spin();
  document.body.classList.remove('enlightened');
  $('#kudoku').animate([{ transform: 'rotate(0) scale(1)' }, { transform: 'rotate(-720deg) scale(0.6)' }, { transform: 'rotate(-720deg) scale(1)' }], { duration: 1100, easing: 'ease-in-out' });
  const fl = $('#flash');
  fl.textContent = '輪廻';
  fl.classList.remove('go', 'rinne');
  void fl.offsetWidth;
  fl.classList.add('go', 'rinne');
  // 成仏の「ドーン」の逆：低い声と鐘が沈んでいく
  await engine.init();
  const t = engine.now + 0.02;
  noKudoku = true;
  engine.play('om', 0.8, t);
  engine.play('bonsho', 0.7, t + 0.05);
  engine.play('mokugyo_l', 0.9, t);
  engine.play('mokugyo', 0.6, t + 0.35);
  engine.play('mokugyo', 0.42, t + 0.75);
  noKudoku = false;
  toast(lost ? `輪廻転生。功徳 ${lost.toLocaleString('ja-JP')} は露と消え、またゼロから` : '輪廻転生。もとからゼロでした');
}
function disarmRinne() {
  rinneArmed = 0;
  clearTimeout(rinneTimer);
  const btn = $('#rinne');
  btn.classList.remove('armed');
  btn.firstChild.textContent = '輪廻 ';
}
$('#rinne').addEventListener('click', rinne);

// ---------------------------------------------------------------- 般若心経 RTA
const SUTRA = '摩訶般若波羅蜜多心経 観自在菩薩 行深般若波羅蜜多時 照見五蘊皆空 度一切苦厄 舎利子 色不異空 空不異色 色即是空 空即是色 受想行識 亦復如是 舎利子 是諸法空相 不生不滅 不垢不浄 不増不減 是故空中 無色 無受想行識 無眼耳鼻舌身意 無色声香味触法 無眼界 乃至無意識界 無無明 亦無無明尽 乃至無老死 亦無老死尽 無苦集滅道 無智亦無得 以無所得故 菩提薩埵 依般若波羅蜜多故 心無罣礙 無罣礙故 無有恐怖 遠離一切顛倒夢想 究竟涅槃 三世諸仏 依般若波羅蜜多故 得阿耨多羅三藐三菩提 故知般若波羅蜜多 是大神呪 是大明呪 是無上呪 是無等等呪 能除一切苦 真実不虚 故説般若波羅蜜多呪 即説呪曰 羯諦羯諦 波羅羯諦 波羅僧羯諦 菩提薩婆訶 般若心経';
const RTA_BEST = 'mokugyo-rta-best';
const rta = { idx: 0, t0: null, done: false, chars: [], maxBpm: 0 };
const fmtTime = (sec) => `${Math.floor(sec / 60)}:${(sec % 60).toFixed(2).padStart(5, '0')}`;
function buildSutra() {
  const wrap = $('#sutra-text');
  wrap.innerHTML = '';
  rta.chars = [];
  for (const ch of SUTRA) {
    const sp = document.createElement('span');
    if (ch === ' ') sp.className = 'gap';
    else { sp.textContent = ch; rta.chars.push(sp); }
    wrap.appendChild(sp);
  }
}
function rtaActive() { return !!PRESETS[state.preset]?.rta; }
function rtaReset() {
  rta.idx = 0; rta.t0 = null; rta.done = false; rta.maxBpm = 0;
  for (const c of rta.chars) c.className = '';
  $('#rta-time').textContent = fmtTime(0);
  $('#rta-count').textContent = `0 / ${rta.chars.length}`;
  $('#sutra-text').scrollTop = 0;
  const best = Number(localStorage.getItem(RTA_BEST));
  $('#rta-best').textContent = best ? fmtTime(best) : '—';
}
function rtaAdvance() {
  if (!rtaActive() || !seq.playing || rta.done) return;
  if (rta.t0 === null) rta.t0 = performance.now();
  rta.maxBpm = Math.max(rta.maxBpm, seq.currentBpm);
  const cur = rta.chars[rta.idx];
  rta.chars[rta.idx - 1]?.classList.replace('now', 'read');
  cur.classList.add('now');
  const box = $('#sutra-text');
  if (cur.offsetTop - box.scrollTop > box.clientHeight * 0.6) box.scrollTop = cur.offsetTop - box.clientHeight * 0.35;
  rta.idx++;
  $('#rta-count').textContent = `${rta.idx} / ${rta.chars.length}`;
  if (rta.idx >= rta.chars.length) rtaFinish();
}
function rtaFinish() {
  rta.done = true;
  const sec = (performance.now() - rta.t0) / 1000;
  seq.stop();
  engine.play('keisu', 1, engine.now + 0.25);
  engine.play('rin', 0.9, engine.now + 0.9);
  rta.chars[rta.chars.length - 1].classList.replace('now', 'read');
  $('#rta-time').textContent = fmtTime(sec);
  const best = Number(localStorage.getItem(RTA_BEST));
  const isBest = !best || sec < best;
  if (isBest) localStorage.setItem(RTA_BEST, String(sec));
  $('#rta-best').textContent = fmtTime(isBest ? sec : best);
  $('#rta-result').textContent = `読了 ${fmtTime(sec)}（最高 ${Math.round(rta.maxBpm)} BPM）${isBest ? ' — 自己ベスト更新！' : ''}`;
  addKudoku(rta.chars.length, $('#sutra'));
}
function renderRta() {
  const on = rtaActive();
  $('#sutra').hidden = !on;
  if (on && !seq.playing) {
    rtaReset();
    $('#rta-result').textContent = '開始を押すと、木魚の一打ごとに一字ずつ読み進みます。';
  }
}
buildSutra();

// ---------------------------------------------------------------- UI の同期とイベント
/** 緩急の到達テンポ。delta があれば「開始 BPM + delta」 */
function rampTargetBpm() {
  const r = state.ramp;
  return r.delta != null ? Math.min(BPM_MAX, state.bpm + r.delta) : r.target;
}

function syncUI() {
  $('#bpm').value = state.bpm;
  $('#dtm-bpm').value = state.bpm;
  $('#bpm-range').value = state.bpm;
  renderPresetState();
  $('#beats').value = String(state.beats);
  $('#subdiv').value = String(state.subdiv);
  $('#reverb').value = state.reverb;
  $('#wet').value = state.wet;
  $('#master').value = state.master;
  $('#ht').value = state.humanize.time;
  $('#hv').value = state.humanize.vel;
  $('#swing').value = state.swing;
  $('#swing-val').textContent = state.swing ? `${Math.round(state.swing * 100)} %` : 'なし';
  $('#ht-val').textContent = `${state.humanize.time} ms`;
  $('#hv-val').textContent = `${state.humanize.vel} %`;
  $('#ramp-on').checked = state.ramp.on;
  const rampTarget = rampTargetBpm();
  $('#ramp-target').value = rampTarget;
  $('#ramp-sec').value = state.ramp.seconds;
  $('#ramp-target-val').textContent = state.ramp.delta != null ? `${rampTarget} BPM（開始 +${state.ramp.delta}）` : `${rampTarget} BPM`;
  const s = state.ramp.seconds;
  $('#ramp-sec-val').textContent = s >= 60 ? `${Math.floor(s / 60)} 分${s % 60 ? ` ${s % 60} 秒` : ''}` : `${s} 秒`;
  $('#sleep').value = String(state.sleepMin);
}

if (applyURL()) save();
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
$('#swing').addEventListener('input', (e) => { state.swing = +e.target.value; markCustom(); syncUI(); save(); });
for (const btn of [$('#copy-url'), $('#dtm-copy-url')]) {
  const label = btn.textContent;
  btn.addEventListener('click', async () => {
    const url = new URL(shareURL(), location.href).href;
    try { await navigator.clipboard.writeText(url); btn.textContent = 'コピーしました'; }
    catch { prompt('この URL をコピーしてください', url); }
    setTimeout(() => { btn.textContent = label; }, 1600);
  });
}
$('#dtm-play').addEventListener('click', togglePlay);
$('#dtm-tap').addEventListener('click', tap);
$('#dtm-bpm').addEventListener('input', (e) => { if (e.target.value !== '') { setBpm(e.target.value, { fromInput: true }); $('#bpm').value = state.bpm; } });
$('#dtm-bpm').addEventListener('change', (e) => setBpm(e.target.value));
$('#dtm-preset').addEventListener('change', (e) => { const i = +e.target.value; if (i >= 0) applyPreset(i); });
$('#ht').addEventListener('input', (e) => { state.humanize.time = +e.target.value; syncUI(); save(); });
$('#hv').addEventListener('input', (e) => { state.humanize.vel = +e.target.value; syncUI(); save(); });
$('#ramp-on').addEventListener('change', (e) => {
  state.ramp.on = e.target.checked;
  if (seq.playing) seq.startTime = engine.now; // 今から加速を始める
  save();
});
$('#ramp-target').addEventListener('input', (e) => {
  // 開始 BPM との差で動いている（般若心経）ときは、その差を変える
  if (state.ramp.delta != null) state.ramp.delta = +e.target.value - state.bpm;
  else state.ramp.target = +e.target.value;
  syncUI(); save();
});
$('#ramp-sec').addEventListener('input', (e) => { state.ramp.seconds = +e.target.value; syncUI(); save(); });
$('#sleep').addEventListener('change', (e) => { state.sleepMin = +e.target.value; if (seq.playing) seq.armSleep(); save(); });

// ---------------------------------------------------------------- 詳細設定ダイアログ
const dlg = $('#settings');
function openSettings() {
  if (dlg.open) return;
  dlg.showModal();
}
$('#open-settings').addEventListener('click', openSettings);
$('#close-settings').addEventListener('click', () => dlg.close());
dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); }); // 外側クリックで閉じる

// ---------------------------------------------------------------- モード（再生 / DTM / 音ゲー）
const MODES = ['play', 'dtm', 'game'];
let game = null; // 音ゲーは開いたときに読み込む
let gameLoading = null;
function gameSongs() {
  return PRESETS.map((pr) => ({
    id: pr.id, name: pr.name, tag: pr.tag, desc: pr.desc, bpm: pr.bpm, beats: pr.beats, subdiv: pr.subdiv,
    swing: pr.swing ?? 0, pattern: patternFromPreset(pr),
  }));
}
async function loadGame() {
  if (game) return game;
  gameLoading ??= import('./game.js').then(({ createGame }) => {
    game = createGame({
      engine,
      root: $('#game-root'),
      songs: gameSongs(),
      getCustomSong: () => ({
        id: 'custom', name: '自分の型', tag: '', desc: 'DTM で編んだ型', bpm: state.bpm, beats: state.beats,
        subdiv: state.subdiv, swing: state.swing, pattern: state.pattern,
      }),
      onJobutsu: () => { showFlash('成仏'); addKudoku(100, $('#game-root')); },
      onExit: () => setMode('play'),
    });
    return game;
  }).catch((err) => {
    gameLoading = null;
    console.error(err);
    $('#game-root').innerHTML = '<p class="game-error">音ゲーを読み込めませんでした。通信状態を確かめて、もう一度開いてください。</p>';
    return null;
  });
  return gameLoading;
}

let mode = 'play';
async function setMode(m, { initial = false } = {}) {
  if (!MODES.includes(m)) m = 'play';
  const prev = mode;
  if (m === prev && !initial) return;
  mode = m;
  document.body.dataset.mode = m;
  $('#mode-play').hidden = m !== 'play';
  $('#mode-dtm').hidden = m !== 'dtm';
  $('#mode-game').hidden = m !== 'game';
  for (const t of document.querySelectorAll('.mode-tab')) {
    const on = t.dataset.mode === m;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
  }
  if (prev === 'game' && m !== 'game') game?.close();
  if (m === 'game') {
    if (seq.playing) seq.stop(); // 音ゲーは自分の拍で鳴らす
    const g = await loadGame();
    if (g && mode === 'game') g.open();
  }
  if (m === 'dtm') buildGrid();
  if (!initial) save();
}
for (const t of document.querySelectorAll('.mode-tab')) {
  t.addEventListener('click', () => setMode(t.dataset.mode));
  t.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    e.stopPropagation();
    const i = (MODES.indexOf(mode) + (e.key === 'ArrowRight' ? 1 : MODES.length - 1)) % MODES.length;
    setMode(MODES[i]).then(() => document.querySelector(`.mode-tab[data-mode="${MODES[i]}"]`).focus());
  });
}
setMode(new URLSearchParams(location.search).get('mode') ?? 'play', { initial: true });

function showFlash(text, cls = '') {
  const fl = $('#flash');
  fl.textContent = text;
  fl.classList.remove('go', 'rinne');
  void fl.offsetWidth;
  fl.classList.add('go', ...(cls ? [cls] : []));
}

// ---------------------------------------------------------------- キーボード
const KEYMAP = Object.fromEntries(INSTRUMENTS.map((d) => [d.code, d.id]));
window.addEventListener('keydown', async (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const tag = e.target.tagName;
  const typing = (tag === 'INPUT' && !['range', 'checkbox'].includes(e.target.type)) || tag === 'TEXTAREA' || tag === 'SELECT';
  if (typing && e.key !== 'Escape') return;
  const isRange = tag === 'INPUT' && e.target.type === 'range';

  if (mode === 'game') {
    if (dlg.open) return;
    if (game?.handleKey(e)) { e.preventDefault(); return; }
    if ((e.key === 'm' || e.key === 'M') && !game?.playing && !e.repeat) setMode('play');
    return; // 音ゲー中は鳴り物キーもゲームに任せる
  }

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
    case 'b': case 'B':
      jobutsu(); break;
    case 'r': case 'R':
      rinne(); break;
    case 't': case 'T':
      tap(); break;
    case 'm': case 'M':
      setMode(MODES[(MODES.indexOf(mode) + 1) % MODES.length]); break;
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

window.addEventListener('keyup', (e) => { if (mode === 'game') game?.handleKeyUp?.(e); });

// 画面を閉じても鳴り続けるよう、復帰時に AudioContext を起こす
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && engine.ready && engine.ctx.state !== 'running' && seq.playing) engine.ctx.resume();
});
