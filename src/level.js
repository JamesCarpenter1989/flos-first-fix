// The course: surfaces Flo can stand on (solids), pick-ups, and the jungle around them.
import * as THREE from 'three';

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

const mat = (color, o = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...o });
const MAT = {
  slab: [mat(0x9a968a), mat(0x8a877c)], col: mat(0x5c5b53), steel: mat(0x9aa2a8), rust: mat(0x8a5a3a),
  moss: mat(0x4d7a3a), stripe: mat(0xc9a227), trunk: mat(0x4a3a2a), floor: mat(0x18281d), vine: mat(0x3f6b34),
  leaf: [0x1f3326, 0x284a30, 0x2f4a33, 0x3a5e3c].map(c => mat(c)), ruin: [mat(0x6b6a60), mat(0x5f5e55)],
  haze: new THREE.MeshBasicMaterial({ color: 0x94794f, fog: false }), sun: new THREE.MeshBasicMaterial({ color: 0xf8d49a, fog: false }),
  tray: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
  pick: [mat(0xd9dde2, { emissive: 0x2a2e33 }), mat(0xc0d1e4, { emissive: 0x23303d })],
  beam: mat(0x575a5e), rod: new THREE.MeshLambertMaterial({ color: 0xffffff }), cp: mat(0xed721a),
  glow: new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.5, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }),
};
const BOX = new THREE.BoxGeometry(1, 1, 1), ICO = new THREE.IcosahedronGeometry(1, 1);
const CYL = new THREE.CylinderGeometry(0.6, 1, 1, 7), CONE = new THREE.ConeGeometry(1, 1, 5);

// Static scenery is collected here and drawn as one instanced mesh per shape and material.
const batches = new Map(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
function put(geo, m, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) {
  const k = geo.uuid + m.uuid;
  let b = batches.get(k);
  if (!b) batches.set(k, b = { geo, m, a: [] });
  b.a.push(new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz)));
}
const box = (m, x, y, z, sx, sy, sz, rx, ry, rz) => put(BOX, m, x, y, z, sx, sy, sz, rx, ry, rz);
function flush(parent) {
  for (const b of batches.values()) {
    const im = new THREE.InstancedMesh(b.geo, b.m, b.a.length);
    b.a.forEach((mm, i) => im.setMatrixAt(i, mm));
    im.frustumCulled = false; parent.add(im);
  }
  batches.clear();
}

function bannerTexture(text) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#024892'; g.fillRect(0, 0, 512, 128);
  g.fillStyle = '#ED721A'; g.fillRect(226, 22, 60, 5);
  g.fillStyle = '#fff'; g.font = '600 64px Inter, Arial, Helvetica, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, 76);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---- solids: every surface answers cxAt(z) (centre line), topAt(x, z) (height) and bankAt(z) (sideways slope) ----
const smooth = u => u * u * (3 - 2 * u);
class Slab {
  constructor(x, y, z, len, w, t) {
    Object.assign(this, { cx: x, top: y, maxZ: z, minZ: z - len, len, hw: w / 2, thick: t, spawnZ: z - Math.min(1.2, len / 2), safe: true });
  }
  cxAt() { return this.cx; }
  bankAt() { return 0; }
  topAt() { return this.top; }
}
// A length of cable tray. It can climb (y0 to y1), drift sideways (x0 to x1) and twist (bank b0 to b1) along its length.
// Trays are thin: Flo can jump up through one and land on it. rock = it see-saws; rust = it drops away soon after he steps on it.
class Tray {
  constructor(o) {
    Object.assign(this, { thick: 0.12, oneWay: true, rb: 0, touch: -1, gone: false, drop: 0, fallV: 0 }, o);
    this.minZ = this.maxZ - this.len; this.spawnZ = this.maxZ - 1.2;
    this.safe = !this.rust && !this.rock && Math.abs(this.b0) < 0.05;
  }
  u(z) { return Math.max(0, Math.min(1, (this.maxZ - z) / this.len)); }
  cxAt(z) { return this.x0 + (this.x1 - this.x0) * smooth(this.u(z)); }
  bankAt(z) { return this.b0 + (this.b1 - this.b0) * smooth(this.u(z)) + this.rb; }
  topAt(x, z) { return this.y0 + (this.y1 - this.y0) * this.u(z) + (x - this.cxAt(z)) * this.bankAt(z); }
}

// A channel trapeze: a length of slotted channel hanging on two threaded rods from a beam overhead.
// It is a pendulum that swings along the course: th = its angle (+ = swung forwards), om = how fast that is changing.
// px, py, pz = where the rods are fixed. L = rod length. hw = half the bar's width. rust = a rod snaps SNAP_AFTER seconds after Flo first grabs it.
export const HANG = 2.05;   // how far Flo's hands are above his feet when he hangs
const BAR_H = 3.15, SNAP_AFTER = 1.2, PUMP = 4, SWING_MAX = 0.8;
class Trapeze {
  constructor(o) { Object.assign(this, { L: 3.4, hw: 1, rust: false }, o); this.reset(); }
  reset() { this.th = this.om = this.push = this.snapT = 0; this.held = this.snapped = false; this.touch = -1; }
  get by() { return this.py - this.L * Math.cos(this.th); }
  get bz() { return this.pz - this.L * Math.sin(this.th); }
  step(dt) {
    // with Flo on it the weight hangs lower, so it swings more slowly. His stick (push) pumps it, less and less as the swing nears SWING_MAX. Left alone it settles.
    const k = 26 / (this.L + 1), full = (0.5 * this.om * this.om + k * (1 - Math.cos(this.th))) / (k * (1 - Math.cos(SWING_MAX)));
    const a = this.held ? -k * Math.sin(this.th) + this.push * PUMP * Math.max(0, 1 - full) - 0.2 * this.om : -26 / this.L * Math.sin(this.th) - 1.6 * this.om;
    this.om += a * dt; this.th += this.om * dt;
    if (Math.abs(this.th) > 1.3) { this.th = Math.sign(this.th) * 1.3; this.om = 0; }
    if (this.snapped) this.snapT += dt;
    else if (this.touch >= 0 && (this.touch += dt) > SNAP_AFTER) this.snapped = true;
  }
}

// Section 1 stand-in: the stage 1 test track, until the real Depot gate is built.
// x = centre, y = top, z = near edge, len runs into the screen (-z), w = width, t = thickness, nuts = hex nuts along it.
const DEPOT = [
  { x: 0, y: 0, z: 6, len: 20, w: 7, nuts: 4 },
  { x: 0, y: 0, z: -16.5, len: 12, w: 5, nuts: 3 },
  { x: 0, y: 0, z: -31.5, len: 8, w: 4, nuts: 2 },
  { x: 0, y: 0.9, z: -39.5, len: 5, w: 4, t: 1.5 },
  { x: 0, y: 1.8, z: -44.5, len: 8, w: 4, t: 2.4, nuts: 2 },
  { x: -3, y: 1.0, z: -55.5, len: 8, w: 3.5, nuts: 2 },
  { x: 3, y: 1.0, z: -66, len: 8, w: 3.5, nuts: 2 },
  { x: 0, y: 1.0, z: -77, len: 14, w: 1.4, t: 0.35, steel: true, nuts: 3 },
  { x: 0, y: 3.3, z: -91, len: 8, w: 5, t: 3.0 },
  { x: -1.5, y: 2.6, z: -102, len: 4.5, w: 3, t: 0.5, steel: true },
  { x: 1.5, y: 1.8, z: -109.5, len: 4.5, w: 3, t: 0.5, steel: true },
  { x: 0, y: 1.0, z: -117, len: 12, w: 7, nuts: 2 },
];

// Section 2, the tray run. Each piece starts where the one before ended, after `gap` metres of nothing.
// len; rise (+ up); shift (+ right); bank = sideways slope at its far end (+ = right edge higher, so Flo slides left); w = width.
// rust: 1 drops away. rock = see-saw amount. nuts: [how many, side -1..1]. arc = nuts over the gap before it (arcH = how high).
// washer: [how far along 0..1, side, height]. A washer with arc sits at the top of that arc.
const TRAY_RUN = [
  { len: 14, w: 2.8, nuts: [3, 0] },
  { len: 14, rise: 1.5, washer: [0.5, 0, 2.6] },
  { len: 16, bank: 0.17, nuts: [4, 0.6] },
  { len: 14, bank: -0.17, shift: 2 },
  { len: 10, nuts: [3, -0.6] },
  { gap: 3, len: 12, rise: -1, arc: 3 },
  { gap: 3.5, len: 3, rust: 1, nuts: [1, 0] }, { len: 3, rust: 1 }, { len: 3, rust: 1, nuts: [1, 0] }, { len: 3, rust: 1 }, { len: 3, rust: 1, nuts: [1, 0] },
  { len: 10 },
  { gap: 2.5, len: 12, w: 2.8, rock: 0.3, nuts: [3, 0] },
  { gap: 2.5, len: 12, bank: -0.25, shift: -2.5 },
  { len: 12, bank: 0.25, rise: 1.2, nuts: [3, 0] },
  { len: 8 },
  { gap: 4, len: 5, rust: 1, nuts: [1, 0] }, { gap: 2, len: 5, rust: 1, nuts: [1, 0] }, { gap: 2, len: 5, rust: 1, nuts: [1, 0] },
  { gap: 2.5, len: 10 },
  { gap: 6.5, len: 8, arc: 2, arcH: 2.3, washer: 1 },
  { gap: 2.5, len: 10, w: 2.8, rock: 0.32 },
  { gap: 2.5, len: 10, w: 2.8, rock: -0.32, washer: [0.5, 0.75, 0.8] },
  { gap: 3, len: 14, w: 1.8, bank: 0.18, shift: 2, nuts: [2, 0] },
  { len: 14, w: 1.8, bank: -0.18 },
  { len: 8, w: 1.8, nuts: [1, 0] },
  { gap: 3, len: 12, rise: -1.5 },
];

// Section 3, the trapeze canopy. Like the tray run, each item starts from where the one before ended.
// trap: a trapeze this many metres on. land: a platform whose near edge is this many metres on; len and w are its size.
// shift (+ right) and rise (+ up) move the course from this item on. rust: 1 = a rod snaps. L = rod length (3.4).
// nuts on a trapeze = hex nuts in the air between it and the next item; washer: 1 = a washer up there too. tip = a message as he reaches a platform.
// Spacing that the swing reaches with room to spare: 3 from a platform to the first trapeze, 6.5 between trapezes (6 if the next one is higher), 6 on to a platform.
const CANOPY = [
  { trap: 3, nuts: 2 }, { land: 6, len: 7, nuts: 2 },
  { trap: 3 }, { trap: 6.5, nuts: 2 }, { land: 6, len: 6 },
  { trap: 3, shift: -1.5 }, { trap: 6, shift: 1.5, rise: 0.5, nuts: 2 }, { trap: 6, shift: 1.5, rise: 0.5, washer: 1 }, { land: 6, len: 6, nuts: 2, tip: 'Rusty rods snap. Swing once and let go.' },
  { trap: 3, rust: 1, nuts: 2 }, { land: 6, len: 6 },
  { trap: 3 }, { trap: 6.5, rust: 1, nuts: 2 }, { trap: 6.5, shift: -1.5 }, { trap: 6.5, rust: 1, washer: 1 }, { land: 6, len: 6, nuts: 2 },
  { trap: 3, shift: -1.5, rise: -0.5, nuts: 2 }, { trap: 6.5, shift: -1.5, rise: -0.5 }, { trap: 6.5, shift: 1.5, rise: -0.5, nuts: 2 }, { land: 6, len: 6 },
  { trap: 3, rust: 1 }, { trap: 6.5, rust: 1, nuts: 3 }, { trap: 6.5, shift: 1.5 }, { trap: 6.5, rust: 1, washer: 1 }, { trap: 6.5, nuts: 2 },
  { land: 6, len: 14, w: 7 },
];

// One geometry from a list of plain boxes: [x, y, z, size x, size y, size z, colour].
function boxesGeo(list) {
  const src = BOX.toNonIndexed().attributes.position.array, pos = [], col = [], c = new THREE.Color();
  for (const [x, y, z, sx, sy, sz, hex] of list) {
    c.set(hex);
    for (let i = 0; i < src.length; i += 3) { pos.push(x + src[i] * sx, y + src[i + 1] * sy, z + src[i + 2] * sz); col.push(c.r, c.g, c.b); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

// Corner order for one bar of tray: near face a-lo, b-lo, b-hi, a-hi, then the same on the far face.
const HEX = [0, 1, 2, 0, 2, 3, 5, 4, 7, 5, 7, 6, 3, 2, 6, 3, 6, 7, 0, 5, 1, 0, 4, 5, 0, 3, 7, 0, 7, 4, 1, 5, 6, 1, 6, 2];
const TRAY_COL = { plain: [0x4a4e52, 0x8a9197, 0xb9c0c5], rock: [0x4a4e52, 0x8a9197, 0xc9a227] }, RUST = [0xa5562b, 0x6e3b22];
function trayGeo(t, r) {
  const pos = [], col = [], c = new THREE.Color(), hw = t.hw, [deck, rung, rail] = TRAY_COL[t.rock ? 'rock' : 'plain'];
  // rusty tray is the same steel with blotches of rust, so it is built from small cells that can each take a colour
  const p1 = r() * 9, p2 = r() * 9, p3 = r() * 9, cells = t.rust ? Math.round(hw * 2 / 0.4) : 1, cw = hw * 2 / cells;
  const tint = (hex, u, off) => {
    if (!t.rust) return hex;
    const z = t.maxZ - u * t.len, x = t.x0 + off, v = Math.sin(x * 1.9 + p1) * Math.sin(z * 1.4 + p2) + 0.6 * Math.sin(x * 0.9 - z * 2.1 + p3);
    return v > 0.5 ? RUST[1] : v > 0.05 ? RUST[0] : hex;
  };
  const pt = (u, off, h) => { const z = t.maxZ - u * t.len, x = t.cxAt(z) + off; return [x, t.topAt(x, z) + h, z]; };
  const bar = (a, b, lo, hi, u0, u1, hex) => {
    c.set(hex);
    const p = [pt(u0, a, lo), pt(u0, b, lo), pt(u0, b, hi), pt(u0, a, hi), pt(u1, a, lo), pt(u1, b, lo), pt(u1, b, hi), pt(u1, a, hi)];
    for (const i of HEX) { pos.push(p[i][0], p[i][1], p[i][2]); col.push(c.r, c.g, c.b); }
  };
  const n = Math.max(2, Math.round(t.len / (t.rust ? 0.4 : 2)));
  for (let i = 0; i < n; i++) {
    const u0 = i / n, u1 = (i + 1) / n, um = (u0 + u1) / 2;
    for (let j = 0; j < cells; j++) bar(-hw + j * cw, -hw + (j + 1) * cw, -t.thick, 0, u0, u1, tint(deck, um, -hw + (j + 0.5) * cw));
    bar(-hw - 0.04, -hw + 0.06, -t.thick, 0.16, u0, u1, tint(rail, um, -hw)); bar(hw - 0.06, hw + 0.04, -t.thick, 0.16, u0, u1, tint(rail, um, hw));
  }
  const m = Math.round(t.len / 0.75), d = 0.05 / t.len;
  for (let i = 1; i < m; i++) if (!t.rust || r() > 0.25) for (let j = 0; j < cells; j++) {
    bar(Math.max(-hw + 0.06, -hw + j * cw), Math.min(hw - 0.06, -hw + (j + 1) * cw), 0, 0.03, i / m - d, i / m + d, tint(rung, i / m, -hw + (j + 0.5) * cw));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

// A flat hex nut or washer shape, standing on edge so it spins like a coin.
function ringGeo(sides, R, hole, depth) {
  const sh = new THREE.Shape(), h = new THREE.Path();
  for (let i = 0; i < sides; i++) { const a = i / sides * Math.PI * 2; sh[i ? 'lineTo' : 'moveTo'](Math.cos(a) * R, Math.sin(a) * R); }
  h.absarc(0, 0, hole, 0, Math.PI * 2, true); sh.holes.push(h);
  const geo = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, curveSegments: 8 });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

export function buildLevel(scene) {
  const r = rng(7), solids = [], pickups = [], trays = [], g = new THREE.Group(), DEEP = -20, FALL_AFTER = 0.5;
  scene.add(g);
  const pick = (x, y, z, kind = 0) => pickups.push({ x, y, z, kind, got: false, pop: 0, hid: false });

  function slab(s, i, stripe) {
    const t = s.t || 0.8, zc = s.z - s.len / 2, under = s.y - t;
    box(s.steel ? MAT.steel : MAT.slab[i % 2], s.x, s.y - t / 2, zc, s.w, t, s.len);
    solids.push(new Slab(s.x, s.y, s.z, s.len, s.w, t));
    for (let k = 0; k < (s.nuts || 0); k++) pick(s.x, s.y + 0.8, s.z - s.len * (k + 1) / (s.nuts + 1));
    if (stripe) box(MAT.stripe, s.x, s.y + 0.011, s.z - s.len + 0.2, s.w, 0.02, 0.4);
    if (s.steel) return box(MAT.rust, s.x, (under + DEEP) / 2, zc, 0.3, under - DEEP, 0.3);
    for (let k = 0; k < Math.round(s.len * s.w / 14); k++) {
      const side = r() < 0.5 ? -1 : 1, mw = 0.5 + r() * 1.1, ml = 0.8 + r() * 2;
      box(MAT.moss, s.x + side * (s.w / 2 - mw / 2 + 0.04), s.y + 0.015, s.z - ml / 2 - r() * (s.len - ml), mw, 0.05, ml);
    }
    for (let k = 0; k < s.len / 2.5; k++) { const side = r() < 0.5 ? -1 : 1; put(CONE, MAT.moss, s.x + side * (s.w / 2 - 0.12), s.y + 0.18, s.z - r() * s.len, 0.11, 0.4, 0.11); }
    for (const cz of s.len > 9 ? [zc - s.len / 4, zc + s.len / 4] : [zc]) box(MAT.col, s.x, (under + DEEP) / 2, cz, 1.1, under - DEEP, 1.1);
  }
  // h = how tall. The banner hangs just under the top.
  function arch(x, y, z, text, h = 3.4) {
    for (const sx of [-2.7, 2.7]) box(MAT.steel, x + sx, y + h / 2, z, 0.22, h, 0.22);
    box(MAT.steel, x, y + h, z, 5.9, 0.24, 0.3);
    for (const sx of [-1.5, 1.5]) box(MAT.steel, x + sx, y + h - 0.16, z, 0.04, 0.2, 0.04);
    const b = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.9), new THREE.MeshBasicMaterial({ map: bannerTexture(text), side: THREE.DoubleSide }));
    b.position.set(x, y + h - 0.7, z); g.add(b);
  }
  // a rusty post with a channel arm under the tray
  function support(t, z) {
    const x = t.cxAt(z), y = t.topAt(x, z) - t.thick;
    box(MAT.rust, x, (y - 0.1 + DEEP) / 2, z, 0.22, y - 0.1 - DEEP, 0.22);
    box(MAT.steel, x, y - 0.06, z, t.hw * 2 + 0.5, 0.1, 0.18, 0, 0, Math.atan(t.bankAt(z)));
  }

  // section 1
  DEPOT.forEach((s, i) => slab(s, i, i < DEPOT.length - 1));
  const D = DEPOT[DEPOT.length - 1], c = { x: D.x, y: D.y, z: D.z - D.len, b: 0 };
  arch(D.x, D.y, D.z - 7, 'Tray run');
  const z1 = c.z;

  // section 2
  for (const s of TRAY_RUN) {
    const gap = s.gap || 0, z0 = c.z - gap;
    const t = new Tray({ maxZ: z0, len: s.len, hw: (s.w || 2.4) / 2, x0: c.x, x1: c.x + (s.shift || 0), y0: c.y, y1: c.y + (s.rise || 0), b0: c.b, b1: s.bank || 0, rust: !!s.rust, rock: s.rock || 0, dir: trays.length % 2 ? 1 : -1 });
    const on = (u, side, h) => { const z = z0 - u * s.len, x = t.cxAt(z) + side * t.hw; return [x, t.topAt(x, z) + h, z]; };
    if (s.nuts) for (let k = 0; k < s.nuts[0]; k++) pick(...on((k + 1) / (s.nuts[0] + 1), s.nuts[1], 0.8));
    const top = k => 0.9 + (s.arcH || 1.1) * 4 * k * (1 - k);
    for (let k = 0; k < (s.arc || 0); k++) { const f = (k + 1) / (s.arc + 1); pick(c.x, c.y + top(f), c.z - gap * f); }
    if (s.washer === 1) pick(c.x, c.y + top(0.5) + 0.9, c.z - gap / 2, 1);
    else if (s.washer) pick(...on(...s.washer), 1);
    if (t.rock) support(t, z0 - s.len / 2);
    else if (!t.rust) { if (gap || !trays.length) support(t, z0 - 0.5); support(t, z0 - s.len + 0.5); }
    t.mesh = new THREE.Mesh(trayGeo(t, rng(500 + trays.length)), MAT.tray); g.add(t.mesh);
    solids.push(t); trays.push(t);
    c.x = t.x1; c.y = t.y1; c.z = t.minZ; c.b = t.b1;
  }
  const moving = trays.filter(t => t.rock || t.rust);

  // the tray run ends on a slab, where the canopy starts
  const blob = (x, y, z, s) => put(ICO, MAT.leaf[r() * MAT.leaf.length | 0], x, y, z, s * (0.85 + r() * 0.3), s * (0.6 + r() * 0.3), s * (0.85 + r() * 0.3), r() * 3, r() * 3, r() * 3);
  // This slab is a checkpoint (two orange posts mark it). Its arch is tall, so the banner sits above the camera's line of sight to the first trapeze.
  slab({ x: c.x, y: c.y, z: c.z, len: 16, w: 7 }, 1, true);
  const z2 = c.z - 5, checkpoints = [{ z: c.z - 1, spawn: { x: c.x, y: c.y, z: c.z - 3 }, name: 'the trapeze canopy' }];
  for (const sx of [-3.2, 3.2]) box(MAT.cp, c.x + sx, c.y + 0.5, c.z - 1, 0.25, 1, 0.25);
  arch(c.x, c.y, z2, 'Trapeze canopy', 6);
  c.z -= 16;

  // section 3
  // the ruined frame a trapeze hangs from: a beam on two posts, with vines and a clump of leaves
  function frame(t) {
    box(MAT.beam, t.px, t.py + 0.17, t.pz, 9.8, 0.34, 0.4);
    for (const sx of [-4.7, 4.7]) box(MAT.beam, t.px + sx, (t.py + DEEP) / 2, t.pz, 0.42, t.py - DEEP, 0.42);
    for (const sx of [-1, 1]) { const vl = 1 + r() * 2.5; box(MAT.vine, t.px + sx * (1.8 + r() * 2.4), t.py - vl / 2, t.pz + 0.21, 0.12, vl, 0.05); }
    blob(t.px + (r() < 0.5 ? -1 : 1) * (2.6 + r() * 2), t.py + 0.8, t.pz, 1.1 + r() * 0.7);
  }
  const traps = [], tips = [], route = [];
  CANOPY.forEach((s, i) => {
    c.x += s.shift || 0; c.y += s.rise || 0;
    if (s.trap) {
      c.z -= s.trap;
      const L = s.L || 3.4, t = new Trapeze({ px: c.x, py: c.y + BAR_H + L, pz: c.z, L, rust: !!s.rust });
      traps.push(t); frame(t);
      // to = where his middle is as he reaches for the bar; from = where it is as he lets go at the front of the swing
      route.push({ s, to: [c.x, c.y + 1.95, c.z + 0.8], from: [c.x, c.y + 2.9, c.z - 3.2] });
    } else {
      const z = c.z - s.land;
      slab({ x: c.x, y: c.y, z, len: s.len, w: s.w || 4.5, nuts: s.nuts }, i, i < CANOPY.length - 1);
      if (s.tip) tips.push({ z, text: s.tip, on: false });
      route.push({ s, to: [c.x, c.y + 1.4, z - 1] });
      c.z = z - s.len;
    }
  });
  // nuts and washers in the air: an arc from where he lets go of one trapeze to the next thing along
  route.forEach((a, i) => {
    const b = route[i + 1], n = a.s.nuts || 0;
    if (!a.from || !b) return;
    const at = (f, up) => [0, 1, 2].map(k => a.from[k] + (b.to[k] - a.from[k]) * f + (k === 1 ? 3.2 * f * (1 - f) + up : 0));
    for (let k = 0; k < n; k++) pick(...at((k + 1) / (n + 1), 0));
    if (a.s.washer) pick(...at(0.45, 0.5), 1);
  });

  // the end of this build: the last platform, with the finish arch
  const finish = { z: c.z + 6, y: c.y }, span = 65 - c.z;   // scenery runs from z = 25 to 40 m past the last slab
  arch(c.x, c.y, finish.z, 'Finish');

  // jungle floor far below, with a carpet of treetops
  box(MAT.floor, 0, DEEP - 0.5, 25 - span / 2, 600, 1, span + 400);
  for (let i = 0; i < span * 0.47; i++) blob((r() - 0.5) * 80, DEEP + r() * 7, 25 - r() * span, 3.5 + r() * 4);

  // trees either side
  for (let i = 0; i < span * 0.23; i++) {
    const side = i % 2 ? 1 : -1, x = side * (10.5 + r() * 22), z = 18 - r() * (span - 15), top = 2 + r() * 11, h = top - DEEP;
    put(CYL, MAT.trunk, x, top - h / 2, z, 0.9, h, 0.9);
    for (let k = 0; k < 3; k++) blob(x + (r() - 0.5) * 3, top + r() * 2.5, z + (r() - 0.5) * 3, 2.2 + r() * 1.8);
  }

  // ruined pillars with vines
  for (let i = 0; i < (span - 40) / 9.5; i++) {
    const side = i % 2 ? 1 : -1, x = side * (6.3 + r() * 5), z = 8 - i * 9.5 - r() * 5, top = 1.5 + r() * 9, h = top - DEEP, m = MAT.ruin[i % 2];
    box(m, x, top - h / 2, z, 1.6, h, 1.6);
    box(m, x + (r() - 0.5) * 0.5, top + 0.25, z, 1.1, 0.9, 1.2, r() * 0.5, r(), r() * 0.5);
    box(MAT.rust, x + 0.4, top + 0.9, z + 0.3, 0.06, 1.2, 0.06, 0, 0, (r() - 0.5) * 0.8);
    for (let k = 0; k < 2; k++) { const vl = 2 + r() * 5; box(MAT.vine, x - 0.6 + r() * 1.2, top - vl / 2 + 0.2, z + 0.83, 0.14, vl, 0.06); }
    blob(x, top + 0.3, z - 0.3, 0.9 + r() * 0.5);
  }
  flush(g);
  g.traverse(o => { o.matrixAutoUpdate = false; o.updateMatrix(); });

  // far skyline and sun: these follow Flo so they always sit on the horizon
  const far = new THREE.Group();
  scene.add(far);
  for (let i = 0; i < 12; i++) { const h = 20 + r() * 60, w = 10 + r() * 14; box(MAT.haze, -170 + i * 31 + r() * 12, DEEP + h / 2, -235 - r() * 20, w, h, 10); }
  flush(far);
  const sun = new THREE.Mesh(new THREE.CircleGeometry(15, 32), MAT.sun);
  sun.position.set(46, 44, -275); far.add(sun);

  // drifting pollen / fireflies
  const n = Math.round(span * 2), pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { pos[i * 3] = (r() - 0.5) * 30; pos[i * 3 + 1] = -3 + r() * 11; pos[i * 3 + 2] = 12 - r() * (span - 30); }
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const flies = new THREE.Points(fg, new THREE.PointsMaterial({ color: 0xffe9a8, size: 0.11, transparent: true, opacity: 0.85, depthWrite: false }));
  flies.frustumCulled = false; scene.add(flies);

  // pick-ups: kind 0 = M10 hex nut, kind 1 = penny washer
  const count = [0, 0], dummy = new THREE.Object3D();
  for (const p of pickups) p.i = count[p.kind]++;
  const pm = [ringGeo(6, 0.3, 0.135, 0.15), ringGeo(24, 0.37, 0.13, 0.05)].map((geo, k) => {
    const im = new THREE.InstancedMesh(geo, MAT.pick[k], count[k]);
    im.frustumCulled = false; scene.add(im);
    return im;
  });
  const shear = (m, b, cx, dy) => { m.matrix.set(1, 0, 0, 0, b, 1, 0, dy - b * cx, 0, 0, 1, 0, 0, 0, 0, 1); m.matrixWorldNeedsUpdate = true; };

  // trapezes: all the rods are one instanced mesh and all the bars another. Three rod instances each: left rod, right rod, and the stub left behind when the right one snaps.
  // The bar's own origin is at the foot of the left rod, so when the right rod snaps the bar swings down from there.
  const RX = 0.75, slots = [-0.6, -0.3, 0, 0.3, 0.6].map(x => [RX + x, -0.065, 0.066, 0.17, 0.04, 0.012, 0x5b6168]), caps = [-0.27, 1.77].map(x => [x, -0.065, 0, 0.06, 0.17, 0.17, 0xED721A]);
  const barGeo = boxesGeo([[RX, -0.065, 0, 2, 0.13, 0.13, 0xa9b0b5], ...slots, ...caps, [0, -0.16, 0, 0.09, 0.06, 0.09, 0x7d848c], [RX * 2, -0.16, 0, 0.09, 0.06, 0.09, 0x7d848c]]);
  const rods = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 6), MAT.rod, traps.length * 3), bars = new THREE.InstancedMesh(barGeo, MAT.tray, traps.length);
  const piv = new THREE.Object3D(), rodA = new THREE.Object3D(), rodB = new THREE.Object3D(), stub = new THREE.Object3D(), barG = new THREE.Object3D(), tc = new THREE.Color();
  piv.add(rodA, stub, barG); barG.add(rodB);
  traps.forEach((s, i) => {
    for (let k = 0; k < 3; k++) rods.setColorAt(i * 3 + k, tc.set(s.rust ? 0x8a5a3a : 0x9aa2a8));
    bars.setColorAt(i, tc.set(s.rust ? 0xc9875c : 0xffffff));
  });
  for (const im of [rods, bars]) { im.frustumCulled = false; scene.add(im); }
  // the glow on the bar that is in reach (level.lit, set by the game each tick)
  const glow = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.6, 0.6).translate(RX, -0.065, 0), MAT.glow);
  glow.matrixAutoUpdate = false; glow.frustumCulled = false; glow.visible = false; scene.add(glow);

  return {
    solids, pickups, traps, tips, checkpoints, lit: null, count, spawn: { x: 0, y: 0, z: 2 }, finish, total: 5,
    sections: [
      { name: 'Depot gate', z0: 2, z1 },
      { name: 'Tray run', z0: z1, z1: z2, hint: 'Steer against the tilt. Rusty tray drops away.' },
      { name: 'Trapeze canopy', z0: z2, z1: finish.z, hint: 'Hold {grab}: Flo leaps for the bar when it glows. Let go to fly off.', wide: true },
    ],
    // game time: rocking trays rock, rusty ones count down and fall, trapezes swing
    step(t, dt) {
      for (const s of traps) s.step(dt);
      for (const s of moving) {
        if (s.rock) s.rb = s.rock * Math.sin(t * 1.5);
        else if (s.touch >= 0) {
          s.touch += dt;
          if (s.touch > FALL_AFTER) { s.gone = true; s.fallV += 26 * dt; s.drop -= s.fallV * dt; }
        }
      }
    },
    // put back what fell; with all = true, the pick-ups as well
    reset(all) {
      for (const s of moving) { s.touch = -1; s.gone = false; s.drop = s.fallV = 0; }
      for (const s of traps) s.reset();
      if (all) { for (const p of pickups) { p.got = p.hid = false; p.pop = 0; } for (const p of tips) p.on = false; }
    },
    // drawing
    update(t, pz, dt) {
      far.position.z = pz; flies.position.y = Math.sin(t * 0.7) * 0.35;
      for (const s of moving) {
        s.mesh.visible = s.drop > -45;
        let b = 0, dy = s.drop;
        if (s.rock) b = s.rb;
        else if (s.gone) b = s.dir * Math.min(0.5, -s.drop * 0.07);
        else if (s.touch >= 0) { const a = 0.04 + 0.06 * s.touch / FALL_AFTER; b = Math.sin(t * 75) * a; dy = Math.sin(t * 97) * a * 0.5; }
        else if (pz - s.maxZ < 7 && pz > s.minZ) b = Math.sin(t * 60 + s.maxZ) * 0.018;
        shear(s.mesh, b, s.x0, dy);
      }
      traps.forEach((s, i) => {
        // a rusty one rattles once he has grabbed it; when its right rod snaps the bar swings down on the left one
        const shake = s.touch >= 0 && !s.snapped ? Math.sin(t * 70) * (0.015 + 0.04 * s.touch / SNAP_AFTER) : 0, cut = s.snapped ? 0.7 : 0;
        piv.position.set(s.px, s.py, s.pz); piv.rotation.set(s.th, 0, shake);
        rodA.position.set(-RX, -s.L / 2, 0); rodA.scale.set(1, s.L, 1);
        barG.position.set(-RX, -s.L, 0); barG.rotation.z = s.snapped ? -1.45 * (1 - Math.exp(-2.5 * s.snapT) * Math.cos(7 * s.snapT)) : 0;
        rodB.position.set(RX * 2, (s.L - cut) / 2, 0); rodB.scale.set(1, s.L - cut, 1);
        stub.position.set(RX, -cut / 2, 0); stub.scale.set(1, cut || 1e-4, 1);
        piv.updateMatrixWorld(true);
        rods.setMatrixAt(i * 3, rodA.matrixWorld); rods.setMatrixAt(i * 3 + 1, rodB.matrixWorld); rods.setMatrixAt(i * 3 + 2, stub.matrixWorld);
        bars.setMatrixAt(i, barG.matrixWorld);
        if (s === this.lit) { glow.matrix.copy(barG.matrixWorld); glow.matrixWorldNeedsUpdate = true; }
      });
      glow.visible = !!this.lit; MAT.glow.opacity = 0.65 + 0.3 * Math.sin(t * 12);
      rods.instanceMatrix.needsUpdate = bars.instanceMatrix.needsUpdate = true;
      for (const p of pickups) {
        let k = 1, y = p.y + Math.sin(t * 2.4 + p.z) * 0.07;
        if (p.got) {
          if (p.hid) continue;
          p.pop += dt * 4; k = Math.max(1e-4, 1 - p.pop); y += p.pop * 1.3; p.hid = p.pop >= 1;
        }
        dummy.position.set(p.x, y, p.z); dummy.rotation.y = t * 3 + p.z * 0.7; dummy.scale.setScalar(k); dummy.updateMatrix();
        pm[p.kind].setMatrixAt(p.i, dummy.matrix);
      }
      pm[0].instanceMatrix.needsUpdate = pm[1].instanceMatrix.needsUpdate = true;
    },
  };
}
