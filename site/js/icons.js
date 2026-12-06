// 鳴り物のゆるいアイコン（SVG）。打つと .hit クラスで動く。
// 目玉は共通部品。ちょっと間の抜けた顔つきにしている。

const eye = (x, y, r = 5) =>
  `<g class="eye"><circle cx="${x}" cy="${y}" r="${r}" fill="#fff" stroke="#2a1d14" stroke-width="1.5"/><circle class="pupil" cx="${x + r * 0.25}" cy="${y + r * 0.2}" r="${r * 0.48}" fill="#2a1d14"/></g>`;
const blush = (x, y) => `<ellipse cx="${x}" cy="${y}" rx="4" ry="2.4" fill="#ff8a7a" opacity=".55"/>`;
const waves = (x, y, flip = 1) =>
  `<g class="fx" stroke="#f3d98f" stroke-width="2.6" fill="none" stroke-linecap="round">
    <path d="M${x} ${y - 8} q${6 * flip} 8 0 16"/><path d="M${x + 7 * flip} ${y - 13} q${9 * flip} 13 0 26"/></g>`;
const sparks = (x, y) =>
  `<g class="fx" stroke="#ffe7a3" stroke-width="2.6" stroke-linecap="round">
    <path d="M${x} ${y - 14}v-7"/><path d="M${x + 11} ${y - 9}l5-5"/><path d="M${x - 11} ${y - 9}l-5-5"/><path d="M${x + 15} ${y + 1}h7"/><path d="M${x - 15} ${y + 1}h-7"/></g>`;
const cushion = (cx, y, w, c = '#7a2a2a') =>
  `<rect x="${cx - w / 2}" y="${y}" width="${w}" height="9" rx="4.5" fill="${c}"/><rect x="${cx - w / 2 + 4}" y="${y + 2}" width="${w - 8}" height="2" rx="1" fill="#fff" opacity=".18"/>`;

function mokugyo(scale, body, dark) {
  return `<svg viewBox="0 0 100 100" class="ico">
    <g class="body">
      ${cushion(50, 80, 64 * scale + 6)}
      <g class="squash">
        <ellipse cx="50" cy="${78 - 26 * scale}" rx="${34 * scale}" ry="${27 * scale}" fill="${body}" stroke="${dark}" stroke-width="2.5"/>
        <path d="M${50 - 25 * scale} ${76 - 18 * scale} q${25 * scale} ${14 * scale} ${50 * scale} 0" stroke="${dark}" stroke-width="3.5" fill="none" stroke-linecap="round"/>
        <path d="M${50 - 20 * scale} ${78 - 40 * scale} q${4 * scale} -${5 * scale} ${8 * scale} 0 M${50 + 12 * scale} ${78 - 40 * scale} q${4 * scale} -${5 * scale} ${8 * scale} 0" stroke="${dark}" stroke-width="1.6" fill="none" opacity=".5"/>
        ${eye(50 - 11 * scale, 78 - 30 * scale, 5.5 * scale)}${eye(50 + 11 * scale, 78 - 30 * scale, 5.5 * scale)}
        ${blush(50 - 22 * scale, 78 - 20 * scale)}${blush(50 + 22 * scale, 78 - 20 * scale)}
      </g>
    </g>
    <g class="mallet"><rect x="74" y="6" width="5" height="34" rx="2.5" fill="#c9a06a" transform="rotate(35 76 40)"/><circle cx="88" cy="15" r="8" fill="#e8dcc6" stroke="#8b7355" stroke-width="2"/></g>
    ${waves(15, 40, -1)}
  </svg>`;
}

function bowl(w, h, y, gold = '#d8b15a', face = true) {
  const cx = 50;
  return `<path d="M${cx - w / 2} ${y} h${w} q-${w * 0.08} ${h} -${w / 2} ${h} q-${w * 0.42} 0 -${w / 2} -${h}z" fill="${gold}" stroke="#7d5c1c" stroke-width="2.5"/>
    <ellipse cx="${cx}" cy="${y}" rx="${w / 2}" ry="${w * 0.08}" fill="#a07a2a" stroke="#7d5c1c" stroke-width="2"/>
    <path d="M${cx - w * 0.34} ${y + h * 0.25} q${w * 0.06} ${h * 0.4} ${w * 0.2} ${h * 0.55}" stroke="#fff6d8" stroke-width="2.5" fill="none" opacity=".6" stroke-linecap="round"/>
    ${face ? `${eye(cx - w * 0.15, y + h * 0.42, w * 0.075)}${eye(cx + w * 0.15, y + h * 0.42, w * 0.075)}<path d="M${cx - 4} ${y + h * 0.66} q4 3 8 0" stroke="#5a3d10" stroke-width="2" fill="none" stroke-linecap="round"/>` : ''}`;
}

export const ICONS = {
  mokugyo_l: mokugyo(1.12, '#9a4b2a', '#4e2312'),
  mokugyo: mokugyo(0.88, '#c06a35', '#5a2a12'),

  hyoshigi: `<svg viewBox="0 0 100 100" class="ico">
    <path class="string" d="M38 22 q12 -14 24 0" stroke="#d9c7a0" stroke-width="2" fill="none"/>
    <g class="stickL"><rect x="24" y="20" width="16" height="64" rx="3" fill="#d6a56b" stroke="#6b4423" stroke-width="2.5"/>${eye(32, 40, 4.5)}<path d="M28 56 h8" stroke="#6b4423" stroke-width="2" stroke-linecap="round"/></g>
    <g class="stickR"><rect x="60" y="20" width="16" height="64" rx="3" fill="#e0b47c" stroke="#6b4423" stroke-width="2.5"/>${eye(68, 40, 4.5)}<path d="M64 56 q4 4 8 0" stroke="#6b4423" stroke-width="2" fill="none" stroke-linecap="round"/></g>
    ${sparks(50, 30)}
  </svg>`,

  keisu: `<svg viewBox="0 0 100 100" class="ico">
    <g class="body">${cushion(50, 82, 80, '#2d4a6b')}<g class="wobble">${bowl(74, 44, 38)}</g></g>
    ${waves(86, 46)}${waves(14, 46, -1)}
  </svg>`,

  rin: `<svg viewBox="0 0 100 100" class="ico">
    <g class="body">${cushion(46, 80, 56, '#8a2b3a')}<g class="wobble">${bowl(46, 32, 48, '#e3c066')}</g></g>
    <g class="mallet"><rect x="70" y="18" width="4" height="40" rx="2" fill="#7a4a24" transform="rotate(28 72 58)"/></g>
    ${sparks(46, 40)}
  </svg>`,

  inkin: `<svg viewBox="0 0 100 100" class="ico">
    <g class="shake">
      <rect x="47" y="50" width="6" height="44" rx="3" fill="#6b3d1e"/>
      <rect x="40" y="62" width="20" height="4" rx="2" fill="#c64a3a"/><rect x="40" y="70" width="20" height="4" rx="2" fill="#c64a3a"/>
      ${bowl(36, 26, 26, '#e8c873')}
    </g>
    <g class="mallet"><rect x="72" y="10" width="3" height="34" rx="1.5" fill="#b8b8c0" transform="rotate(30 73 44)"/></g>
    ${sparks(50, 18)}
  </svg>`,

  nyohachi: `<svg viewBox="0 0 100 100" class="ico">
    <g class="plateL"><ellipse cx="26" cy="52" rx="10" ry="32" fill="#d9b55c" stroke="#7d5c1c" stroke-width="2.5"/><ellipse cx="24" cy="52" rx="4" ry="9" fill="#a07a2a"/><path d="M14 46 h-6 M14 58 h-6" stroke="#c64a3a" stroke-width="3" stroke-linecap="round"/>${eye(30, 38, 4)}</g>
    <g class="plateR"><ellipse cx="74" cy="52" rx="10" ry="32" fill="#e3c066" stroke="#7d5c1c" stroke-width="2.5"/><ellipse cx="76" cy="52" rx="4" ry="9" fill="#a07a2a"/><path d="M86 46 h6 M86 58 h6" stroke="#c64a3a" stroke-width="3" stroke-linecap="round"/>${eye(70, 38, 4)}</g>
    <g class="fx boom" fill="#ffe7a3"><path d="M50 30 l4 12 l12 -4 l-8 10 l10 8 l-13 0 l-1 13 l-6 -11 l-8 9 l2 -13 l-12 -3 l12 -5 l-4 -12 l9 8z"/></g>
  </svg>`,

  taiko: `<svg viewBox="0 0 100 100" class="ico">
    <path d="M22 92 l10 -20 M78 92 l-10 -20" stroke="#5a3a1e" stroke-width="5" stroke-linecap="round"/>
    <g class="squash">
      <ellipse cx="50" cy="52" rx="36" ry="30" fill="#8b3a22" stroke="#3e1a0c" stroke-width="2.5"/>
      <ellipse cx="50" cy="52" rx="27" ry="24" fill="#f2e6cf" stroke="#3e1a0c" stroke-width="2"/>
      <g fill="#3e1a0c">${[0, 60, 120, 180, 240, 300].map((a) => `<circle cx="${50 + 31.5 * Math.cos((a * Math.PI) / 180)}" cy="${52 + 27 * Math.sin((a * Math.PI) / 180)}" r="1.8"/>`).join('')}</g>
      ${eye(41, 46, 5.5)}${eye(59, 46, 5.5)}
      <ellipse class="mouth" cx="50" cy="62" rx="5" ry="3.5" fill="#7a2a1a"/>
    </g>
    <g class="mallet"><rect x="74" y="4" width="5" height="34" rx="2.5" fill="#c9a06a" transform="rotate(30 76 38)"/></g>
    ${waves(12, 52, -1)}
  </svg>`,

  bonsho: `<svg viewBox="0 0 100 100" class="ico">
    <rect x="6" y="6" width="88" height="6" rx="2" fill="#5a3a1e"/>
    <g class="swing">
      <rect x="46" y="10" width="8" height="8" fill="#3e3a33"/>
      <path d="M30 20 q20 -6 40 0 l4 52 q2 6 -4 8 h-40 q-6 -2 -4 -8z" fill="#5d6b5a" stroke="#2c332a" stroke-width="2.5"/>
      <path d="M30 50 h40 M31 64 h38" stroke="#2c332a" stroke-width="2" opacity=".6"/>
      <g fill="#3a4538">${[0, 1, 2, 3].map((r) => [0, 1, 2].map((c) => `<circle cx="${36 + c * 5}" cy="${27 + r * 5}" r="1.5"/>`).join('')).join('')}</g>
      ${eye(57, 34, 5)}${eye(66, 34, 4)}
      <path d="M54 44 q6 4 12 0" stroke="#1d231c" stroke-width="2" fill="none" stroke-linecap="round"/>
    </g>
    <g class="log"><rect x="80" y="54" width="34" height="9" rx="4.5" fill="#b08455" stroke="#5a3a1e" stroke-width="2"/><path d="M86 54 v-46 M104 54 v-46" stroke="#d9c7a0" stroke-width="1.2"/></g>
    ${waves(16, 62, -1)}
  </svg>`,
};
