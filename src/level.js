// The course: platforms Flo can stand on (solids) and the jungle around them.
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
};
const BOX = new THREE.BoxGeometry(1, 1, 1), ICO = new THREE.IcosahedronGeometry(1, 1);
const CYL = new THREE.CylinderGeometry(0.6, 1, 1, 7), CONE = new THREE.ConeGeometry(1, 1, 5);

function box(parent, m, x, y, z, sx, sy, sz) {
  const b = new THREE.Mesh(BOX, m);
  b.position.set(x, y, z); b.scale.set(sx, sy, sz); parent.add(b);
  return b;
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

// Stage 1 test track. x = centre, y = top, z = near edge, len runs into the screen (-z), w = width, t = thickness.
const TEST_TRACK = [
  { x: 0, y: 0, z: 6, len: 20, w: 7 },
  { x: 0, y: 0, z: -16.5, len: 12, w: 5 },
  { x: 0, y: 0, z: -31.5, len: 8, w: 4 },
  { x: 0, y: 0.9, z: -39.5, len: 5, w: 4, t: 1.5 },
  { x: 0, y: 1.8, z: -44.5, len: 8, w: 4, t: 2.4 },
  { x: -3, y: 1.0, z: -55.5, len: 8, w: 3.5 },
  { x: 3, y: 1.0, z: -66, len: 8, w: 3.5 },
  { x: 0, y: 1.0, z: -77, len: 14, w: 1.4, t: 0.35, steel: true },
  { x: 0, y: 3.3, z: -91, len: 8, w: 5, t: 3.0 },
  { x: -1.5, y: 2.6, z: -102, len: 4.5, w: 3, t: 0.5, steel: true },
  { x: 1.5, y: 1.8, z: -109.5, len: 4.5, w: 3, t: 0.5, steel: true },
  { x: 0, y: 1.0, z: -117, len: 12, w: 7 },
];

export function buildLevel(scene) {
  const r = rng(7), solids = [], g = new THREE.Group(), DEEP = -20;
  scene.add(g);

  TEST_TRACK.forEach((s, i) => {
    const t = s.t || 0.8, zc = s.z - s.len / 2, under = s.y - t;
    box(g, s.steel ? MAT.steel : MAT.slab[i % 2], s.x, s.y - t / 2, zc, s.w, t, s.len);
    solids.push({ minX: s.x - s.w / 2, maxX: s.x + s.w / 2, minZ: s.z - s.len, maxZ: s.z, top: s.y, bottom: under, spawnZ: s.z - Math.min(1.2, s.len / 2) });
    if (i < TEST_TRACK.length - 1) box(g, MAT.stripe, s.x, s.y + 0.011, s.z - s.len + 0.2, s.w, 0.02, 0.4);
    if (s.steel) {
      box(g, MAT.rust, s.x, (under + DEEP) / 2, zc, 0.3, under - DEEP, 0.3);
    } else {
      for (let k = 0; k < Math.round(s.len * s.w / 14); k++) {
        const side = r() < 0.5 ? -1 : 1, mw = 0.5 + r() * 1.1, ml = 0.8 + r() * 2;
        box(g, MAT.moss, s.x + side * (s.w / 2 - mw / 2 + 0.04), s.y + 0.015, s.z - ml / 2 - r() * (s.len - ml), mw, 0.05, ml);
      }
      for (let k = 0; k < s.len / 2.5; k++) {
        const tuft = new THREE.Mesh(CONE, MAT.moss), side = r() < 0.5 ? -1 : 1;
        tuft.position.set(s.x + side * (s.w / 2 - 0.12), s.y + 0.18, s.z - r() * s.len); tuft.scale.set(0.11, 0.4, 0.11); g.add(tuft);
      }
      const cols = s.len > 9 ? [zc - s.len / 4, zc + s.len / 4] : [zc];
      for (const cz of cols) box(g, MAT.col, s.x, (under + DEEP) / 2, cz, 1.1, under - DEEP, 1.1);
    }
  });

  // finish arch on the last slab
  const F = TEST_TRACK[TEST_TRACK.length - 1], fz = F.z - 7, fy = F.y;
  for (const sx of [-2.7, 2.7]) box(g, MAT.steel, sx, fy + 1.7, fz, 0.22, 3.4, 0.22);
  box(g, MAT.steel, 0, fy + 3.4, fz, 5.9, 0.24, 0.3);
  for (const sx of [-1.5, 1.5]) box(g, MAT.steel, sx, fy + 3.24, fz, 0.04, 0.2, 0.04);
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.9), new THREE.MeshBasicMaterial({ map: bannerTexture('Finish'), side: THREE.DoubleSide }));
  banner.position.set(0, fy + 2.7, fz); g.add(banner);

  // jungle floor far below, with a carpet of treetops
  const blob = (x, y, z, s) => {
    const m = new THREE.Mesh(ICO, MAT.leaf[r() * MAT.leaf.length | 0]);
    m.position.set(x, y, z); m.scale.set(s * (0.85 + r() * 0.3), s * (0.6 + r() * 0.3), s * (0.85 + r() * 0.3));
    m.rotation.set(r() * 3, r() * 3, r() * 3); g.add(m);
  };
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), MAT.floor);
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, DEEP, -60); g.add(floor);
  for (let i = 0; i < 90; i++) blob((r() - 0.5) * 80, DEEP + r() * 7, 25 - r() * 190, 3.5 + r() * 4);

  // trees either side
  for (let i = 0; i < 44; i++) {
    const side = i % 2 ? 1 : -1, x = side * (10.5 + r() * 22), z = 18 - r() * 175, top = 2 + r() * 11, h = top - DEEP;
    const tr = new THREE.Mesh(CYL, MAT.trunk);
    tr.position.set(x, top - h / 2, z); tr.scale.set(0.9, h, 0.9); g.add(tr);
    for (let k = 0; k < 3; k++) blob(x + (r() - 0.5) * 3, top + r() * 2.5, z + (r() - 0.5) * 3, 2.2 + r() * 1.8);
  }

  // ruined pillars with vines
  for (let i = 0; i < 16; i++) {
    const side = i % 2 ? 1 : -1, x = side * (6.3 + r() * 5), z = 8 - i * 9.5 - r() * 5, top = 1.5 + r() * 9, h = top - DEEP, m = MAT.ruin[i % 2];
    box(g, m, x, top - h / 2, z, 1.6, h, 1.6);
    box(g, m, x + (r() - 0.5) * 0.5, top + 0.25, z, 1.1, 0.9, 1.2).rotation.set(r() * 0.5, r(), r() * 0.5);
    box(g, MAT.rust, x + 0.4, top + 0.9, z + 0.3, 0.06, 1.2, 0.06).rotation.z = (r() - 0.5) * 0.8;
    for (let k = 0; k < 2; k++) { const vl = 2 + r() * 5; box(g, MAT.vine, x - 0.6 + r() * 1.2, top - vl / 2 + 0.2, z + 0.83, 0.14, vl, 0.06); }
    blob(x, top + 0.3, z - 0.3, 0.9 + r() * 0.5);
  }
  g.traverse(o => { o.matrixAutoUpdate = false; o.updateMatrix(); });

  // far skyline and sun: these follow Flo so they always sit on the horizon
  const far = new THREE.Group();
  scene.add(far);
  for (let i = 0; i < 12; i++) { const h = 20 + r() * 60, w = 10 + r() * 14; box(far, MAT.haze, -170 + i * 31 + r() * 12, DEEP + h / 2, -235 - r() * 20, w, h, 10); }
  const sun = new THREE.Mesh(new THREE.CircleGeometry(15, 32), MAT.sun);
  sun.position.set(46, 44, -275); far.add(sun);

  // drifting pollen / fireflies
  const n = 320, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { pos[i * 3] = (r() - 0.5) * 30; pos[i * 3 + 1] = -3 + r() * 11; pos[i * 3 + 2] = 12 - r() * 160; }
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const flies = new THREE.Points(fg, new THREE.PointsMaterial({ color: 0xffe9a8, size: 0.11, transparent: true, opacity: 0.85, depthWrite: false }));
  scene.add(flies);

  return {
    solids, spawn: { x: 0, y: 0, z: 2 }, finish: { z: fz, y: fy },
    update(t, pz) { far.position.z = pz; flies.position.y = Math.sin(t * 0.7) * 0.35; },
  };
}
