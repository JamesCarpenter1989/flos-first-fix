// The course: surfaces Flo can stand on (solids), pick-ups, and the jungle around them.
import * as THREE from 'three';
import { logoTexture } from './flo.js';

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// A material made with a colour and nothing else is "plain": all the plain shapes in a chunk of scenery are drawn in one go by PLAIN, each with its own colour (see put()).
const mat = (color, o) => { const m = new THREE.MeshLambertMaterial({ color, flatShading: true, ...o }); m.userData.plain = !o; return m; };
const PLAIN = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
const MAT = {
  slab: [mat(0x9a968a), mat(0x8a877c)], col: mat(0x5c5b53), steel: mat(0x9aa2a8), rust: mat(0x8a5a3a),
  moss: mat(0x4d7a3a), stripe: mat(0xc9a227), trunk: mat(0x4a3a2a), floor: mat(0x18281d), vine: mat(0x3f6b34),
  leaf: [0x1f3326, 0x284a30, 0x2f4a33, 0x3a5e3c].map(c => mat(c)), ruin: [mat(0x6b6a60), mat(0x5f5e55)],
  haze: new THREE.MeshBasicMaterial({ color: 0x94794f, fog: false }), sun: new THREE.MeshBasicMaterial({ color: 0xf8d49a, fog: false }),
  tray: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
  pick: [mat(0xd9dde2, { emissive: 0x2a2e33 }), mat(0xc0d1e4, { emissive: 0x23303d })],
  cable: mat(0x1c1d20), copper: mat(0xd98a3d), bit: new THREE.MeshBasicMaterial({ color: 0xffffff }),
  zap: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }),
  beam: mat(0x575a5e), rod: new THREE.MeshLambertMaterial({ color: 0xffffff }), cp: mat(0xed721a),
  glow: new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.5, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }),
  gold: mat(0xf2c230, { emissive: 0x8a6400 }), wood: mat(0x9a6b3a), van: mat(0x2461c8), tarp: mat(0x1a2b5c), alu: mat(0xb4bcc2), orange: mat(0xED721A), plate: mat(0xf2f0e6), glass: mat(0x1b2733), lamp: new THREE.MeshBasicMaterial({ color: 0xfff1c4 }),
  dark: new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false }),
};
const BOX = new THREE.BoxGeometry(1, 1, 1), ICO = new THREE.IcosahedronGeometry(1, 1);
const CYL = new THREE.CylinderGeometry(0.6, 1, 1, 7), CONE = new THREE.ConeGeometry(1, 1, 5), WHEEL = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);

// Static scenery is collected here and drawn as instanced meshes: one per shape for everything in a plain colour, and one per shape and material for the rest.
// All of it is split into chunks along the course, CHUNK metres each (by where its middle is): flush() hands the chunks back, and only the ones that could be in view are drawn (see update()).
// PAD = how far a thing in one chunk can reach into the next (the longest slab is 34 m). chunking is switched off for the far skyline, which is always drawn.
const CHUNK = 60, PAD = 18, batches = new Map(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
let chunking = true;
function put(geo, m, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) {
  const ch = chunking ? Math.floor(-z / CHUNK) : 0, plain = m.userData.plain, k = geo.uuid + (plain ? '' : m.uuid) + ch;
  let b = batches.get(k);
  if (!b) batches.set(k, b = { geo, m: plain ? PLAIN : m, a: [], c: [], ch });
  b.a.push(new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz)));
  if (plain) b.c.push(m.color);
}
const box = (m, x, y, z, sx, sy, sz, rx, ry, rz) => put(BOX, m, x, y, z, sx, sy, sz, rx, ry, rz);
function flush(parent) {
  const chunks = [];
  for (const b of batches.values()) {
    const im = new THREE.InstancedMesh(b.geo, b.m, b.a.length);
    b.a.forEach((mm, i) => { im.setMatrixAt(i, mm); if (b.c.length) im.setColorAt(i, b.c[i]); });
    im.frustumCulled = false; parent.add(im);
    im.userData.z0 = -(b.ch + 1) * CHUNK - PAD; im.userData.z1 = -b.ch * CHUNK + PAD; chunks.push(im);   // the stretch of the course this chunk can be seen from
  }
  batches.clear();
  return chunks;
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

// The tagline as it is on the cab doors: white lettering with nothing behind it
function doorTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.font = '600 48px Inter, Arial, Helvetica, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('Supply certainty', 256, 34); g.fillText('during first-fix M&E', 256, 96);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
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
// sag = how far it dips in the middle (the basket bridges).
class Tray {
  constructor(o) {
    Object.assign(this, { thick: 0.12, oneWay: true, rb: 0, sag: 0, touch: -1, gone: false, drop: 0, fallV: 0 }, o);
    this.minZ = this.maxZ - this.len; this.spawnZ = this.maxZ - 1.2;
    this.safe = !this.rust && !this.rock && Math.abs(this.b0) < 0.05;
  }
  u(z) { return Math.max(0, Math.min(1, (this.maxZ - z) / this.len)); }
  cxAt(z) { return this.x0 + (this.x1 - this.x0) * smooth(this.u(z)); }
  bankAt(z) { return this.b0 + (this.b1 - this.b0) * smooth(this.u(z)) + this.rb; }
  topAt(x, z) { const u = this.u(z); return this.y0 + (this.y1 - this.y0) * u - this.sag * 4 * u * (1 - u) + (x - this.cxAt(z)) * this.bankAt(z); }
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

// Section 1, the Depot gate: the overgrown yard, where running, jumping, Spin and the double jump are learnt.
// x = centre, y = top, z = near edge, len runs into the screen (-z), w = width, t = thickness, nuts = hex nuts along it.
// crates: [how far along 0..1, metres right of centre, hex nuts inside] for each crate. arc = nuts over the gap before it.
// tips: [how far along 0..1, message] for each message. {move}, {jump} and {spin} become the right words for touch or keyboard.
// The 20 nuts of this section are the ones along the slabs, over the gap and inside the crates.
const DEPOT = [
  { x: 0, y: 0, z: 6, len: 22, w: 7, nuts: 4, tips: [[0.1, '{move} to run. Collect the hex nuts.'], [0.7, '{jump} to clear the gap']] },   // through the gate, then the first gap
  { x: 0, y: 0, z: -18.5, len: 14, w: 5, nuts: 2, crates: [[0.86, 0, 2]], tips: [[0.3, '{spin} smashes crates']] },                       // the first crate
  { x: 0, y: 0.9, z: -32.5, len: 6, w: 5, t: 1.7 },                                                                                        // a step up
  { x: 0, y: 1.8, z: -38.5, len: 12, w: 4.4, t: 2.6, crates: [[0.6, -1.4, 2], [0.6, 0, 2], [0.6, 1.4, 2]] },                              // another, and a row of crates right across
  { x: 0, y: 1.8, z: -55, len: 9, w: 4.4, t: 2.6, arc: 2, tips: [[0.15, '{jump} again in the air for a double jump']] },                  // a wider gap, then a wall too high for one jump
  { x: 0, y: 4.1, z: -64, len: 8, w: 5, t: 3.1, nuts: 2 },
  { x: -1.5, y: 3.2, z: -74.5, len: 4.5, w: 3, t: 0.5, steel: true },
  { x: 1.5, y: 2.2, z: -81.5, len: 4.5, w: 3, t: 0.5, steel: true },
  { x: 0, y: 1.2, z: -88.5, len: 12, w: 7, nuts: 2 },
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

// Section 4, the basket bridges: wire basket tray strung between ruined towers. Each item starts where the one before ended, after `gap` metres of nothing.
// tower: a tower top this long (w = width). crates: [how far along 0..1, metres right of centre, hex nuts inside] for each crate. tip = a message as he reaches it.
// Anything else is a length of basket, with the same fields as a tray piece (len, rise, shift, bank, rock, nuts, arc, washer) and w = 1.5 unless given. sag = how far it dips in the middle.
// low: [how far along 0..1, ...] = a sparking cable lying across the basket, always live: jump it.
// zap: the same for cables hanging from a gantry, live on and off: wait for them. Keep both off banked, rocking and rusty pieces, and at least 4 m from the start of a piece (he comes back there).
const BRIDGES = [
  { len: 20, sag: 0.5, nuts: [4, 0] },
  { tower: 8 },
  { len: 22, sag: 0.6, shift: 2, rise: 1, low: [0.45], washer: [0.45, 0, 1.7], nuts: [2, 0] },
  { tower: 7, w: 5, tip: 'Hanging cables spark on and off. Wait, then run.' },
  { len: 16, sag: 0.4, zap: [0.5], nuts: [2, 0] },
  { tower: 8, crates: [[0.5, -0.65, 2], [0.5, 0.65, 2]] },
  { len: 9 },
  { gap: 3.5, len: 9, rise: -1, arc: 3, washer: 1 },
  { tower: 7, w: 5 },
  { len: 26, w: 1.2, sag: 0.8, shift: -2.5, low: [0.3, 0.72], nuts: [2, 0] },
  { tower: 8, crates: [[0.55, 0, 2]] },
  { len: 18, w: 1.8, rock: 0.15, nuts: [2, 0] },
  { tower: 7, w: 5, clamp: -1 },
  { len: 30, sag: 0.8, low: [0.25, 0.8], zap: [0.53], washer: [0.8, 0, 1.7], nuts: [2, 0] },
  { tower: 16, w: 7 },
];

// Section 5, the drum chase: an old service road running down from the last tower to the yard where the van is parked.
// A cable drum drops off its gantry behind Flo, the camera swings round to face him, and he runs towards the screen with the drum after him.
// Each item is a length of road starting where the one before ended, with the same fields as a tray piece (gap, len, rise, shift, nuts, arc, washer) and w = 4.6 unless given.
// crates: [how far along 0..1, metres right of centre, hex nuts inside]. The drum smashes any crate Flo leaves standing, and the nuts inside stay where they were.
// yard: the flat yard at the end, this long. Keep the first piece long and empty: that is where he finds out which way to run.
const CHASE = [
  { len: 34, rise: -1.2, nuts: [3, 0] },
  { gap: 3, len: 22, rise: -0.6, arc: 2, crates: [[0.6, 0, 2]] },
  { len: 24, rise: -1.2, shift: 2, nuts: [3, 0.4] },
  { gap: 3.5, len: 20, washer: 1, crates: [[0.6, -1.5, 0], [0.6, 0, 2], [0.6, 1.5, 0]] },
  { len: 22, rise: -1.2, shift: -2.5, nuts: [3, -0.4] },
  { gap: 3, len: 9 },
  { gap: 3, len: 9, washer: 1 },
  { gap: 3, len: 20, rise: -0.8, arc: 1, crates: [[0.55, -1.2, 2], [0.55, 1.2, 0]] },
  { len: 22, rise: -1, shift: 1.5, nuts: [2, 0], washer: [0.8, -0.7, 0.8], crates: [[0.5, 1.5, 0]] },
  { yard: 34, w: 10 },
];
const DRUM_R = 1.7, DRUM_HW = 1.8;                                    // the drum: its radius and half its width
const DRUM_V = 7.2, DRUM_GAP = 5.5, DRUM_MIN = 6, DRUM_MAX = 9.6;     // it rolls at DRUM_V when it is DRUM_GAP metres behind Flo and 0.35 faster for every metre more, never outside MIN to MAX. He runs at 8.2, so flat out he holds it about 8.4 m behind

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
// Tray and basket are built from bars that follow the piece's curve: bar(a, b, lo, hi, u0, u1, colour) runs from u0 to u1 along it, from a to b across it and from lo to hi above its top.
function bars(t) {
  const pos = [], col = [], c = new THREE.Color();
  const pt = (u, off, h) => { const z = t.maxZ - u * t.len, x = t.cxAt(z) + off; return [x, t.topAt(x, z) + h, z]; };
  return {
    bar(a, b, lo, hi, u0, u1, hex) {
      c.set(hex);
      const p = [pt(u0, a, lo), pt(u0, b, lo), pt(u0, b, hi), pt(u0, a, hi), pt(u1, a, lo), pt(u1, b, lo), pt(u1, b, hi), pt(u1, a, hi)];
      for (const i of HEX) { pos.push(p[i][0], p[i][1], p[i][2]); col.push(c.r, c.g, c.b); }
    },
    geo() {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.computeVertexNormals();
      return geo;
    },
  };
}
function trayGeo(t, r) {
  const { bar, geo } = bars(t), hw = t.hw, [deck, rung, rail] = TRAY_COL[t.rock ? 'rock' : 'plain'];
  // rusty tray is the same steel with blotches of rust, so it is built from small cells that can each take a colour
  const p1 = r() * 9, p2 = r() * 9, p3 = r() * 9, cells = t.rust ? Math.round(hw * 2 / 0.4) : 1, cw = hw * 2 / cells;
  const tint = (hex, u, off) => {
    if (!t.rust) return hex;
    const z = t.maxZ - u * t.len, x = t.x0 + off, v = Math.sin(x * 1.9 + p1) * Math.sin(z * 1.4 + p2) + 0.6 * Math.sin(x * 0.9 - z * 2.1 + p3);
    return v > 0.5 ? RUST[1] : v > 0.05 ? RUST[0] : hex;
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
  return geo();
}
// Wire basket tray: wires along its length and a U of wire across it every half metre. A swaying one has yellow top wires.
function basketGeo(t) {
  const { bar, geo } = bars(t), hw = t.hw, W = 0.03, wire = 0xaab2b8, top = t.rock ? 0xc9a227 : 0xd6dce0;
  const n = Math.max(2, Math.round(t.len)), across = Math.round(hw * 2 / 0.3);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= across; j++) { const x = -hw + j * 2 * hw / across; bar(x - W, x + W, -0.06, 0, i / n, (i + 1) / n, wire); }
    for (const x of [-hw, hw]) bar(x - W, x + W, 0.26, 0.32, i / n, (i + 1) / n, top);
  }
  const m = Math.round(t.len / 0.5), d = 0.03 / t.len;
  for (let i = 0; i <= m; i++) {
    const u = Math.min(1 - d, Math.max(d, i / m));
    bar(-hw, hw, -0.06, 0, u - d, u + d, wire);
    for (const x of [-hw, hw]) bar(x - W, x + W, 0, 0.3, u - d, u + d, wire);
  }
  return geo();
}

function roadGeo(t, edge) {
  const { bar, geo } = bars(t), hw = t.hw, n = Math.max(2, Math.round(t.len / 2)), e = 0.5 / t.len;
  for (let i = 0; i < n; i++) {
    const u0 = i / n, u1 = (i + 1) / n;
    bar(-hw, hw, -t.thick, 0, u0, u1, i % 2 ? 0x8a877c : 0x9a968a);
    for (const x of [-hw, hw - 0.2]) bar(x, x + 0.2, 0, 0.12, u0, u1, 0x6b6a60);
    if (i % 2) bar(-0.08, 0.08, 0, 0.012, u0 + 0.25 / n, u1 - 0.25 / n, 0xb9b39c);
  }
  if (edge) bar(-hw + 0.2, hw - 0.2, 0, 0.015, 1 - e, 1 - e * 0.2, 0xc9a227);
  return geo();
}

// One geometry from several shapes: [geometry, matrix, colours, wedges]. With more than one colour they go round the X axis in that many wedges (the drum's planks).
function merge(parts) {
  const pos = [], col = [], c = new THREE.Color(), v = new THREE.Vector3();
  for (const [src, m, cols, wedges = 1] of parts) {
    const a = src.toNonIndexed().attributes.position;
    for (let i = 0; i < a.count; i += 3) {
      let y = 0, z = 0;
      for (let k = 0; k < 3; k++) { v.fromBufferAttribute(a, i + k).applyMatrix4(m); pos.push(v.x, v.y, v.z); y += v.y; z += v.z; }
      c.set(cols[Math.floor((Math.atan2(y, z) / (Math.PI * 2) + 0.5) * wedges) % cols.length]);
      for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}
// The runaway cable drum, lying along X: two timber flanges with the black cable wound between them turn by turn, and the few timber battens it has not yet lost.
// Seen from in front it is an H on its side, and the battens and the planks of the flanges show it turning.
function drumGeo() {
  const onX = x => new THREE.Matrix4().makeTranslation(x, 0, 0).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2)), cyl = (r, l, n) => new THREE.CylinderGeometry(r, r, l, n);
  const parts = [[cyl(0.2, 3.9, 8), onX(0), [0x9aa2a8]]];
  for (const sx of [-1, 1]) parts.push([cyl(DRUM_R, 0.24, 24), onX(sx * (DRUM_HW - 0.12)), [0xc49a62, 0x8f6a3a], 12], [cyl(0.62, 0.06, 12), onX(sx * DRUM_HW), [0x024892]]);
  for (let k = 0; k < 12; k++) parts.push([cyl(1.22 - (k % 2) * 0.05, 0.26, 18), onX(-1.43 + k * 0.26), [k % 2 ? 0x1c1d20 : 0x2b2d32]]);
  for (const k of [0, 3, 7, 12, 16]) {
    const m = new THREE.Matrix4().makeRotationX(k / 20 * Math.PI * 2).multiply(new THREE.Matrix4().makeTranslation(0, 1.6, 0)).multiply(new THREE.Matrix4().makeScale(3.14, 0.09, 0.42));
    parts.push([BOX, m, [[0xb98a52, 0xa37843, 0xc49a62][k % 3]]]);
  }
  return merge(parts);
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

export function buildLevel(scene, logo) {
  const r = rng(7), solids = [], pickups = [], trays = [], sparks = [], crates = [], tips = [], keep = [], g = new THREE.Group(), DEEP = -20, FALL_AFTER = 0.5;
  const logoTex = logoTexture(logo), doorTex = doorTexture();
  let hear = () => {};   // the game's ear: hear(name, z) is called when something here should make a sound (set with level.listen)
  const CRATE = 1.1, ZAP_PER = 2.8, ZAP_ON = 1.2, ZAP_WARN = 0.6;   // crate size; hanging cables are live for ZAP_ON seconds in every ZAP_PER, after ZAP_WARN seconds of flicker
  scene.add(g);
  const pick = (x, y, z, kind = 0) => pickups.push({ x, y, z, kind, got: false, pop: 0, hid: false });   // kind 0 = hex nut, 1 = washer, 2 = the gold beam clamp
  const blob = (x, y, z, s) => put(ICO, MAT.leaf[r() * MAT.leaf.length | 0], x, y, z, s * (0.85 + r() * 0.3), s * (0.6 + r() * 0.3), s * (0.85 + r() * 0.3), r() * 3, r() * 3, r() * 3);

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

  // section 1: the depot yard. The gate stands between two stretches of ruined wall.
  DEPOT.forEach((s, i) => {
    const p = DEPOT[i - 1];
    slab(s, i, i < DEPOT.length - 1);
    for (const [u, dx, n] of s.crates || []) crate(s.x + dx, s.y, s.z - u * s.len, n);
    for (const [u, text] of s.tips || []) tips.push({ z: s.z - u * s.len, text, on: false });
    for (let k = 0; k < (s.arc || 0); k++) { const f = (k + 1) / (s.arc + 1), z0 = p.z - p.len; pick(p.x + (s.x - p.x) * f, Math.max(p.y, s.y) + 0.9 + 4.4 * f * (1 - f), z0 + (s.z - z0) * f); }
  });
  arch(0, 0, -8, 'Depot gate');
  for (const sx of [-1, 1]) {
    [[4.5, 2, 3.6], [6.7, 2.4, 2.5], [9.2, 2.6, 1.3]].forEach(([x, w, h], k) => box(MAT.ruin[k % 2], sx * x, (h + DEEP) / 2, -8, w, h - DEEP, 0.9));
    box(MAT.rust, sx * 3.75, 1.2, -8.6, 0.08, 2.4, 0.08, 0, 0, sx * 0.12);   // what is left of the gate
    for (let k = 0; k < 2; k++) { const vl = 1 + r() * 1.6; box(MAT.vine, sx * (4 + r() * 3), 3.4 - k * 1.1 - vl / 2, -7.52, 0.14, vl, 0.06); }
    blob(sx * 6.4, sx > 0 ? 2.9 : 2.2, -8, 1.3);
  }
  const D = DEPOT[DEPOT.length - 1], c = { x: D.x, y: D.y, z: D.z - D.len, b: 0 };
  arch(D.x, D.y, D.z - 7, 'Tray run');
  const z1 = c.z;

  // one length of tray, or of basket, starting where the last piece ended. propEnd = hold up its far end as well (the next piece starts after a gap).
  function piece(s, basket, propEnd, road) {
    const gap = s.gap || 0, z0 = c.z - gap;
    const t = new Tray({ maxZ: z0, len: s.len, hw: (s.w || (road ? 4.6 : basket ? 1.5 : 2.4)) / 2, x0: c.x, x1: c.x + (s.shift || 0), y0: c.y, y1: c.y + (s.rise || 0), b0: c.b, b1: s.bank || 0, sag: s.sag || 0, basket: !!basket, road: !!road, thick: road ? 0.45 : 0.12, rust: !!s.rust, rock: s.rock || 0, dir: trays.length % 2 ? 1 : -1 });
    const on = (u, side, h) => { const z = z0 - u * s.len, x = t.cxAt(z) + side * t.hw; return [x, t.topAt(x, z) + h, z]; };
    if (s.nuts) for (let k = 0; k < s.nuts[0]; k++) pick(...on((k + 1) / (s.nuts[0] + 1), s.nuts[1], 0.8));
    const top = k => 0.9 + (s.arcH || 1.1) * 4 * k * (1 - k);
    for (let k = 0; k < (s.arc || 0); k++) { const f = (k + 1) / (s.arc + 1); pick(c.x, c.y + top(f), c.z - gap * f); }
    if (s.washer === 1) pick(c.x, c.y + top(0.5) + 0.9, c.z - gap / 2, 1);
    else if (s.washer) pick(...on(...s.washer), 1);
    if (road) for (const z of [z0 - 1.2, z0 - s.len + 1.2]) { const x = t.cxAt(z), y = t.topAt(x, z) - t.thick; box(MAT.col, x, (y + DEEP) / 2, z, 1.3, y - DEEP, 1.3); }
    else if (t.rock) support(t, z0 - s.len / 2);
    else if (basket) { if (gap) support(t, z0 - 0.4); if (propEnd) support(t, z0 - s.len + 0.4); }
    else if (!t.rust) { if (gap || !trays.length) support(t, z0 - 0.5); support(t, z0 - s.len + 0.5); }
    t.mesh = new THREE.Mesh(road ? roadGeo(t, propEnd) : basket ? basketGeo(t) : trayGeo(t, rng(500 + trays.length)), MAT.tray); g.add(t.mesh);
    for (const [u, dx, n] of s.crates || []) { const z = z0 - u * s.len, x = t.cxAt(z) + dx; crate(x, t.topAt(x, z), z, n).chase = !!road; }
    for (const u of s.low || []) spark(t, u, 0);
    for (const u of s.zap || []) spark(t, u, 1);
    solids.push(t); trays.push(t);
    c.x = t.x1; c.y = t.y1; c.z = t.minZ; c.b = t.b1;
  }
  // Sparking cables. kind 0 = a cable lying across the basket, always live: jump it. kind 1 = three cables hanging from a gantry, live on and off: wait for them.
  // lo to hi = the heights the live part covers; hw = half its width; dz = how far in front of it and behind it bites; off = where it is in its cycle, so no two flash together.
  function spark(t, u, kind) {
    const z = t.maxZ - u * t.len, x = t.cxAt(z), y = t.topAt(x, z);
    sparks.push({ x, y, z, w: t.hw * 2, hw: t.hw + 0.25, kind, dz: kind ? 0.4 : 0.35, lo: kind ? y + 0.2 : y - 0.6, hi: kind ? y + 4.6 : y + 0.42, off: sparks.length * 1.3, live: !kind, warn: false });
    if (kind) {
      box(MAT.beam, x, y + 4.77, z, 9.8, 0.34, 0.4);
      for (const sx of [-4.7, 4.7]) box(MAT.beam, x + sx, (y + 4.6 + DEEP) / 2, z, 0.42, y + 4.6 - DEEP, 0.42);
      for (const k of [-1, 0, 1]) {
        const l = k ? 4.05 : 4.2, cx = x + k * t.hw * 0.8;
        box(MAT.cable, cx, y + 4.6 - l / 2, z, 0.09, l, 0.09); box(MAT.copper, cx, y + 4.6 - l - 0.06, z, 0.05, 0.14, 0.05);
      }
    } else {
      // its two ends curl up beside the basket with bare copper tips, so it can be seen past Flo from behind him
      box(MAT.cable, x, y + 0.36, z, t.hw * 2 + 0.5, 0.09, 0.09);
      for (const sx of [-1, 1]) { box(MAT.cable, x + sx * (t.hw + 0.25), y + 0.7, z, 0.09, 0.7, 0.09); box(MAT.copper, x + sx * (t.hw + 0.25), y + 1.1, z, 0.06, 0.16, 0.06); }
    }
  }
  // A crate of loose fixings: solid until Flo's spin smashes it, then the n hex nuts inside are his.
  function crate(x, y, z, n) {
    const s = Object.assign(new Slab(x, y + CRATE, z + CRATE / 2, CRATE, CRATE, CRATE), { crate: true, safe: false, gone: false, base: y, cz: z, picks: [] });
    for (let k = 0; k < n; k++) { pick(x + (k - (n - 1) / 2) * 0.5, y + 1, z); s.picks.push(Object.assign(pickups[pickups.length - 1], { box: s, home: s })); }
    solids.push(s); crates.push(s);
    return s;
  }

  // section 2
  for (const s of TRAY_RUN) piece(s);

  // the tray run ends on a slab, where the canopy starts
  // This slab is a checkpoint (two orange posts mark it). Its arch is tall, so the banner sits above the camera's line of sight to the first trapeze.
  slab({ x: c.x, y: c.y, z: c.z, len: 16, w: 7 }, 1, true);
  // starts = where sections 3, 4 and 5 begin. The first and the last are the checkpoints (after sections 2 and 4, as in the mockup); the middle one is only somewhere for the test to start from.
  const z2 = c.z - 5, starts = [{ z: c.z - 1, spawn: { x: c.x, y: c.y, z: c.z - 3 }, name: 'the trapeze canopy' }];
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
  const traps = [], route = [];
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

  // section 4: it starts on the canopy's last platform, with the arch and the first crate. No checkpoint here: the mockup has them after sections 2 and 4 only.
  // a ruined tower: a slab on a block that goes down into the jungle, with empty windows, vines and bent rebar
  function tower(s, i) {
    const zc = s.z - s.len / 2, h = s.y - 0.8 - DEEP;
    slab(s, i, true);
    box(MAT.ruin[i % 2], s.x, s.y - 0.8 - h / 2, zc, s.w - 0.5, h, s.len - 0.5);
    for (let k = 0; k < 6; k++) box(MAT.floor, s.x + (k % 2 ? 1 : -1) * s.w * 0.22, s.y - 3.2 - (k >> 1) * 3.6, s.z - 0.25, 0.9, 1.5, 0.12);
    for (let k = 0; k < 3; k++) { const vl = 3 + r() * 6; box(MAT.vine, s.x + (r() - 0.5) * (s.w - 1), s.y - 0.8 - vl / 2, s.z - 0.22, 0.16, vl, 0.06); }
    for (const sx of [-1, 1]) box(MAT.rust, s.x + sx * (s.w / 2 - 0.2), s.y + 0.5, s.z - s.len + 0.3, 0.06, 1.1, 0.06, (r() - 0.5) * 0.6, 0, (r() - 0.5) * 0.6);
    blob(s.x + (r() < 0.5 ? -1 : 1) * (s.w / 2 + 0.3), s.y - 1.2, zc, 1 + r() * 0.6);
  }
  const z3 = c.z + 9;   // the arch is tall and well before the crate, so its banner is not in the way of either
  starts.push({ z: c.z + 13, spawn: { x: c.x, y: c.y, z: c.z + 11 }, name: 'the basket bridges' });
  arch(c.x, c.y, z3, 'Basket bridges', 6);
  crate(c.x, c.y, c.z + 2.5, 2);
  c.b = 0;
  // The hidden gold beam clamp. A ruined wall runs along one edge of a tower (side -1 = left); through the doorway in it a steel plank leads out to a ledge among the leaves.
  function branch(x, y, z, w, side) {
    const ex = x + side * w / 2, wx = ex - side * 0.2, lx = ex + side * 8.4, mark = () => Object.assign(solids[solids.length - 1], { side: true });
    for (const [z0, len] of [[z, 2.3], [z - 4.7, 2.3]]) {
      box(MAT.ruin[1], wx, y + 1.3, z0 - len / 2, 0.4, 2.6, len);
      solids.push(Object.assign(new Slab(wx, y + 2.6, z0, len, 0.4, 2.6), { side: true, safe: false }));
    }
    box(MAT.ruin[0], wx, y + 2.45, z - 3.5, 0.4, 0.3, 2.4);   // the lintel over the doorway, with vines hanging from it
    for (const dz of [-0.95, 0.9]) box(MAT.vine, wx - side * 0.22, y + 1.85, z - 3.5 + dz, 0.05, 0.9, 0.13);
    slab({ x: ex + side * 3.5, y, z: z - 2.95, len: 1.1, w: 7, t: 0.22, steel: true }, 0); mark();
    slab({ x: lx, y, z: z - 1.8, len: 3.4, w: 3, t: 0.4, steel: true }, 0); mark();
    pick(lx, y + 1, z - 3.5, 2);
    blob(lx + side * 1.2, y + 2.6, z - 3.5, 1.5); blob(lx - side * 0.4, y + 2.9, z - 1.6, 1.1); blob(ex + side * 4.5, y - 1.4, z - 3.5, 1.3);
    keep.push([lx - 4.5, lx + 4.5, z - 9, z + 3]);
  }
  let last;
  BRIDGES.forEach((s, i) => {
    if (!s.tower) return piece(s, true, BRIDGES[i + 1] && BRIDGES[i + 1].gap);
    const z = c.z - (s.gap || 0);
    tower({ x: c.x, y: c.y, z, len: s.tower, w: s.w || 6 }, i);
    last = solids[solids.length - 1];
    if (s.clamp) branch(c.x, c.y, z, s.w || 6, s.clamp);
    for (const [u, dx, n] of s.crates || []) crate(c.x + dx, c.y, z - u * s.tower, n);
    if (s.tip) tips.push({ z, text: s.tip, on: false });
    c.z = z - s.tower;
  });

  // section 5: the drum chase. It starts on the last tower, which is a checkpoint (two orange posts). Its arch is taller still, so the drum on its gantry shows under the banner.
  const T5 = last.maxZ, z4 = T5 - 5, gx = c.x, gy = c.y + 3.7, gz = c.z + 1.5;
  starts.push({ z: T5 - 1, spawn: { x: c.x, y: c.y, z: T5 - 3 }, name: 'the drum chase' });
  const checkpoints = [starts[0], starts[2]];
  for (const sx of [-3.2, 3.2]) box(MAT.cp, c.x + sx, c.y + 0.5, T5 - 1, 0.25, 1, 0.25);
  arch(c.x, c.y, z4, 'Drum chase', 7);
  // the gantry at the far end of the tower: the drum sits on top of it, held by two timber chocks, until Flo is past
  for (const sx of [-2.9, 2.9]) box(MAT.beam, gx + sx, c.y + 1.675, gz, 0.4, 3.35, 0.4);
  box(MAT.beam, gx, gy - 0.175, gz, 6.4, 0.35, 1.8);
  for (const dz of [-0.72, 0.72]) box(MAT.wood, gx, gy + 0.12, gz + dz, 3, 0.24, 0.3);
  const chaseRoad = [last];
  CHASE.forEach((s, i) => {
    if (s.yard) return;
    piece(s, false, CHASE[i + 1] && CHASE[i + 1].gap, true);
    chaseRoad.push(trays[trays.length - 1]);
    const t = trays[trays.length - 1];
    keep.push([Math.min(t.x0, t.x1) - t.hw - 2, Math.max(t.x0, t.x1) + t.hw + 2, t.minZ, t.maxZ]);
  });
  // the yard at the bottom: a height barrier that Flo fits under and the drum does not, then the finish and the van
  const Y = CHASE[CHASE.length - 1], yz = c.z, bz = yz - 7, finish = { z: yz - 24, y: c.y };
  slab({ x: c.x, y: c.y, z: yz, len: Y.yard, w: Y.w }, 0);
  chaseRoad.push(solids[solids.length - 1]);
  keep.push([c.x - Y.w / 2 - 2, c.x + Y.w / 2 + 2, yz - Y.yard - 2, yz + 2]);
  for (const sx of [-2.7, 2.7]) box(MAT.beam, c.x + sx, c.y + 1.45, bz, 0.3, 2.9, 0.3);
  for (let k = 0; k < 9; k++) box(k % 2 ? MAT.cable : MAT.stripe, c.x - 2.4 + k * 0.6, c.y + 2.72, bz, 0.6, 0.34, 0.34);
  // The camera is facing back up the road by now, so the finish is a banner painted on the yard floor that reads the right way up from there, between two orange posts.
  const flat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0)));
  const sign = (w, h, x, y, z, map, q, clear) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, transparent: !!clear })); m.position.set(x, y, z); if (q) m.quaternion.copy(q); g.add(m); return m; };
  sign(5, 1.25, c.x, c.y + 0.03, finish.z + 1, bannerTexture('Finish'), flat);
  for (const sx of [-3.2, 3.2]) box(MAT.cp, c.x + sx, c.y + 0.5, finish.z, 0.25, 1, 0.25);
  // The Armaflo van, parked beside the finish with its nose pointing down the course, towards the camera. zf = its front.
  // It follows a photo of the fleet: a blue dropside truck with a black grille, bumper and sills, an orange line along each side of the cab rising to the bonnet,
  // the tagline in white and the logo on each door, the logo on the bonnet, a black frame behind the cab, aluminium dropsides and the load under a dark blue tarpaulin.
  (function van(x, y, zf) {
    for (const dz of [0.95, 4.4]) for (const sx of [-1, 1]) {
      put(WHEEL, MAT.cable, x + sx * 0.92, y + 0.37, zf + dz, 0.74, 0.28, 0.74, 0, 0, Math.PI / 2);
      put(WHEEL, MAT.alu, x + sx * 1.065, y + 0.37, zf + dz, 0.4, 0.04, 0.4, 0, 0, Math.PI / 2);
    }
    box(MAT.van, x, y + 0.9, zf + 0.45, 2, 0.8, 0.9); box(MAT.van, x, y + 1.375, zf + 1.35, 2, 1.75, 1.3);                  // bonnet, cab
    box(MAT.cable, x, y + 0.56, zf + 1, 2.04, 0.22, 2); box(MAT.cable, x, y + 0.6, zf - 0.05, 2.06, 0.4, 0.14);             // sills, bumper
    box(MAT.cable, x, y + 1.02, zf - 0.012, 1, 0.4, 0.05); box(MAT.plate, x, y + 0.58, zf - 0.125, 0.5, 0.12, 0.02);        // grille, number plate (blank)
    box(MAT.glass, x, y + 1.78, zf + 0.72, 1.8, 0.72, 0.08, -0.3);                                                          // windscreen
    for (const sx of [-1, 1]) {
      box(MAT.lamp, x + sx * 0.74, y + 1.08, zf - 0.012, 0.36, 0.22, 0.05);
      box(MAT.glass, x + sx, y + 1.78, zf + 1.3, 0.04, 0.6, 0.9); box(MAT.cable, x + sx * 1.12, y + 1.55, zf + 0.78, 0.14, 0.26, 0.08);   // side window, mirror
      box(MAT.orange, x + sx * 1.005, y + 1.17, zf + 1.02, 0.03, 0.075, 2, 0.11);                                           // the orange line
      sign(0.84, 0.21, x + sx * 1.008, y + 0.93, zf + 1.32, doorTex, null, true).rotation.y = sx * Math.PI / 2;
      sign(0.45, 0.15, x + sx * 1.008, y + 0.76, zf + 1.32, logoTex).rotation.y = sx * Math.PI / 2;
      box(MAT.alu, x + sx * 1.03, y + 1.12, zf + 3.72, 0.05, 0.4, 3.36);                                                    // dropside
      box(MAT.cable, x + sx * 0.95, y + 1.67, zf + 2.1, 0.07, 1.5, 0.07);                                                   // frame behind the cab
    }
    box(MAT.cable, x, y + 2.42, zf + 2.1, 1.97, 0.07, 0.07); box(MAT.cable, x, y + 1.95, zf + 2.1, 1.9, 0.05, 0.05);
    box(MAT.cable, x, y + 0.66, zf + 3.7, 1.5, 0.3, 3.4); box(MAT.alu, x, y + 0.87, zf + 3.72, 2.1, 0.1, 3.36); box(MAT.alu, x, y + 1.12, zf + 5.38, 2.1, 0.4, 0.05);   // chassis, bed, tailboard
    box(MAT.tarp, x, y + 1.34, zf + 3.8, 1.96, 0.84, 3); box(MAT.tarp, x - 0.1, y + 1.8, zf + 3.2, 1.5, 0.16, 1.5, 0, 0.05, 0.03);   // the load under its tarpaulin
    box(MAT.stripe, x - 1.04, y + 0.55, zf + 2.5, 0.12, 0.06, 0.4);                                                         // the yellow step
    sign(1.3, 0.433, x, y + 1.305, zf + 0.45, logoTex, flat);
    solids.push(Object.assign(new Slab(x, y + 2.25, zf + 2.1, 2.1, 2, 2.25), { side: true, safe: false }), Object.assign(new Slab(x, y + 1.76, zf + 5.4, 3.3, 2.1, 1.76), { side: true, safe: false }));
  })(c.x + 3.7, c.y, finish.z + 3.6);
  c.z = yz - Y.yard;
  const moving = trays.filter(t => t.rock || t.rust), span = 65 - c.z;   // scenery runs from z = 25 to 40 m past the last slab

  // jungle floor far below, with a carpet of treetops
  const floor = new THREE.Mesh(BOX, MAT.floor);   // far too big for a chunk: a mesh of its own, always drawn
  floor.position.set(0, DEEP - 0.5, 25 - span / 2); floor.scale.set(600, 1, span + 400); floor.frustumCulled = false; g.add(floor);
  const clear = (x, z) => !keep.some(k => x > k[0] && x < k[1] && z > k[2] && z < k[3]);
  for (let i = 0; i < span * 0.47; i++) { const x = (r() - 0.5) * 80, y = DEEP + r() * 7, z = 25 - r() * span; blob(x, z < T5 - 16 && Math.abs(x) < 12 ? y - 5 : y, z, 3.5 + r() * 4); }

  // trees either side
  for (let i = 0; i < span * 0.23; i++) {
    const side = i % 2 ? 1 : -1, x = side * (10.5 + r() * 22), z = 18 - r() * (span - 15), top = 2 + r() * 11, h = top - DEEP;
    if (!clear(x, z)) continue;
    put(CYL, MAT.trunk, x, top - h / 2, z, 0.9, h, 0.9);
    for (let k = 0; k < 3; k++) blob(x + (r() - 0.5) * 3, top + r() * 2.5, z + (r() - 0.5) * 3, 2.2 + r() * 1.8);
  }

  // ruined pillars with vines
  for (let i = 0; i < (span - 40) / 9.5; i++) {
    const side = i % 2 ? 1 : -1, x = side * (6.3 + r() * 5), z = 8 - i * 9.5 - r() * 5, top = 1.5 + r() * 9, h = top - DEEP, m = MAT.ruin[i % 2];
    if (!clear(x, z)) continue;
    box(m, x, top - h / 2, z, 1.6, h, 1.6);
    box(m, x + (r() - 0.5) * 0.5, top + 0.25, z, 1.1, 0.9, 1.2, r() * 0.5, r(), r() * 0.5);
    box(MAT.rust, x + 0.4, top + 0.9, z + 0.3, 0.06, 1.2, 0.06, 0, 0, (r() - 0.5) * 0.8);
    for (let k = 0; k < 2; k++) { const vl = 2 + r() * 5; box(MAT.vine, x - 0.6 + r() * 1.2, top - vl / 2 + 0.2, z + 0.83, 0.14, vl, 0.06); }
    blob(x, top + 0.3, z - 0.3, 0.9 + r() * 0.5);
  }
  const chunks = flush(g);
  g.traverse(o => { o.matrixAutoUpdate = false; o.updateMatrix(); });

  // far skyline and sun: these follow Flo so they always sit on the horizon
  const far = new THREE.Group();
  scene.add(far); chunking = false;
  for (let i = 0; i < 24; i++) { const h = 20 + r() * 60, w = 10 + r() * 14; box(MAT.haze, -170 + (i % 12) * 31 + r() * 12, DEEP + h / 2, (i < 12 ? -1 : 1) * (235 + r() * 20), w, h, 10); }   // ahead, and behind for the chase
  flush(far); chunking = true;
  const sun = new THREE.Mesh(new THREE.CircleGeometry(15, 32), MAT.sun);
  sun.position.set(46, 44, -275); far.add(sun);

  // drifting pollen / fireflies
  const n = Math.round(span * 2), pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { pos[i * 3] = (r() - 0.5) * 30; pos[i * 3 + 1] = -3 + r() * 11; pos[i * 3 + 2] = 12 - r() * (span - 30); }
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const flies = new THREE.Points(fg, new THREE.PointsMaterial({ color: 0xffe9a8, size: 0.11, transparent: true, opacity: 0.85, depthWrite: false }));
  flies.frustumCulled = false; scene.add(flies);

  // pick-ups: kind 0 = M10 hex nut, kind 1 = penny washer, kind 2 = the gold beam clamp (a C of steel with its set screw)
  const count = [0, 0, 0], dummy = new THREE.Object3D(), gold = pickups.find(p => p.kind === 2);
  for (const p of pickups) p.i = count[p.kind]++;
  const clampGeo = boxesGeo([[-0.24, 0, 0, 0.18, 0.78, 0.3, 0], [0.04, 0.3, 0, 0.56, 0.18, 0.3, 0], [0.04, -0.3, 0, 0.56, 0.18, 0.3, 0], [0.14, 0.5, 0, 0.1, 0.3, 0.1, 0], [0.14, 0.68, 0, 0.2, 0.08, 0.2, 0]]);
  const pm = [ringGeo(6, 0.3, 0.135, 0.15), ringGeo(24, 0.37, 0.13, 0.05), clampGeo].map((geo, k) => {
    const im = new THREE.InstancedMesh(geo, [...MAT.pick, MAT.gold][k], count[k]);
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

  // sparking cables: three glow boxes each (a bar of light and its two glowing tips, or a sheet of light and two arcs that jump about). Crates: one instanced mesh. Bits: a pool of small boxes for sparks and flying planks.
  const zd = new THREE.Object3D(), NB = 360, bits = Array.from({ length: NB }, () => ({ life: 0, shown: true }));
  // the last five glow boxes are the flare and the bolts around Flo when a cable gets him
  const zaps = new THREE.InstancedMesh(BOX, MAT.zap, sparks.length * 3 + 5), bitMesh = new THREE.InstancedMesh(BOX, MAT.bit, NB);
  const post = [-0.5, 0.5].flatMap(x => [-0.5, 0.5].map(z => [x, 0.55, z, 0.14, 1.1, 0.14, 0x6e4a26]));
  const crateGeo = boxesGeo([[0, 0.55, 0, 1, 1, 1, 0x9a6b3a], [0, 0.07, 0, 1.1, 0.14, 1.1, 0x6e4a26], [0, 1.03, 0, 1.1, 0.14, 1.1, 0x6e4a26], ...post, [0, 0.55, 0.51, 0.56, 0.3, 0.02, 0x024892], [0, 0.63, 0.525, 0.2, 0.03, 0.02, 0xED721A]]);
  const crateMesh = new THREE.InstancedMesh(crateGeo, MAT.tray, crates.length);
  for (const im of [zaps, bitMesh, crateMesh]) { im.frustumCulled = false; scene.add(im); }
  for (let i = 0; i < NB; i++) bitMesh.setColorAt(i, tc.set(0xffffff));
  let nb = 0, fresh = true;   // fresh = everything that moves is to be placed on the next frame, wherever it is
  function emit(x, y, z, vx, vy, vz, life, sx, sy, hex, g = 16) {   // g = how hard it falls (smoke rises)
    nb = (nb + 1) % NB;
    Object.assign(bits[nb], { x, y, z, vx, vy, vz, life, sx, sy, g });
    bitMesh.setColorAt(nb, tc.set(hex)); bitMesh.instanceColor.needsUpdate = true;
  }
  const rnd = k => (Math.random() - 0.5) * k;

  // The runaway drum. state: 'wait' = chocked on its gantry, 'drop' = falling off it, 'roll' = after Flo, 'stuck' = jammed under the barrier.
  // x, z = where it is; y = its underside; v = its speed down the road; rot = how far it has turned; shake = time left of the thump that the camera shows; free = it has flattened him and is running away down the road.
  // roadAt(z) = [centre, height, on a real piece] of the road at z, bridged straight across the gaps: the drum flies over those.
  // (the answer is always the same array, filled in afresh: it is asked for every frame)
  const RA = [0, 0, true], ra = (x, y, on) => { RA[0] = x; RA[1] = y; RA[2] = on; return RA; };
  const roadAt = z => {
    for (let i = 0; i < chaseRoad.length; i++) {
      const a = chaseRoad[i], b = chaseRoad[i + 1];
      if (z >= a.minZ || !b) { const zz = Math.max(a.minZ, Math.min(a.maxZ, z)), x = a.cxAt(zz); return ra(x, a.topAt(x, zz), true); }
      if (z > b.maxZ) { const f = (a.minZ - z) / (a.minZ - b.maxZ), x0 = a.cxAt(a.minZ), x1 = b.cxAt(b.maxZ), y0 = a.topAt(x0, a.minZ); return ra(x0 + (x1 - x0) * f, y0 + (b.topAt(x1, b.maxZ) - y0) * f, false); }
    }
  };
  const drumMesh = new THREE.Mesh(drumGeo(), MAT.tray), drumShadow = new THREE.Mesh(new THREE.PlaneGeometry(3.7, 2.4), MAT.dark);
  drumShadow.rotation.x = -Math.PI / 2;
  for (const m of [drumMesh, drumShadow]) { m.frustumCulled = false; scene.add(m); }
  const dust = (n, x, y, z) => { for (let i = 0; i < n; i++) emit(x + rnd(3.4), y + 0.1 + Math.random() * 0.4, z + rnd(1.4), rnd(6), 1 + Math.random() * 3.5, rnd(4) - 2, 0.5 + Math.random() * 0.4, 0.22, 0.22, i % 2 ? 0x8a877c : 0x6b6a60, 7); };
  const drum = {
    R: DRUM_R, hw: DRUM_HW, spawn: checkpoints[checkpoints.length - 1].spawn, trigZ: gz - 11, stopZ: bz + Math.sqrt(DRUM_R * DRUM_R - (2.55 - DRUM_R) ** 2) + 0.05, camStop: finish.z - 5,
    // Flo is far enough down the road: the chocks go and it comes off the gantry
    go() {
      if (drum.state !== 'wait') return;
      Object.assign(drum, { state: 'drop', v: 1.5, vy: 0 });
      for (let k = 0; k < 10; k++) emit(gx + rnd(3), gy + 0.2, gz + rnd(1.4), rnd(5), 2 + Math.random() * 4, rnd(5), 0.8, 0.5, 0.12, k % 2 ? 0x9a6b3a : 0x6e4a26);
    },
    reset() { Object.assign(drum, { state: 'wait', x: gx, y: gy, z: gz, v: 0, vy: 0, rot: 0, shake: 0, free: false }); },
    // it has caught him at x, y, z: a thump and a puff of dust, and from here it runs on down the road at full speed, out of the picture under the camera
    squash(x, y, z) { drum.free = true; drum.shake = 0.4; dust(12, x, y, z); },
    step(dt, pz, px) {
      const d = drum;
      d.shake = Math.max(0, d.shake - dt);
      if (d.state === 'drop') {
        d.vy -= 26 * dt; d.y += d.vy * dt; d.z -= d.v * dt; d.rot -= d.v * dt / DRUM_R;
        const [x, y] = roadAt(d.z);
        if (d.y <= y) { Object.assign(d, { state: 'roll', x, y, shake: 0.4 }); dust(16, x, y, d.z); hear('thump', d.z); }
      } else if (d.state === 'roll') {
        const want = d.free ? DRUM_MAX : Math.max(DRUM_MIN, Math.min(DRUM_MAX, DRUM_V + (d.z - pz - DRUM_GAP) * 0.35)), acc = (d.free ? 9 : 4) * dt;
        d.v += Math.max(-acc, Math.min(acc, want - d.v)); d.z -= d.v * dt; d.rot -= d.v * dt / DRUM_R;
        const [x, y, on] = roadAt(d.z), tx = Math.max(x - 0.5, Math.min(x + 0.5, px));   // it leans a little towards the side of the road he is on
        d.y = y; d.x += Math.max(-2.5 * dt, Math.min(2.5 * dt, tx - d.x));
        // any crate he left standing goes to splinters; the nuts inside stay where they were, for another go
        for (const s of crates) if (s.chase && !s.gone && d.z - 1.3 < s.cz) {
          s.gone = true; for (const p of s.picks) if (!p.got) p.box = null;
          hear('smash', s.cz);
          for (let k = 0; k < 10; k++) emit(s.cx + rnd(0.8), s.base + 0.2 + Math.random() * 0.8, s.cz + rnd(0.8), rnd(8), 2 + Math.random() * 5, -2 - Math.random() * 6, 0.8, 0.5, 0.1, k % 2 ? 0x9a6b3a : 0x6e4a26);
        }
        if (d.z <= d.stopZ) { Object.assign(d, { state: 'stuck', z: d.stopZ, v: 0, shake: 0.5 }); dust(22, d.x, y, d.z - 1); hear('jam', d.z); }
        else if (on && d.v > 2 && Math.abs(pz - d.z) < 45 && Math.random() < dt * 14) emit(d.x + rnd(3.2), y + 0.1, d.z + 0.6, rnd(1.5), 0.6 + Math.random() * 1.5, 1 + Math.random() * 2, 0.5, 0.18, 0.18, 0x8a877c, 5);
      }
    },
  };
  drum.reset();

  const CONFETTI = [0xED721A, 0x024892, 0xC0D1E4, 0xffffff, 0x005CA9];
  return {
    solids, pickups, traps, tips, checkpoints, starts, sparks, crates, drum, lit: null, shock: null, smoke: null, count, spawn: { x: 0, y: 0, z: 2 }, finish, total: 5,
    listen(f) { hear = f; },
    // Small effects, all from the pool of bits.
    // puff = dust kicked up from under his feet: n bits, v = how hard, hex = their colour if not dust
    puff(x, y, z, n, v = 1, hex) {
      for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, s = (1.2 + Math.random() * 1.6) * v; emit(x + Math.cos(a) * 0.25, y + 0.06, z + Math.sin(a) * 0.25, Math.cos(a) * s, 0.5 + Math.random() * 0.9, Math.sin(a) * s, 0.28 + Math.random() * 0.2, 0.13, 0.13, hex || (i % 2 ? 0xb9b39c : 0x8a877c), 3); }
    },
    // a pick-up taken: bright specks fly off it (a shower of them for the gold clamp)
    sparkle(p) {
      const n = p.kind === 2 ? 24 : 5, hex = [0xffffff, 0xc0d1e4, 0xffe27a][p.kind];
      for (let i = 0; i < n; i++) emit(p.x, p.y, p.z, rnd(4), 1 + Math.random() * 3, rnd(4), 0.3 + Math.random() * 0.25, 0.07, 0.07, i % 3 ? hex : 0xffffff, 9);
    },
    // a checkpoint reached: its two posts throw up orange sparks
    cheer(c) {
      for (const sx of [-3.2, 3.2]) for (let i = 0; i < 10; i++) emit(c.spawn.x + sx + rnd(0.3), c.spawn.y + 1, c.z, rnd(1.6), 3 + Math.random() * 3.5, rnd(1.6), 0.6 + Math.random() * 0.4, 0.09, 0.09, i % 3 ? 0xED721A : 0xffffff, 7);
    },
    // the finish: confetti in the Armaflo colours comes down round him
    confetti(x, y, z, n) {
      for (let i = 0; i < n; i++) emit(x + rnd(8), y + 3.2 + Math.random() * 2.2, z + rnd(6), rnd(1.5), -0.4 - Math.random(), rnd(1.5), 1.5 + Math.random() * 0.8, 0.17, 0.1, CONFETTI[Math.random() * CONFETTI.length | 0], 2.4);
    },
    sections: [
      { name: 'Depot gate', z0: 2, z1 },
      { name: 'Tray run', z0: z1, z1: z2, hint: 'Steer against the tilt. Rusty tray drops away.' },
      { name: 'Trapeze canopy', z0: z2, z1: z3, hint: 'Hold {grab}: Flo leaps for the bar when it glows. Let go to fly off.', wide: true },
      { name: 'Basket bridges', z0: z3, z1: z4, hint: 'Jump over sparking cables.', wide: true },
      { name: 'Drum chase', z0: z4, z1: finish.z, hint: 'That cable drum does not look safe…' },
    ],
    // Flo's spin smashes a crate: the planks fly, and the fixings inside jump out and are his. Returns how many [nuts, washers] that was.
    smash(s) {
      const got = [0, 0];
      s.gone = true;
      s.picks.forEach((p, k) => { p.got = true; p.pop = -0.5 - 0.3 * k; got[p.kind]++; });
      for (let k = 0; k < 12; k++) emit(s.cx + rnd(0.8), s.base + 0.2 + Math.random() * 0.8, s.cz + rnd(0.8), rnd(8), 2 + Math.random() * 5, rnd(8), 0.8, 0.5, 0.1, k % 2 ? 0x9a6b3a : 0x6e4a26);
      this.puff(s.cx, s.base + 0.3, s.cz, 7, 1.3);
      return got;
    },
    // game time: rocking trays rock, rusty ones count down and fall, trapezes swing, cables spark. pz = where Flo is: only the cables near him throw sparks.
    step(t, dt, pz, px) {
      drum.step(dt, pz, px);
      if (gold && !gold.got && Math.abs(pz - gold.z) < 30 && Math.random() < dt * 8) emit(gold.x + rnd(0.9), gold.y + rnd(0.9), gold.z + rnd(0.9), rnd(0.5), 0.5 + Math.random(), rnd(0.5), 0.5, 0.07, 0.07, 0xffe27a, 1);
      for (const s of sparks) {
        if (s.kind) { const ph = (t + s.off) % ZAP_PER; s.live = ph < ZAP_ON; s.warn = ph > ZAP_PER - ZAP_WARN; }
        if (s.live && Math.abs(pz - s.z) < 45 && Math.random() < dt * (s.kind ? 45 : 24)) {
          const tip = s.kind || Math.random() < 0.4 ? 0 : Math.random() < 0.5 ? -1 : 1;   // a cable on the deck sparks mostly from its two tips
          emit(tip ? s.x + tip * s.hw : s.x + rnd(s.w), s.y + (s.kind ? 0.5 + Math.random() * 3 : tip ? 1.15 : 0.4), s.z, rnd(4), 1 + Math.random() * 3, rnd(4), 0.25 + Math.random() * 0.3, 0.07, 0.07, 0xfff0a0);
        }
      }
      // shock and smoke are set by the game: where Flo is while a cable has him, and while he stands there charred afterwards
      const sh = this.shock, sm = this.smoke;
      if (sh) for (let k = 0; k < 3; k++) emit(sh.x, sh.y + 0.5 + Math.random() * 1.2, sh.z, rnd(11), 2 + rnd(11), rnd(11), 0.25 + Math.random() * 0.35, 0.09, 0.09, k ? 0xfff0a0 : 0xffffff);
      if (sm && Math.random() < dt * 40) emit(sm.x + rnd(0.5), sm.y + 1.2 + Math.random() * 0.7, sm.z + rnd(0.5), rnd(0.6), 0.8 + Math.random(), rnd(0.6), 0.7, 0.22, 0.22, 0x3a3a3a, -2);
      for (const b of bits) if (b.life > 0) { b.life -= dt; b.vy -= b.g * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; }
      for (const s of traps) {
        const was = s.snapped;
        s.step(dt);
        if (s.snapped && !was) { hear('snap', s.pz); for (let k = 0; k < 9; k++) emit(s.px + 0.75 + rnd(0.2), s.py - 0.7 + rnd(0.3), s.pz, rnd(3), Math.random() * 2.5, rnd(3), 0.55, 0.07, 0.07, RUST[k % 2]); }
        else if (s.touch >= 0 && !s.snapped && Math.random() < dt * 16) emit(s.px + rnd(2), s.by - 0.1, s.bz, rnd(0.6), -0.3, rnd(0.6), 0.5, 0.06, 0.06, RUST[0]);
      }
      for (const s of moving) {
        if (s.rock) s.rb = s.rock * Math.sin(t * 1.5);
        else if (s.touch >= 0) {
          s.touch += dt;
          const fz = s.maxZ - Math.random() * s.len, fx = s.cxAt(fz) + rnd(s.hw * 2);
          if (s.touch > FALL_AFTER) {
            if (!s.gone) { hear('drop', s.maxZ); for (let k = 0; k < 6; k++) emit(s.cxAt(fz) + rnd(s.hw * 2), s.topAt(fx, fz), s.maxZ - Math.random() * s.len, rnd(2), 1 + Math.random() * 1.5, rnd(2), 0.45, 0.1, 0.1, RUST[k % 2], 6); }
            s.gone = true; s.fallV += 26 * dt; s.drop -= s.fallV * dt;
          } else if (Math.random() < dt * 40) emit(fx, s.topAt(fx, fz) - 0.15, fz, rnd(0.8), -0.4, rnd(0.8), 0.5, 0.07, 0.07, RUST[0]);
        }
      }
    },
    // put back what fell; with all = true, the pick-ups as well
    // the chase as it was before the drum came down: the drum on its gantry and every crate back that still has nuts in it or never had any
    resetChase() {
      drum.reset();
      for (const s of crates) if (s.chase) { s.gone = s.picks.length > 0 && s.picks.every(p => p.got); for (const p of s.picks) if (!p.got) p.box = s; }
    },
    reset(all) {
      for (const s of moving) { s.touch = -1; s.gone = false; s.drop = s.fallV = 0; }
      for (const s of traps) s.reset();
      if (all) { for (const p of pickups) { p.got = p.hid = false; p.pop = 0; if (p.home) p.box = p.home; } for (const p of tips) p.on = false; for (const s of crates) s.gone = false; drum.reset(); fresh = true; }
    },
    // Drawing. view = which way the camera faces: -1 down the course, 1 back up it (the chase), 0 while it swings round.
    update(t, pz, dt, view = 0) {
      // Nothing shows through the haze beyond about 170 m and nothing behind the camera shows at all, so only the stretch from just behind it (it sits up to 12.5 m from Flo) to AHEAD is drawn.
      // Pick-ups and trapezes outside that stretch are left as they were (all = the first frame, or the first after a restart: everything is placed once).
      const AHEAD = 200, BEHIND = 16, lo = view > 0 ? pz - BEHIND : pz - AHEAD, hi = view < 0 ? pz + BEHIND : pz + AHEAD, all = fresh;
      fresh = false;
      far.position.z = pz; flies.position.y = Math.sin(t * 0.7) * 0.35;
      // the drum rattles on its gantry as he comes near
      const d = drum, at = roadAt(d.z);
      drumMesh.position.set(d.x, d.y + DRUM_R, d.z); drumMesh.rotation.set(d.rot, 0, d.state === 'wait' && Math.abs(pz - d.z) < 18 ? Math.sin(t * 47) * 0.012 : 0);
      drumShadow.visible = d.state !== 'wait' && at[2]; drumShadow.position.set(d.x, at[1] + 0.05, d.z);
      for (const s of trays) s.mesh.visible = s.maxZ >= lo && s.minZ <= hi;
      for (const m of chunks) m.visible = m.userData.z1 >= lo && m.userData.z0 <= hi;
      for (const s of moving) {
        s.mesh.visible = s.mesh.visible && s.drop > -45;
        let b = 0, dy = s.drop;
        if (s.rock) b = s.rb;
        else if (s.gone) b = s.dir * Math.min(0.5, -s.drop * 0.07);
        else if (s.touch >= 0) { const a = 0.04 + 0.06 * s.touch / FALL_AFTER; b = Math.sin(t * 75) * a; dy = Math.sin(t * 97) * a * 0.5; }
        else if (pz - s.maxZ < 7 && pz > s.minZ) b = Math.sin(t * 60 + s.maxZ) * 0.018;
        shear(s.mesh, b, s.x0, dy);
      }
      traps.forEach((s, i) => {
        if (!all && (s.pz < lo || s.pz > hi)) return;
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
        if (!all && (p.z < lo || p.z > hi)) continue;
        let k = 1, y = p.y + Math.sin(t * 2.4 + p.z) * 0.07;
        if (p.got) {
          if (p.hid) continue;
          p.pop += dt * 4; k = Math.max(1e-4, 1 - p.pop); y += p.pop * 1.3; p.hid = p.pop >= 1;
        } else if (p.box) k = 1e-4;   // still inside its crate
        dummy.position.set(p.x, y, p.z); dummy.rotation.y = t * (p.kind === 2 ? 2 : 3) + p.z * 0.7; dummy.scale.setScalar(k); dummy.updateMatrix();
        pm[p.kind].setMatrixAt(p.i, dummy.matrix);
      }
      for (const im of pm) im.instanceMatrix.needsUpdate = true;
      // sparking cables: bright and flickering when live, a dim blink when a hanging one is about to come on
      sparks.forEach((s, i) => {
        const k = s.live ? 0.55 + 0.45 * Math.random() : s.warn && Math.sin(t * 40) > 0 ? 0.3 : 0, yc = s.kind ? s.y + 2.4 : s.y + 0.33, dim = s.kind ? 0.45 * k : k;   // the sheet between hanging cables is dimmer, so the cables and arcs show through it
        zd.position.set(s.x, yc, s.z); zd.rotation.set(0, 0, 0); zd.scale.set(k ? s.w + 0.3 : 1e-4, s.kind ? 4 : 0.45, s.kind ? 0.1 : 0.3); zd.updateMatrix();
        zaps.setMatrixAt(i * 3, zd.matrix); zaps.setColorAt(i * 3, tc.setRGB(0.35 * dim, 0.6 * dim, dim));
        for (let j = 1; j < 3; j++) {
          const f = 0.22 + Math.random() * 0.2;
          if (s.kind) { zd.position.set(s.x, s.y + 0.6 + Math.random() * 3.4, s.z); zd.rotation.set(0, 0, rnd(1.2)); zd.scale.set(s.live ? s.w * (0.5 + 0.5 * Math.random()) : 1e-4, 0.07, 0.07); }
          else { zd.position.set(s.x + (j * 2 - 3) * s.hw, s.y + 1.15, s.z); zd.scale.set(f, f, f); }
          zd.updateMatrix();
          zaps.setMatrixAt(i * 3 + j, zd.matrix); zaps.setColorAt(i * 3 + j, tc.setRGB(1, 1, 1));
        }
      });
      // the shock: a flare around Flo and four bolts that jump about
      for (let j = 0, sh = this.shock; j < 5; j++) {
        const l = j ? 0.5 + Math.random() * 1.1 : 1 + Math.random() * 0.9;
        if (sh) { zd.position.set(sh.x + (j ? rnd(1.1) : 0), sh.y + (j ? 0.3 + Math.random() * 1.7 : 1.1), sh.z + (j ? rnd(0.8) : 0)); zd.rotation.set(rnd(6), rnd(6), rnd(6)); zd.scale.set(l, j ? 0.1 : l, j ? 0.1 : l); }
        else zd.scale.setScalar(1e-4);
        zd.updateMatrix(); zaps.setMatrixAt(sparks.length * 3 + j, zd.matrix); zaps.setColorAt(sparks.length * 3 + j, j ? tc.setRGB(1, 1, 1) : tc.setRGB(0.1, 0.22, 0.5));
      }
      zaps.instanceMatrix.needsUpdate = true; if (zaps.instanceColor) zaps.instanceColor.needsUpdate = true;
      // bits: only the ones in the air are moved; one that has just died is shrunk to nothing once and then left alone
      let moved = false;
      for (let i = 0; i < NB; i++) {
        const b = bits[i], live = b.life > 0;
        if (!live && !b.shown) continue;
        const k = live ? Math.min(1, b.life * 5) : 0;
        b.shown = live; moved = true;
        zd.position.set(b.x || 0, b.y || 0, b.z || 0); zd.rotation.set(b.life * 9, b.life * 7, 0); zd.scale.set(k * b.sx || 1e-4, k * b.sy || 1e-4, k * b.sy || 1e-4); zd.updateMatrix();
        bitMesh.setMatrixAt(i, zd.matrix);
      }
      if (moved) bitMesh.instanceMatrix.needsUpdate = true;
      crates.forEach((s, i) => { zd.position.set(s.cx, s.base, s.cz); zd.rotation.set(0, 0, 0); zd.scale.setScalar(s.gone ? 1e-4 : 1); zd.updateMatrix(); crateMesh.setMatrixAt(i, zd.matrix); });
      crateMesh.instanceMatrix.needsUpdate = true;
    },
  };
}
