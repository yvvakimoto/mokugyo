// 音ゲーの 3D 画面（three.js）。game.js から動的に読み込まれる。
// 奥の古井戸から手前の判定線へレーンが伸び、怨念が溜まるほど怨霊が井戸から這い出して近づいてくる。
import * as THREE from 'three';

const Z_SPAWN = 34;   // 音符が現れる距離
const WELL_Z = -38;
const TRACK_NEAR = 2.3;
// 二段のレーン（荒行）: キーボード上の位置。x はキー 1 つ分を 1、上の段は中段より 1/4 キー左。row 1 = 上の段
const KEY_POS = {
  KeyQ: [-0.25, 1], KeyW: [0.75, 1], KeyE: [1.75, 1], KeyU: [4.75, 1], KeyI: [5.75, 1], KeyO: [6.75, 1],
  KeyA: [0, 0], KeyS: [1, 0], KeyD: [2, 0], KeyF: [3, 0], KeyJ: [5, 0], KeyK: [6, 0], KeyL: [7, 0], Semicolon: [8, 0],
};
const DECK_Y = 1.7; // 上の段の高さ
const MAX_NOTES = 256;
const MAX_PARTICLES = 700;

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, v) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class GameScene {
  constructor(canvas, { reducedMotion = false } = {}) {
    this.canvas = canvas;
    this.reduced = reducedMotion;
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }));
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    r.setClearColor(0x04060a);
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x04060a, 0.026);
    this.camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 260);
    this.camBase = new THREE.Vector3(0, 4.6, 7.5);
    this.lookAt = new THREE.Vector3(0, 0.2, -11);
    this.w = 2; this.h = 2;
    this.lanes = [];
    this.laneW = 1.9;
    this.trackW = 7.6;
    this.press = [];
    this.pulse = [];
    this.shake = 0;
    this.tear = 0;
    this.og = 0;             // 表示用の怨念（なめらかに追う）
    this.ghostTimer = 0;
    this.glitch = 0;
    this.time = 0;
    this.mode = '';
    this.m4 = new THREE.Matrix4();
    this.col = new THREE.Color();
    this.v3 = new THREE.Vector3();

    this.buildWorld();
    this.buildGhost();
    this.buildParticles();
    this.laneGroup = new THREE.Group();
    this.scene.add(this.laneGroup);
  }

  // ------------------------------------------------------------ 背景（井戸・月・地面・卒塔婆）
  buildWorld() {
    const s = this.scene;
    s.add(new THREE.AmbientLight(0x3a4a66, 1.3));
    s.add(new THREE.HemisphereLight(0x52648c, 0x1a1208, 1.1));
    const moon = new THREE.DirectionalLight(0x9db4e0, 1.5);
    moon.position.set(-8, 14, -30);
    s.add(moon);

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), new THREE.MeshStandardMaterial({ color: 0x0c120e, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.06, -60);
    s.add(ground);

    // 月
    const moonMesh = new THREE.Mesh(new THREE.CircleGeometry(7, 40), new THREE.MeshBasicMaterial({ color: 0xd6dde6, fog: false }));
    moonMesh.position.set(-34, 34, -170);
    s.add(moonMesh);
    this.glowTex = canvasTex(128, 128, (g, w, h) => {
      const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(0.25, 'rgba(255,255,255,0.55)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    });
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: 0x8ea6c8, transparent: true, opacity: 0.35, fog: false, depthWrite: false, blending: THREE.AdditiveBlending }));
    halo.position.copy(moonMesh.position);
    halo.scale.setScalar(60);
    s.add(halo);

    // 古井戸
    const stoneTex = canvasTex(256, 128, (g, w, h) => {
      g.fillStyle = '#5b5d58'; g.fillRect(0, 0, w, h);
      for (let row = 0; row < 4; row++) {
        for (let i = 0; i < 6; i++) {
          const x = i * (w / 6) + (row % 2 ? w / 12 : 0), y = row * (h / 4);
          const v = 70 + Math.random() * 45;
          g.fillStyle = `rgb(${v},${v + 3},${v - 4})`;
          g.fillRect(x + 2, y + 2, w / 6 - 4, h / 4 - 4);
        }
      }
      for (let i = 0; i < 500; i++) {
        g.fillStyle = `rgba(${Math.random() < 0.3 ? '60,90,50' : '20,20,20'},${Math.random() * 0.35})`;
        g.fillRect(Math.random() * w, Math.random() * h, 3, 3);
      }
    });
    stoneTex.wrapS = THREE.RepeatWrapping;
    stoneTex.repeat.set(2, 1);
    const stone = new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.95, side: THREE.DoubleSide });
    const well = new THREE.Group();
    well.position.set(0, 0, WELL_Z);
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.9, 1.3, 20, 1, true), stone);
    wall.position.y = 0.65;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.78, 0.16, 6, 20), stone);
    rim.rotation.x = Math.PI / 2; rim.position.y = 1.3;
    const hole = new THREE.Mesh(new THREE.CircleGeometry(1.7, 20), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    hole.rotation.x = -Math.PI / 2; hole.position.y = 0.25;
    well.add(wall, rim, hole);
    well.scale.set(1.5, 1.2, 1.5);
    s.add(well);
    this.wellLight = new THREE.PointLight(0x66ffb0, 30, 30, 2);
    this.wellLight.position.set(0, 2.2, WELL_Z + 1.5);
    s.add(this.wellLight);
    this.wellGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: 0x4dffa0, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.wellGlow.position.set(0, 1.6, WELL_Z);
    this.wellGlow.scale.set(15, 11, 1);
    s.add(this.wellGlow);

    // 卒塔婆と枯れ木（影絵）
    const dark = new THREE.MeshStandardMaterial({ color: 0x2a221a, roughness: 1 });
    for (const [x, z, h, tilt] of [[-4.6, -39, 4.2, 0.08], [-3.8, -40.5, 3.4, -0.12], [4.1, -39.5, 4.5, -0.06], [5.0, -40.5, 3.2, 0.15], [-5.8, -41, 3.8, 0.2], [6.1, -38.5, 2.6, -0.2]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.34, h, 0.06), dark);
      m.position.set(x, h / 2, z); m.rotation.z = tilt;
      s.add(m);
    }
    const bark = new THREE.MeshBasicMaterial({ color: 0x06080a });
    for (const [x, z, sc] of [[-12, -34, 1.3], [11, -28, 1.1], [-10, -17, 1], [13, -46, 1.6], [-15, -50, 1.7], [9.5, -11, 0.8]]) {
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.3, 6, 5), bark);
      trunk.position.y = 3;
      tree.add(trunk);
      for (let i = 0; i < 5; i++) {
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.09, 2.6, 4), bark);
        b.position.y = 3.2 + i * 0.6;
        b.rotation.set((Math.random() - 0.5) * 1.2, Math.random() * 6, (i % 2 ? 1 : -1) * (0.7 + Math.random() * 0.5));
        b.translateY(1.1);
        tree.add(b);
      }
      tree.position.set(x, 0, z); tree.scale.setScalar(sc);
      s.add(tree);
    }

    // ろうそく（判定線の両脇）と、その灯り
    this.candles = [];
    const wax = new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.6, emissive: 0x4a2a10 });
    for (const side of [-1, 1]) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.7, 10), wax);
      body.position.y = 0.35;
      const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: 0xffb060, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      flame.position.y = 0.92; flame.scale.set(0.7, 1.0, 1);
      const light = new THREE.PointLight(0xffa255, 70, 26, 2);
      light.position.y = 1.5;
      g.add(body, flame, light);
      s.add(g);
      this.candles.push({ g, flame, light, side });
    }
    this.lanterns = [];
    this.lanternGroup = new THREE.Group();
    s.add(this.lanternGroup);

    this.ghostLight = new THREE.PointLight(0xff3030, 0, 30, 2);
    s.add(this.ghostLight);
    // 成仏の光
    this.beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.6, 2.6, 40, 20, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffe9b0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }),
    );
    this.beam.position.y = 20;
    this.beam.visible = false;
    s.add(this.beam);
    this.aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: 0xffe2a0, transparent: true, opacity: 0, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false }));
    this.aura.visible = false;
    s.add(this.aura);
  }

  // ------------------------------------------------------------ 怨霊
  buildGhost() {
    const mats = (this.ghostMats = []);
    const mat = (m) => { mats.push(m); return m; };
    const kimono = (this.kimonoMat = mat(new THREE.MeshStandardMaterial({ color: 0xe4eae4, roughness: 0.9, emissive: 0x3a4a46, emissiveIntensity: 0.6, fog: false })));
    const skin = (this.skinMat = mat(new THREE.MeshStandardMaterial({ color: 0xb9c6c0, roughness: 0.7, emissive: 0x2a3432, emissiveIntensity: 0.6, fog: false })));
    const hairMat = (this.hairMat = mat(new THREE.MeshStandardMaterial({ color: 0x08080a, roughness: 0.35, metalness: 0.1, side: THREE.DoubleSide })));

    const ghost = (this.ghost = new THREE.Group());
    const body = (this.gBody = new THREE.Group());
    ghost.add(body);
    const pts = [[0.8, 0], [0.66, 0.45], [0.45, 1.15], [0.37, 1.65], [0.44, 1.88], [0.13, 2.02], [0.0, 2.04]].map(([r, y]) => new THREE.Vector2(r, y));
    const robe = new THREE.Mesh(new THREE.LatheGeometry(pts, 14), kimono);
    robe.scale.z = 0.62;
    body.add(robe);

    // 腕と手
    this.arms = [];
    for (const side of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(side * 0.42, 1.84, 0.05);
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.2, 1.0, 8), kimono);
      sleeve.position.y = -0.5; sleeve.scale.z = 0.6;
      const hand = new THREE.Group();
      hand.position.y = -1.08;
      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.2, 0.05), skin);
      hand.add(palm);
      for (let f = 0; f < 4; f++) {
        const finger = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.26, 0.03), skin);
        finger.position.set(-0.07 + f * 0.047, -0.2, 0);
        finger.rotation.z = (f - 1.5) * 0.14;
        hand.add(finger);
      }
      arm.add(sleeve, hand);
      body.add(arm);
      this.arms.push({ arm, hand, side });
    }

    // 頭・髪
    const head = (this.gHead = new THREE.Group());
    head.position.set(0, 2.24, 0.02);
    body.add(head);
    head.add(new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 10), skin));
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.335, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), hairMat);
    cap.position.y = 0.01;
    head.add(cap);
    const eyeWhite = (this.eyeMat = mat(new THREE.MeshBasicMaterial({ color: 0xdfe6e0 })));
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), eyeWhite);
    eye.position.set(0.105, 0.02, 0.26);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 6), mat(new THREE.MeshBasicMaterial({ color: 0x000000 })));
    pupil.position.set(0.112, 0.012, 0.325);
    head.add(eye, pupil);
    this.strands = [];
    const N = 22;
    for (let i = 0; i < N; i++) {
      // 前（顔側）に多め。右目の前だけ隙間をあける
      let th = (i / N) * Math.PI * 2;
      const front = Math.cos(th) > 0.2;
      if (front && Math.abs(th - 0.38) < 0.14) th += 0.3;
      const len = front ? 1.35 + Math.random() * 0.55 : 1.7 + Math.random() * 0.6;
      const w = 0.13 + Math.random() * 0.09;
      const geo = new THREE.PlaneGeometry(w, len, 1, 1);
      geo.translate(0, -len / 2, 0);
      const st = new THREE.Mesh(geo, hairMat);
      st.rotation.order = 'YXZ';
      st.position.set(Math.sin(th) * 0.3, 0.14, Math.cos(th) * 0.3);
      st.rotation.y = th;
      head.add(st);
      this.strands.push({ st, th, ph: Math.random() * 10, sp: 1.3 + Math.random() * 1.5, front });
    }
    this.scene.add(ghost);
  }

  setGhostFade(opacity, gold) {
    const fading = opacity < 0.999;
    for (const m of this.ghostMats) {
      if (m.transparent !== fading) { m.transparent = fading; m.needsUpdate = true; }
      m.opacity = opacity;
      m.depthWrite = !fading;
    }
    // 成仏が近いほど金色に光る
    this.kimonoMat.emissive.setRGB(lerp(0.04, 1.0, gold), lerp(0.07, 0.8, gold), lerp(0.065, 0.42, gold));
    this.kimonoMat.emissiveIntensity = lerp(0.6, 1.6, gold);
    this.skinMat.emissive.setRGB(lerp(0.02, 0.9, gold), lerp(0.035, 0.75, gold), lerp(0.03, 0.4, gold));
    this.hairMat.color.setRGB(lerp(0.03, 0.9, gold * gold), lerp(0.03, 0.78, gold * gold), lerp(0.04, 0.45, gold * gold));
    this.hairMat.emissive.setRGB(0.5 * gold * gold, 0.4 * gold * gold, 0.2 * gold * gold);
  }

  // ------------------------------------------------------------ 火の粉・花びら
  buildParticles() {
    const n = MAX_PARTICLES;
    this.pPos = new Float32Array(n * 3).fill(-999);
    this.pCol = new Float32Array(n * 3);
    this.pVel = new Float32Array(n * 3);
    this.pBase = new Float32Array(n * 3);
    this.pLife = new Float32Array(n);
    this.pMax = new Float32Array(n);
    this.pGrav = new Float32Array(n);
    this.pNext = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.pCol, 3));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.42, map: this.glowTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, fog: false }));
    this.points.frustumCulled = false;
    this.scene.add(this.points);
  }

  spawn(x, y, z, color, count, speed = 3, life = 0.6, grav = -6, spread = 1) {
    this.col.set(color);
    for (let i = 0; i < count; i++) {
      const k = this.pNext;
      this.pNext = (k + 1) % MAX_PARTICLES;
      const a = Math.random() * Math.PI * 2, u = Math.random();
      this.pPos[k * 3] = x + (Math.random() - 0.5) * spread;
      this.pPos[k * 3 + 1] = y + Math.random() * 0.2 * spread;
      this.pPos[k * 3 + 2] = z + (Math.random() - 0.5) * spread;
      this.pVel[k * 3] = Math.cos(a) * speed * (0.3 + u) * 0.6;
      this.pVel[k * 3 + 1] = speed * (0.5 + Math.random());
      this.pVel[k * 3 + 2] = Math.sin(a) * speed * (0.3 + u) * 0.6;
      this.pBase[k * 3] = this.col.r; this.pBase[k * 3 + 1] = this.col.g; this.pBase[k * 3 + 2] = this.col.b;
      this.pLife[k] = this.pMax[k] = life * (0.6 + Math.random() * 0.8);
      this.pGrav[k] = grav;
    }
  }

  updateParticles(dt) {
    const { pPos, pVel, pCol, pBase, pLife, pMax, pGrav } = this;
    for (let k = 0; k < MAX_PARTICLES; k++) {
      if (pLife[k] <= 0) continue;
      pLife[k] -= dt;
      const j = k * 3;
      if (pLife[k] <= 0) { pPos[j + 1] = -999; pCol[j] = pCol[j + 1] = pCol[j + 2] = 0; continue; }
      pVel[j + 1] += pGrav[k] * dt;
      pPos[j] += pVel[j] * dt; pPos[j + 1] += pVel[j + 1] * dt; pPos[j + 2] += pVel[j + 2] * dt;
      const f = Math.min(1, (pLife[k] / pMax[k]) * 1.6);
      pCol[j] = pBase[j] * f; pCol[j + 1] = pBase[j + 1] * f; pCol[j + 2] = pBase[j + 2] * f;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }

  // ------------------------------------------------------------ レーン
  /** lanes: [{ code, key, name, color }]。上の段のキー（Q W E U I O）があれば、上の段は一段高いレーンになる */
  setLanes(lanes) {
    this.lanes = lanes;
    const n = lanes.length;
    this.twoTier = lanes.some((l) => KEY_POS[l.code]?.[1] === 1);
    if (this.twoTier) {
      // キーボードの並びどおり: 中段は地面、上の段は宙に浮いた二階のレーン
      this.laneW = 1.08;
      const cx = 4; // 中段 A〜; の真ん中
      this.lx = lanes.map((l) => ((KEY_POS[l.code]?.[0] ?? 0) - cx) * this.laneW);
      this.ly = lanes.map((l) => (KEY_POS[l.code]?.[1] === 1 ? DECK_Y : 0));
      this.trackW = 9 * this.laneW;
    } else {
      this.laneW = n <= 4 ? 1.9 : n <= 6 ? 1.5 : 1.2;
      this.lx = lanes.map((_, i) => (i - (n - 1) / 2) * this.laneW);
      this.ly = lanes.map(() => 0);
      this.trackW = this.laneW * n;
    }
    this.press = new Array(n).fill(0);
    this.pulse = new Array(n).fill(0);
    const g = this.laneGroup;
    this.disposeGroup(g);
    const W = this.trackW, lw = this.laneW;
    const len = TRACK_NEAR - (WELL_Z + 3.0);

    const woodTex = canvasTex(256, 256, (c, w, h) => {
      c.fillStyle = '#3b2a1b'; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 260; i++) {
        c.strokeStyle = `rgba(${Math.random() < 0.5 ? '20,12,6' : '110,80,50'},${0.08 + Math.random() * 0.2})`;
        c.lineWidth = 1 + Math.random() * 2;
        const x = Math.random() * w;
        c.beginPath(); c.moveTo(x, 0); c.bezierCurveTo(x + 6, h * 0.3, x - 6, h * 0.6, x + 2, h); c.stroke();
      }
      c.fillStyle = 'rgba(0,0,0,0.55)';
      c.fillRect(0, 0, w, 3); c.fillRect(0, h / 2, w, 3);
    });
    woodTex.wrapS = woodTex.wrapT = THREE.RepeatWrapping;
    woodTex.repeat.set(W / 4, len / 5);
    const track = new THREE.Mesh(new THREE.PlaneGeometry(W, len), new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.75 }));
    track.rotation.x = -Math.PI / 2;
    track.position.set(0, 0, TRACK_NEAR - len / 2);
    g.add(track);
    // 縁と仕切り
    const edgeMat = new THREE.MeshStandardMaterial({ color: 0x5b1d14, roughness: 0.6, emissive: 0x220805 });
    for (const side of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, len), edgeMat);
      e.position.set(side * (W / 2 + 0.08), 0.05, TRACK_NEAR - len / 2);
      g.add(e);
    }
    const divMat = new THREE.MeshBasicMaterial({ color: 0x7a6238, transparent: true, opacity: 0.55 });
    const divider = (x, y) => {
      const d = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.012, len), divMat);
      d.position.set(x, y + 0.01, TRACK_NEAR - len / 2);
      g.add(d);
    };
    if (!this.twoTier) {
      for (let i = 1; i < n; i++) divider(-W / 2 + i * lw, 0);
    } else {
      // 中段: 各レーンの両脇に仕切り（G・H の所は空き）
      const xs = new Set();
      lanes.forEach((_, i) => { if (!this.ly[i]) { xs.add((this.lx[i] - lw / 2).toFixed(3)); xs.add((this.lx[i] + lw / 2).toFixed(3)); } });
      for (const x of xs) if (Math.abs(Math.abs(+x) - W / 2) > 0.05) divider(+x, 0);
      // 二階: 左右の手ごとに、透ける板の上を流れるレーン。柱で支える
      const deckMat = new THREE.MeshStandardMaterial({ map: woodTex, color: 0xc8a070, roughness: 0.7, transparent: true, opacity: 0.72, depthWrite: false });
      const railMat = new THREE.MeshStandardMaterial({ color: 0x8a2a1c, roughness: 0.5, emissive: 0x2a0a05 });
      for (const side of [-1, 1]) {
        const idx = lanes.map((_, i) => i).filter((i) => this.ly[i] && Math.sign(this.lx[i] + 0.01) === side);
        if (!idx.length) continue;
        const x0 = Math.min(...idx.map((i) => this.lx[i])) - lw / 2, x1 = Math.max(...idx.map((i) => this.lx[i])) + lw / 2;
        const dw = x1 - x0, mid = (x0 + x1) / 2;
        const deck = new THREE.Mesh(new THREE.PlaneGeometry(dw, len), deckMat);
        deck.rotation.x = -Math.PI / 2; deck.position.set(mid, DECK_Y, TRACK_NEAR - len / 2); deck.renderOrder = 1;
        g.add(deck);
        for (const ex of [x0, x1]) {
          const e = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, len), railMat);
          e.position.set(ex, DECK_Y + 0.03, TRACK_NEAR - len / 2);
          g.add(e);
        }
        for (let k = 1; k < idx.length; k++) divider(x0 + k * lw, DECK_Y);
        // 朱塗りの柱（鳥居のように）
        for (const z of [TRACK_NEAR - 0.6, -8, -18, -28]) for (const ex of [x0, x1]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, DECK_Y, 6), railMat);
          post.position.set(ex, DECK_Y / 2, z);
          g.add(post);
        }
        const dl = new THREE.Mesh(new THREE.BoxGeometry(dw, 0.03, 0.12), new THREE.MeshBasicMaterial({ color: 0xffe2a0 }));
        dl.position.set(mid, DECK_Y + 0.02, 0);
        g.add(dl);
      }
    }
    // 判定線
    const line = new THREE.Mesh(new THREE.BoxGeometry(W, 0.03, 0.14), new THREE.MeshBasicMaterial({ color: 0xffe2a0 }));
    line.position.set(0, 0.02, 0);
    g.add(line);

    this.rings = []; this.glows = []; this.labels = [];
    lanes.forEach((lane, i) => {
      const x = this.laneX(i), y = this.laneY(i);
      const ring = new THREE.Mesh(new THREE.RingGeometry(lw * 0.3, lw * 0.4, 28), new THREE.MeshBasicMaterial({ color: lane.color, transparent: true, opacity: 0.75, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2; ring.position.set(x, y + 0.03, 0);
      g.add(ring); this.rings.push(ring);
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(lw * 0.96, 9), new THREE.MeshBasicMaterial({ color: lane.color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      glow.rotation.x = -Math.PI / 2; glow.position.set(x, y + 0.025, -3.6);
      g.add(glow); this.glows.push(glow);
      const tex = canvasTex(256, 160, (c, w, h) => {
        c.clearRect(0, 0, w, h);
        c.fillStyle = 'rgba(10,8,6,0.72)';
        c.beginPath(); c.roundRect(8, 8, w - 16, h - 16, 22); c.fill();
        c.strokeStyle = lane.color; c.lineWidth = 6; c.stroke();
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillStyle = '#fff4dc';
        c.font = '700 84px "Zen Kaku Gothic New", "Yu Gothic UI", "Meiryo", sans-serif';
        c.fillText(lane.key, w / 2, 62);
        c.fillStyle = lane.color;
        c.font = '600 34px "Shippori Mincho", "Yu Mincho", serif';
        c.fillText(lane.name, w / 2, 126);
      });
      const label = new THREE.Mesh(new THREE.PlaneGeometry(lw * 0.92, lw * 0.92 * 0.625), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
      label.rotation.x = -Math.PI / 2; label.position.set(x, y + 0.03, y ? 0.95 : 1.15);
      g.add(label); this.labels.push(label);
    });

    // 音符（木魚っぽい、つぶれた玉。口の切れ込みつき）
    this.noteMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 16, 10), new THREE.MeshMatcapMaterial({ color: 0xffffff }), MAX_NOTES);
    this.noteMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.noteMesh.setColorAt(0, this.col.set(0xffffff));
    this.noteMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.noteMesh.count = 0;
    this.noteMesh.frustumCulled = false;
    this.slitMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0x140a05 }), MAX_NOTES);
    this.slitMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.slitMesh.count = 0;
    this.slitMesh.frustumCulled = false;
    g.add(this.noteMesh, this.slitMesh);
    this.laneColors = lanes.map((l) => new THREE.Color(l.color));

    // ろうそくと灯籠の位置
    for (const c of this.candles) c.g.position.set(c.side * (W / 2 + 0.75), 0, 0.4);
    this.disposeGroup(this.lanternGroup);
    this.lanterns = [];
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x6a6c66, roughness: 1 });
    [-6, -14, -22, -30].forEach((z, idx) => {
      for (const side of [-1, 1]) {
        const lg = new THREE.Group();
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 1.5, 6), stoneMat);
        post.position.y = 0.75;
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.52, 0.62), new THREE.MeshBasicMaterial({ color: 0xffb060 }));
        box.position.y = 1.76;
        const roof = new THREE.Mesh(new THREE.ConeGeometry(0.72, 0.42, 4), stoneMat);
        roof.position.y = 2.23; roof.rotation.y = Math.PI / 4;
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: 0xff9a40, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
        halo.position.y = 1.76; halo.scale.setScalar(3.2);
        lg.add(post, box, roof, halo);
        lg.position.set(side * (W / 2 + 1.5), 0, z);
        this.lanternGroup.add(lg);
        this.lanterns.push({ box, halo, idx, ph: Math.random() * 10 });
      }
    });
    this.fit();
  }

  laneX(i) { return this.lx?.[i] ?? (i - (this.lanes.length - 1) / 2) * this.laneW; }
  laneY(i) { return this.ly?.[i] ?? 0; }

  disposeGroup(g) {
    g.traverse((o) => {
      o.geometry?.dispose?.();
      const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of ms) { if (m.map && m.map !== this.glowTex) m.map.dispose(); m.dispose(); }
      if (o.isInstancedMesh) o.dispose();
    });
    g.clear();
  }

  resize(w, h) {
    w = Math.max(2, Math.floor(w)); h = Math.max(2, Math.floor(h));
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(w, h, false);
    this.fit();
  }

  /** 画面の縦横比に合わせて、判定線の幅が収まるようにカメラを引く */
  fit() {
    const cam = this.camera;
    const aspect = this.w / this.h;
    cam.aspect = aspect;
    cam.fov = lerp(76, 55, clamp((aspect - 0.6) / 0.8));
    const half = Math.tan((cam.fov * Math.PI) / 360) * aspect; // 距離 1 での半幅
    const need = (this.trackW / 2 + lerp(1.7, 1.0, clamp((aspect - 0.6) / 0.8))) / half;
    const base = Math.hypot(4.6, 7.5 - 0.6);
    const k = Math.max(1, need / base);
    this.camBase.set(0, 4.6 * k, 7.5 * k - (k - 1) * 3.2);
    // 縦長の画面では視線を上げて、判定線を親指の届く下のほうへ
    this.lookAt.y = lerp(4.2, 0.2, clamp((aspect - 0.6) / 0.8));
    cam.position.copy(this.camBase);
    cam.lookAt(this.lookAt);
    cam.updateProjectionMatrix();
  }

  /** 画面上の x 座標（クライアント座標）から、いちばん近いレーン */
  laneAt(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = clientY == null ? null : -(((clientY - rect.top) / rect.height) * 2 - 1);
    this.camera.updateMatrixWorld();
    let best = 0, bd = Infinity;
    for (let i = 0; i < this.lanes.length; i++) {
      this.v3.set(this.laneX(i), this.laneY(i), 0.4).project(this.camera);
      // 二段のときは縦の位置でも選ぶ（上の段は画面の上のほう）
      const d = Math.abs(this.v3.x - nx) + (this.twoTier && ny != null ? Math.abs(this.v3.y - ny) * 0.6 : 0);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  // ------------------------------------------------------------ 演出の合図
  pressLane(i) { if (i < this.press.length) this.press[i] = 1; }
  hit(i, grade) {
    const x = this.laneX(i), y = this.laneY(i) + 0.3, c = this.lanes[i].color;
    this.pulse[i] = 1;
    if (grade === 0) { this.spawn(x, y, 0, c, 16, 4.2, 0.6); this.spawn(x, y, 0, 0xffe6a8, 10, 5.5, 0.7); }
    else if (grade === 1) this.spawn(x, y, 0, c, 12, 3.6, 0.5);
    else this.spawn(x, y, 0, c, 5, 2.4, 0.4);
  }
  miss(i, strength = 1) {
    if (i >= 0) this.spawn(this.laneX(i), this.laneY(i) + 0.2, 0.3, 0xff2a2a, 7, 2, 0.5, -2);
    if (!this.reduced) this.shake = Math.min(1, this.shake + 0.35 * strength);
    this.tear = Math.max(this.tear, 0.35 * strength);
    this.glitch = Math.max(this.glitch, 0.25);
  }
  /** 残っている音符が光になって消える（成仏のとき） */
  scatter(notes, from, songTime, approach) {
    for (let i = from, c = 0; i < notes.length && c < 60; i++) {
      const nt = notes[i];
      const z = -((nt.t - songTime) / approach) * Z_SPAWN;
      if (z < -Z_SPAWN) break;
      if (nt.done) continue;
      this.spawn(this.laneX(nt.lane), this.laneY(nt.lane) + 0.4, z, 0xffe2a0, 5, 1.5, 1.2, 1.5);
      c++;
    }
  }
  flashBurst() {
    const p = this.ghost.position;
    this.spawn(p.x, p.y + 2, p.z, 0xfff0c0, 160, 7, 1.8, 0.5, 2.5);
    this.spawn(p.x, p.y + 2, p.z, 0xffa8c8, 70, 4, 2.4, 1.2, 3);
  }

  // ------------------------------------------------------------ 毎フレーム
  /**
   * f: { dt, notes, from, songTime, approach, onnen, jobutsu, mode, modeT, rise }
   * mode: 'play' | 'over'（襲いかかる）| 'ascend'（光に包まれて昇る。rise 0..1）| 'cleared'（消える）| 'idle'
   */
  frame(f) {
    const dt = f.dt;
    this.time += dt;
    const T = this.time;
    if (f.mode !== this.mode) {
      this.mode = f.mode;
      if (f.mode === 'play' || f.mode === 'idle') { this.setGhostFade(1, 0); this.beam.visible = false; this.aura.visible = false; this.ghost.visible = true; }
    }
    this.og += (f.onnen - this.og) * Math.min(1, dt * (f.mode === 'play' ? 2.2 : 5));
    const og = clamp(this.og, 0, 1.15);

    this.drawNotes(f);
    this.updateGhost(f, og, dt, T);
    this.updateParticles(dt);

    // レーンの光
    for (let i = 0; i < this.press.length; i++) {
      this.press[i] = Math.max(0, this.press[i] - dt * 5);
      this.pulse[i] = Math.max(0, this.pulse[i] - dt * 4);
      this.glows[i].material.opacity = this.press[i] * 0.22 + this.pulse[i] * 0.3;
      const s = 1 + this.pulse[i] * 0.45;
      this.rings[i].scale.set(s, s, 1);
      this.rings[i].material.opacity = 0.55 + this.press[i] * 0.45;
    }
    // 灯り: ろうそくは揺れ、灯籠は怨霊が通ると奥から消えていく
    const dim = f.mode === 'over' ? clamp(1 - f.modeT * 2) : 1;
    for (const c of this.candles) {
      const fl = 0.82 + 0.12 * Math.sin(T * 11 + c.side) + 0.1 * Math.sin(T * 23.7 + c.side * 2) + (Math.random() - 0.5) * 0.08 * (1 + og * 3);
      c.light.intensity = 70 * fl * (1 - og * 0.45) * dim;
      c.flame.scale.set(0.6 + fl * 0.15, 0.8 + fl * 0.35, 1);
      c.flame.material.opacity = dim;
    }
    for (const l of this.lanterns) {
      const th = [0.86, 0.68, 0.5, 0.3][l.idx];
      let on = og < th - 0.06 ? 1 : og > th ? 0 : Math.random() < 0.5 ? 1 : 0.1;
      if (f.mode === 'ascend' || f.mode === 'cleared') on = 1;
      on *= (0.85 + 0.15 * Math.sin(T * 9 + l.ph)) * dim;
      l.box.material.color.setRGB(1.0 * on + 0.03, 0.62 * on + 0.03, 0.3 * on + 0.03);
      l.halo.material.opacity = 0.5 * on;
    }
    this.wellLight.intensity = (30 + 160 * og) * (0.85 + 0.15 * Math.sin(T * 3.1)) * dim;
    this.wellGlow.material.opacity = (0.3 + 0.4 * og) * dim;
    this.scene.fog.density = 0.026 + 0.007 * og;

    // カメラの揺れと画面の裂け
    this.shake = Math.max(0, this.shake - dt * 3.2);
    this.tear = Math.max(0, this.tear - dt * 2.4);
    const cam = this.camera;
    cam.position.copy(this.camBase);
    if (!this.reduced && this.shake > 0.01) {
      cam.position.x += (Math.random() - 0.5) * this.shake * 0.35;
      cam.position.y += (Math.random() - 0.5) * this.shake * 0.25;
    }
    let tear = this.tear;
    if (f.mode === 'play' && og > 0.55 && Math.random() < (og - 0.5) * 0.12) tear = Math.max(tear, (og - 0.4) * 0.8);
    if (f.mode === 'over') tear = Math.max(tear, f.modeT < 1.1 ? 0.3 + 0.7 * clamp(f.modeT / 0.4) : 0);
    this.render(this.reduced ? 0 : tear);
  }

  render(tear) {
    const r = this.renderer, cam = this.camera;
    if (tear > 0.02) {
      // 画面を横の帯に分け、帯ごとに左右へずらして描く（VHS の乱れ）
      const W = this.w, H = this.h;
      r.setScissorTest(true);
      let y = 0;
      while (y < H) {
        const bh = Math.min(H - y, Math.max(8, Math.floor(H * (0.06 + Math.random() * 0.3))));
        const off = Math.random() < 0.45 ? 0 : (Math.random() - 0.5) * tear * W * 0.16;
        cam.setViewOffset(W, H, off, 0, W, H);
        r.setScissor(0, y, W, bh);
        r.render(this.scene, cam);
        y += bh;
      }
      cam.clearViewOffset();
      r.setScissorTest(false);
    } else r.render(this.scene, cam);
  }

  drawNotes(f) {
    const mesh = this.noteMesh, slit = this.slitMesh;
    if (!mesh) return;
    const { notes, songTime, approach } = f;
    const lw = this.laneW, m = this.m4, col = this.col;
    let c = 0;
    if (notes && (f.mode === 'play' || f.mode === 'over')) {
      const v = Z_SPAWN / approach;
      for (let i = f.from; i < notes.length && c < MAX_NOTES; i++) {
        const nt = notes[i];
        const z = -(nt.t - songTime) * v;
        if (z < -Z_SPAWN) break;
        if (nt.done === 1 || z > 3.2) continue;
        const k = nt.cell === 3 ? 1.18 : nt.cell === 1 ? 0.82 : 1;
        const grow = clamp((z + Z_SPAWN) / 4) * k;
        const x = this.laneX(nt.lane);
        const missed = nt.done === 2;
        const y = this.laneY(nt.lane) + (missed ? lw * 0.26 - (z > 0 ? z * 0.12 : 0) : lw * 0.26 * k + Math.sin(songTime * 6 + i) * 0.02);
        m.makeScale(lw * 0.8 * grow, lw * 0.52 * grow, lw * 0.66 * grow);
        m.setPosition(x, y, z);
        mesh.setMatrixAt(c, m);
        col.copy(this.laneColors[nt.lane]);
        if (missed) col.multiplyScalar(0.22);
        else if (nt.cell === 3) col.lerp(WHITE, 0.25);
        mesh.setColorAt(c, col);
        m.makeScale(lw * 0.44 * grow, 0.05 * grow, 0.08);
        m.setPosition(x, y - lw * 0.03, z + lw * 0.31 * grow);
        slit.setMatrixAt(c, m);
        c++;
      }
    }
    mesh.count = slit.count = c;
    mesh.instanceMatrix.needsUpdate = true;
    slit.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  updateGhost(f, og, dt, T) {
    const g = this.ghost, body = this.gBody, head = this.gHead;
    const mode = f.mode;
    // 髪: 怨念が溜まるほど激しく振り乱す
    const whip = mode === 'ascend' || mode === 'cleared' ? 0.06 : 0.05 + og * og * 0.95;
    const lift = mode === 'ascend' ? f.rise * 0.9 : mode === 'cleared' ? 1.1 : 0;
    for (const s of this.strands) {
      const a = Math.sin(T * s.sp * (1 + og * 2.2) + s.ph);
      const b = Math.sin(T * s.sp * 2.7 + s.ph * 3);
      s.st.rotation.x = 0.05 + whip * (0.55 * a + 0.45 * b) * 1.1 + lift * (0.6 + 0.3 * a) + (this.glitch > 0.3 ? (Math.random() - 0.5) * og : 0);
      s.st.rotation.z = whip * 0.5 * b;
    }
    this.glitch = Math.max(0, this.glitch - dt * 3);

    if (mode === 'over') {
      // 画面へ飛びかかる
      const p = clamp(f.modeT / 0.42);
      const e = p * p;
      const cam = this.camBase;
      if (!this.overFrom) this.overFrom = { p: g.position.clone(), s: g.scale.x, lean: body.rotation.x };
      const sc = lerp(this.overFrom.s, 3.4, e);
      const lean = lerp(this.overFrom.lean, 0.25, e);
      // 最後は顔（髪の隙間の目）が画面いっぱいに来るように、頭をカメラの正面へ
      const dir = this.v3.copy(this.lookAt).sub(cam).normalize();
      const D = 2.3;
      const hy = (2.24 * Math.cos(lean) - 0.02 * Math.sin(lean)) * sc, hz = (2.24 * Math.sin(lean) + 0.02 * Math.cos(lean)) * sc;
      const jit = this.reduced ? 0 : 1;
      g.position.set(
        lerp(this.overFrom.p.x, 0, e) + (Math.random() - 0.5) * 0.25 * jit,
        lerp(this.overFrom.p.y, cam.y + dir.y * D - hy, e) + (Math.random() - 0.5) * 0.15 * jit,
        lerp(this.overFrom.p.z, cam.z + dir.z * D - hz, e),
      );
      g.scale.setScalar(sc);
      body.rotation.x = lean;
      head.rotation.set(lerp(head.rotation.x, -0.5, e), 0, (Math.random() - 0.5) * 0.5 * jit);
      for (const a of this.arms) a.arm.rotation.x = -(1.5 + Math.random() * 0.5 * jit);
      this.ghostLight.position.set(0, cam.y, cam.z);
      this.ghostLight.intensity = lerp(this.ghostLight.intensity, 5, e);
      this.eyeMat.color.setRGB(1, 0.15, 0.1);
      g.visible = f.modeT < 1.1;
      return;
    }
    this.overFrom = null;

    if (mode === 'ascend' || mode === 'cleared') {
      // 立ち上がり、金色の光に包まれて昇っていく
      const rise = mode === 'ascend' ? f.rise : 1;
      if (!this.ascFrom) this.ascFrom = { p: g.position.clone(), s: g.scale.x, lean: body.rotation.x };
      const k = smooth(0, 0.35, rise);
      const fade = mode === 'cleared' ? clamp(1 - f.modeT / 1.6) : 1;
      const up = rise * rise * 3.2 + (mode === 'cleared' ? f.modeT * 3.5 : 0);
      const z = lerp(this.ascFrom.p.z, Math.max(this.ascFrom.p.z, -20), k);
      g.position.set(lerp(this.ascFrom.p.x, 0, k), Math.max(0, lerp(this.ascFrom.p.y, 0.2, k)) + up + Math.sin(T * 1.7) * 0.08, z);
      const sc = lerp(this.ascFrom.s, 1.7, k);
      g.scale.set(sc, sc * (mode === 'cleared' ? 1 + f.modeT * 0.5 : 1), sc);
      body.rotation.x = lerp(this.ascFrom.lean, 0, k);
      head.rotation.set(lerp(head.rotation.x, -0.35 * rise, 0.1), 0, 0);
      for (const a of this.arms) { a.arm.rotation.x = lerp(a.arm.rotation.x, -2.6 * rise - 0.2, 0.08); a.arm.rotation.z = a.side * 0.35 * rise; }
      this.setGhostFade(fade, rise);
      this.eyeMat.color.setRGB(1, 0.95, 0.8);
      this.ghostLight.intensity = 0;
      this.beam.visible = true;
      this.beam.position.set(g.position.x, 20, z);
      this.beam.material.opacity = (0.05 + 0.2 * rise) * (mode === 'cleared' ? clamp(1 - f.modeT / 2.5) : 1);
      this.aura.visible = true;
      this.aura.position.set(g.position.x, g.position.y + 2 * sc, z);
      this.aura.scale.setScalar((4 + rise * 9) * (mode === 'cleared' ? 1 + f.modeT * 2 : 1));
      this.aura.material.opacity = (0.15 + 0.5 * rise) * (mode === 'cleared' ? clamp(1 - f.modeT / 2) : 1);
      if (Math.random() < 0.5 + rise) this.spawn(g.position.x, g.position.y + Math.random() * 3 * sc, z, Math.random() < 0.3 ? 0xffb0d0 : 0xffe2a0, 1, 0.8, 1.6, 1.2, 2.2 * sc);
      g.visible = fade > 0.01;
      return;
    }
    this.ascFrom = null;
    for (const a of this.arms) a.arm.rotation.z = 0;

    // 通常: コマ落ちのような、カクカクした動きで姿勢を更新する
    this.ghostTimer -= dt;
    if (this.ghostTimer > 0 && !this.reduced) return;
    this.ghostTimer = 0.14 - 0.08 * og + Math.random() * 0.05;
    // 怨念 0〜0.25: 井戸から這い上がる。0.2〜1: レーンを這って手前へ
    const climb = smooth(0, 0.25, og);
    const crawl = clamp((og - 0.2) / 0.8) ** 1.15;
    const lean = lerp(0.12, 0.88, smooth(0.14, 0.42, og));
    const sc = 1.5 + crawl * 0.9 + clamp(og - 1, 0, 0.2) * 2;
    let x = 0, y = crawl <= 0 ? lerp(-1.9, 1.35, climb) : lerp(1.35, 0, clamp(crawl * 9));
    // 近づき方は「見かけの大きさ」がほぼ一定の割合で増えるように（距離の逆数で補間）
    const dFar = 7.5 - (WELL_Z + 2.2), dNear = 14.5;
    const z = crawl <= 0 ? WELL_Z + 0.3 + climb * 1.9 : 7.5 - 1 / lerp(1 / dFar, 1 / dNear, crawl);
    let tiltZ = Math.sin(T * 0.7) * 0.06;
    // ときどき映像が乱れたように飛ぶ・首が折れる
    const jerk = !this.reduced && Math.random() < 0.06 + og * 0.3;
    if (jerk) {
      x += (Math.random() - 0.5) * (0.3 + og * 1.6);
      y += (Math.random() - 0.5) * 0.15 * og;
      tiltZ = (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.7);
      this.glitch = Math.max(this.glitch, 0.5);
    }
    x += Math.sin(T * 0.9) * 0.25 * crawl;
    g.position.set(x, y, z);
    g.scale.set(sc * (jerk && Math.random() < 0.4 ? 1.25 : 1), sc, sc);
    body.rotation.x = lean;
    body.rotation.z = Math.sin(T * 2.1) * 0.05 * (1 + og);
    head.rotation.set(-lean * 0.85, Math.sin(T * 0.5) * 0.15, tiltZ);
    // 腕: 這うときは交互に前へ
    const step = Math.sin(T * (2 + og * 5));
    for (const a of this.arms) {
      const sw = a.side * step * 0.45 * (0.3 + crawl);
      a.arm.rotation.x = -(lean * 0.55 + 1.0 + sw + (1 - climb) * 0.9);
      a.hand.rotation.x = 0.5 + sw * 0.5;
    }
    this.eyeMat.color.setRGB(0.87 + 0.13 * og, 0.9 - 0.75 * og, 0.88 - 0.78 * og);
    this.ghostLight.position.set(x, y + 1.2 * sc, z + 3.2);
    this.ghostLight.intensity = (30 + 150 * Math.max(0, og - 0.15)) * (0.8 + 0.2 * Math.random());
    // 成仏ゲージが溜まると、かすかに金色を帯びる
    this.setGhostFade(1, clamp(f.jobutsu * 0.22));
    g.visible = true;
  }

  dispose() {
    this.disposeGroup(this.scene);
    this.glowTex.dispose();
    this.renderer.dispose();
  }
}

const WHITE = new THREE.Color(0xffffff);
