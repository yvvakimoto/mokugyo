// 音ゲーの譜面づくり（DOM にも Web Audio にも触らない、純粋な計算）
import { INSTRUMENTS } from './synth.js';
import { RES, SLOTS } from './sequencer.js';

// レーンはホームポジションのキー（荒行は上の段も）。laneGap: 同じレーンの最小間隔（秒）、anyGap: 別レーンとの最小間隔、chord: 同時押しの上限
export const DIFFS = [
  { id: 'shoshin', name: '初心', note: 'やさしい', codes: ['KeyD', 'KeyF', 'KeyJ', 'KeyK'], laneGap: 0.45, anyGap: 0.3, chord: 2, approach: 2.3 },
  { id: 'shugyo', name: '修行', note: 'ふつう', codes: ['KeyS', 'KeyD', 'KeyF', 'KeyJ', 'KeyK', 'KeyL'], laneGap: 0.26, anyGap: 0.14, chord: 2, approach: 2.0 },
  // 荒行は全 14 楽器。キーボードの並び（上の段は中段のあいだ）どおり左から Q A W S E D F | U J I K O L ;
  { id: 'aragyo', name: '荒行', note: '全楽器・むずかしい',
    codes: ['KeyQ', 'KeyA', 'KeyW', 'KeyS', 'KeyE', 'KeyD', 'KeyF', 'KeyU', 'KeyJ', 'KeyI', 'KeyK', 'KeyO', 'KeyL', 'Semicolon'],
    laneGap: 0.125, anyGap: 0.06, chord: 3, approach: 1.7 },
];

const BY_CODE = Object.fromEntries(INSTRUMENTS.map((d) => [d.code, d]));
const KEY_LABEL = Object.fromEntries(INSTRUMENTS.map((d) => [d.code, d.key]));
const TARGET_SECONDS = 100;
const EPS = 1e-4;

/** スロットの発音時刻（周回の頭からの秒）。Sequencer.scheduleSlot と同じスウィングをかける */
export function slotTime(song, slot, spb) {
  const stride = RES / song.subdiv;
  const step = (slot / stride) | 0;
  const swing = song.subdiv > 1 && step % 2 === 1 ? (song.swing ?? 0) * (spb / song.subdiv) : 0;
  return (slot * spb) / RES + swing;
}

/**
 * 譜面を作る。
 * @returns {{ lanes, notes, backing, loops, loopDur, spb, duration, perLoop, raw }}
 *   lanes: [{ code, key, id, name, sub }]（sub: 本来そのキーの楽器が曲に無く、別の楽器が代わりに入った）
 *   notes: [{ t, lane, cell, id }]（t は曲頭からの秒、時刻順）
 *   backing: 自動で鳴らす型（レーンで打つ音を抜いたもの）
 */
export function buildChart(song, diff, bpm = song.bpm) {
  const spb = 60 / bpm;
  const beats = Math.max(1, Math.min(32, song.beats | 0));
  const n = Math.min(SLOTS, beats * RES);
  const stride = RES / song.subdiv;
  const loopDur = beats * spb;
  const cellAt = (id, slot) => song.pattern?.[id]?.[slot] ?? 0;

  const count = {};
  for (const d of INSTRUMENTS) {
    let c = 0;
    for (let s = 0; s < n; s += stride) if (cellAt(d.id, s)) c++;
    count[d.id] = c;
  }

  // レーンの楽器: キーに対応する楽器。その楽器の出番が無いレーンには、レーン外で出番の多い楽器が代打に入る
  const lanes = diff.codes.map((code) => ({ code, key: KEY_LABEL[code] ?? code, id: BY_CODE[code].id, name: BY_CODE[code].name, sub: false }));
  const onLane = new Set(lanes.map((l) => l.id));
  const bench = INSTRUMENTS.filter((d) => !onLane.has(d.id) && count[d.id] > 0).sort((a, b) => count[b.id] - count[a.id]);
  for (const lane of lanes) {
    if (count[lane.id] > 0 || !bench.length) continue;
    const d = bench.shift();
    lane.id = d.id; lane.name = d.name; lane.sub = true;
  }

  let loops = Math.max(1, Math.round(TARGET_SECONDS / loopDur));

  // 一周ぶんの候補
  const cand = [];
  lanes.forEach((lane, li) => {
    for (let s = 0; s < n; s += stride) {
      const cell = cellAt(lane.id, s);
      if (cell) cand.push({ slot: s, t: slotTime(song, s, spb), lane: li, cell, id: lane.id });
    }
  });
  const raw = cand.length;
  // 強い音・拍の頭を優先して残す
  const align = (s) => (s % RES === 0 ? 2 : s % (RES / 2) === 0 ? 1 : 0);
  cand.sort((a, b) => b.cell - a.cell || align(b.slot) - align(a.slot) || a.t - b.t || a.lane - b.lane);
  const circ = (a, b) => {
    const d = Math.abs(a - b);
    return loops > 1 ? Math.min(d, loopDur - d) : d;
  };
  const kept = [];
  for (const c of cand) {
    let ok = true, chord = 1;
    for (const k of kept) {
      const d = circ(c.t, k.t);
      if (k.lane === c.lane) { if (d < diff.laneGap - EPS) { ok = false; break; } }
      else if (d < EPS) { if (++chord > diff.chord) { ok = false; break; } }
      else if (d < diff.anyGap - EPS) { ok = false; break; }
    }
    if (ok) kept.push(c);
  }
  kept.sort((a, b) => a.t - b.t || a.lane - b.lane);

  // 音符が少なすぎる曲は長めに（最長 3 分）
  while (kept.length && kept.length * loops < 12 && (loops + 1) * loopDur <= 180) loops++;

  // 自動伴奏: 元の型から、残した音符だけ抜く（間引いた音は伴奏として鳴る）
  const backing = {};
  for (const d of INSTRUMENTS) if (count[d.id]) backing[d.id] = song.pattern[d.id].slice(0, SLOTS);
  for (const k of kept) backing[k.id][k.slot] = 0;

  const notes = [];
  for (let L = 0; L < loops; L++) for (const k of kept) notes.push({ t: L * loopDur + k.t, lane: k.lane, cell: k.cell, id: k.id });
  // 一周がとても短い曲で、周回をまたいで詰まりすぎる音を落とす
  const last = [];
  const out = [];
  for (const nt of notes) {
    if (last[nt.lane] != null && nt.t - last[nt.lane] < diff.laneGap - EPS) continue;
    last[nt.lane] = nt.t;
    out.push(nt);
  }

  return { lanes, notes: out, backing, loops, loopDur, spb, duration: loops * loopDur, perLoop: kept.length, raw };
}
