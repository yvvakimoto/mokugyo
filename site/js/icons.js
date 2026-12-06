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

  // ---- ここから下の動きは css/icons-extra.css にある
  horagai: `<svg viewBox="0 0 100 100" class="ico">
    <g class="puff">
      <path d="M7 42 l16 -4 v16 l-16 -4z" fill="#d8b15a" stroke="#7d5c1c" stroke-width="2" stroke-linejoin="round"/>
      <path d="M21 40 C32 24 56 18 70 28 C82 37 82 63 70 72 C56 82 32 72 21 54z" fill="#f6e6d2" stroke="#8a6a55" stroke-width="2.5"/>
      <path d="M31 33 q6 14 0 29 M42 27 q8 20 0 43 M54 25 q9 24 0 50" stroke="#d5a98f" stroke-width="2" fill="none" stroke-linecap="round"/>
      <path d="M24 37 l5 -9 M33 29 l4 -9 M44 24 l3 -9 M56 23 l1 -9" stroke="#8a6a55" stroke-width="2.5" stroke-linecap="round"/>
      <ellipse cx="71" cy="50" rx="7" ry="17" fill="#ef9f92" stroke="#8a6a55" stroke-width="2.5"/>
      <ellipse cx="72" cy="50" rx="3" ry="10" fill="#b65c58"/>
      ${eye(40, 46, 5.2)}${eye(54, 46, 5.2)}
      ${blush(34, 56)}
      <ellipse cx="47" cy="58" rx="2.6" ry="3.2" fill="#8a4a3a"/>
      <path d="M26 62 q18 16 40 10" stroke="#c64a3a" stroke-width="2.5" fill="none" stroke-linecap="round"/>
      <g class="tassel horagai-tassel"><path d="M40 72 v10" stroke="#c64a3a" stroke-width="2.5" stroke-linecap="round"/><path d="M36 82 h8 l2 12 h-12z" fill="#e8843a" stroke="#8a3a1a" stroke-width="1.5" stroke-linejoin="round"/></g>
    </g>
    ${waves(84, 50)}
  </svg>`,

  juzu: `<svg viewBox="0 0 100 100" class="ico">
    <g class="rattle">
      <circle cx="50" cy="42" r="27" fill="none" stroke="#5a2a12" stroke-width="1.5"/>
      ${Array.from({ length: 17 }, (_, i) => {
        const a = ((i + 1) / 18) * Math.PI * 2 + Math.PI / 2;
        return `<circle cx="${(50 + 27 * Math.cos(a)).toFixed(1)}" cy="${(42 + 27 * Math.sin(a)).toFixed(1)}" r="4.8" fill="${i % 4 === 2 ? '#e8dcc6' : i % 2 ? '#8b4a26' : '#a85d30'}" stroke="#4e2312" stroke-width="1.5"/>`;
      }).join('')}
      <g class="tassel juzu-tassel">
        <path d="M50 78 v6" stroke="#6b3fa0" stroke-width="2.5"/>
        <circle cx="50" cy="84" r="2.6" fill="#e8dcc6" stroke="#4e2312" stroke-width="1.2"/>
        <path d="M45 87 h10 l3 11 h-16z" fill="#7d4fc0" stroke="#3d2466" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M48 89 v8 M52 89 v8" stroke="#3d2466" stroke-width="1" opacity=".6"/>
      </g>
      <circle cx="50" cy="69" r="9.5" fill="#c06a35" stroke="#4e2312" stroke-width="2"/>
      ${eye(46.3, 68, 3.3)}${eye(53.7, 68, 3.3)}
      <path d="M47.5 74 q2.5 2 5 0" stroke="#4e2312" stroke-width="1.4" fill="none" stroke-linecap="round"/>
    </g>
    ${sparks(50, 44)}
  </svg>`,

  shakujo: `<svg viewBox="0 0 100 100" class="ico">
    <g class="thump">
      <rect x="47.2" y="42" width="5.6" height="56" rx="2.8" fill="#6b3d1e" stroke="#3e1f0c" stroke-width="1.5"/>
      <path d="M50 42 C27 36 26 10 50 5 C74 10 73 36 50 42z" fill="none" stroke="#7d5c1c" stroke-width="7.5" stroke-linejoin="round"/>
      <path d="M50 42 C27 36 26 10 50 5 C74 10 73 36 50 42z" fill="none" stroke="#e3c066" stroke-width="4" stroke-linejoin="round"/>
      <rect x="44.5" y="39" width="11" height="7" rx="2" fill="#d8b15a" stroke="#7d5c1c" stroke-width="2"/>
      <path d="M50 9 l3.5 6 h-7z" fill="#d8b15a" stroke="#7d5c1c" stroke-width="1.5" stroke-linejoin="round"/>
      <circle cx="50" cy="25" r="9.5" fill="#e8c873" stroke="#7d5c1c" stroke-width="2"/>
      ${eye(46.3, 24, 3.3)}${eye(53.7, 24, 3.3)}
      <path d="M47 30.5 q3 2.4 6 0" stroke="#5a3d10" stroke-width="1.5" fill="none" stroke-linecap="round"/>
      <g class="ringL" fill="none" stroke-width="2.6">
        <ellipse cx="27" cy="34" rx="5" ry="8.5" stroke="#7d5c1c" stroke-width="4.4"/><ellipse cx="27" cy="34" rx="5" ry="8.5" stroke="#f0d688"/>
        <ellipse cx="33" cy="37" rx="5" ry="8.5" stroke="#7d5c1c" stroke-width="4.4"/><ellipse cx="33" cy="37" rx="5" ry="8.5" stroke="#e3c066"/>
        <ellipse cx="21" cy="30" rx="5" ry="8.5" stroke="#7d5c1c" stroke-width="4.4"/><ellipse cx="21" cy="30" rx="5" ry="8.5" stroke="#e3c066"/>
      </g>
      <g class="ringR" fill="none" stroke-width="2.6">
        <ellipse cx="73" cy="34" rx="5" ry="8.5" stroke="#7d5c1c" stroke-width="4.4"/><ellipse cx="73" cy="34" rx="5" ry="8.5" stroke="#f0d688"/>
        <ellipse cx="67" cy="37" rx="5" ry="8.5" stroke="#7d5c1c" stroke-width="4.4"/><ellipse cx="67" cy="37" rx="5" ry="8.5" stroke="#e3c066"/>
        <ellipse cx="79" cy="30" rx="5" ry="8.5" stroke="#7d5c1c" stroke-width="4.4"/><ellipse cx="79" cy="30" rx="5" ry="8.5" stroke="#e3c066"/>
      </g>
    </g>
    <g class="fx" stroke="#ffe7a3" stroke-width="2.6" stroke-linecap="round">
      <path d="M12 16 l-6 -5 M9 46 l-6 3 M88 16 l6 -5 M91 46 l6 3 M36 96 h-9 M64 96 h9"/>
    </g>
  </svg>`,

  om: `<svg viewBox="0 0 100 100" class="ico">
    <g class="hum">
      <path d="M17 101 q3 -26 33 -26 q30 0 33 26z" fill="#4a3f6b" stroke="#2a2340" stroke-width="2.5"/>
      <path d="M35 78 l15 13 l15 -13" stroke="#d8b15a" stroke-width="4.5" fill="none" stroke-linejoin="round" stroke-linecap="round"/>
      <ellipse cx="24" cy="50" rx="4.5" ry="7.5" fill="#f2cfa6" stroke="#7a4a2a" stroke-width="2"/>
      <ellipse cx="76" cy="50" rx="4.5" ry="7.5" fill="#f2cfa6" stroke="#7a4a2a" stroke-width="2"/>
      <ellipse cx="50" cy="46" rx="26" ry="28" fill="#f2cfa6" stroke="#7a4a2a" stroke-width="2.5"/>
      <path d="M35 27 q8 -8 19 -6" stroke="#fff" stroke-width="3.5" fill="none" opacity=".65" stroke-linecap="round"/>
      <path d="M33 37 q7 -5 13 -1 M54 36 q6 -4 13 1" stroke="#7a4a2a" stroke-width="2.2" fill="none" stroke-linecap="round"/>
      ${eye(40, 46, 5.5)}${eye(60, 46, 5.5)}
      ${blush(32, 57)}${blush(68, 57)}
      <ellipse class="chant" cx="50" cy="62" rx="4" ry="3" fill="#7a2a1a" stroke="#4e1a10" stroke-width="1.2"/>
    </g>
    ${waves(86, 44)}${waves(14, 44, -1)}
  </svg>`,

  katsu: `<svg viewBox="0 0 100 100" class="ico">
    <g class="shout">
      <path d="M10 101 q3 -24 32 -24 q29 0 32 24z" fill="#3a3a3a" stroke="#1c1c1c" stroke-width="2.5"/>
      <path d="M28 80 l14 12 l14 -12" stroke="#c9a45c" stroke-width="4.5" fill="none" stroke-linejoin="round" stroke-linecap="round"/>
      <ellipse cx="17" cy="54" rx="4.5" ry="7.5" fill="#f0b08a" stroke="#7a3a22" stroke-width="2"/>
      <ellipse cx="67" cy="54" rx="4.5" ry="7.5" fill="#f0b08a" stroke="#7a3a22" stroke-width="2"/>
      <ellipse cx="42" cy="51" rx="25" ry="27" fill="#f0b08a" stroke="#7a3a22" stroke-width="2.5"/>
      <ellipse class="rage" opacity="0" cx="42" cy="51" rx="25" ry="27" fill="#e0402a"/>
      <path d="M29 32 q8 -7 18 -5" stroke="#fff" stroke-width="3.5" fill="none" opacity=".6" stroke-linecap="round"/>
      <path d="M26 38 l13 6 M58 38 l-13 6" stroke="#2a1d14" stroke-width="4" stroke-linecap="round"/>
      ${eye(33, 48, 5)}${eye(51, 48, 5)}
      <g class="yell">
        <path d="M31 61 h22 q2 13 -11 13 q-13 0 -11 -13z" fill="#7a1a1a" stroke="#3e0c0c" stroke-width="2" stroke-linejoin="round"/>
        <path d="M34 62 h16 v3.5 h-16z" fill="#fff"/>
        <ellipse cx="42" cy="71" rx="5" ry="2.4" fill="#e8736a"/>
      </g>
      <path d="M60 24 q4 2 2 6 M66 22 q-4 2 -2 6 M59 33 q4 -2 6 2 M68 31 q-4 -2 -6 2" stroke="#c8102e" stroke-width="2.2" fill="none" stroke-linecap="round"/>
    </g>
    <g class="pop" opacity="0">
      <path d="M80 2 l4 8 l9 -3 l-3 9 l8 5 l-8 5 l3 9 l-9 -3 l-4 8 l-4 -8 l-9 3 l3 -9 l-8 -5 l8 -5 l-3 -9 l9 3z" fill="#fff3d0" stroke="#c8102e" stroke-width="2" stroke-linejoin="round"/>
      <text x="80" y="28" font-size="19" font-weight="700" text-anchor="middle" fill="#c8102e" font-family="'Shippori Mincho', serif">喝</text>
    </g>
  </svg>`,
};
