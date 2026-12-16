// Flo the fox: model built from simple shapes, plus his animation.
import * as THREE from 'three';

const C = { orange: 0xe8782a, cream: 0xfff3e2, white: 0xffffff, dark: 0x33211a, blue: 0x024892, khaki: 0x6b5a3c, boot: 0x3b2b20, green: 0x2e6b3a, amber: 0xf2b84b, strap: 0x2c2a28 };
const M = {};
for (const k in C) M[k] = new THREE.MeshLambertMaterial({ color: C[k] });

const sph = (r, w = 16, h = 12) => new THREE.SphereGeometry(r, w, h);
const cone = (r, h) => new THREE.ConeGeometry(r, h, 10);
function add(parent, geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.scale.set(sx, sy, sz); parent.add(m);
  return m;
}

export function logoTexture(src) {
  const W = 384, H = 128, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d'), tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  g.fillStyle = '#ED721A'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff'; g.font = '600 62px Inter, Arial, Helvetica, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('ARMAFLO', W / 2, 68, 330);
  if (src) {
    const im = new Image();
    im.onload = () => {
      const k = Math.min(W / im.width, H / im.height), w = im.width * k, h = im.height * k;
      g.fillStyle = '#ED721A'; g.fillRect(0, 0, W, H);
      g.drawImage(im, (W - w) / 2, (H - h) / 2, w, h); tex.needsUpdate = true;
    };
    im.src = src;
  }
  return tex;
}

// Bones for the electric shock: white shapes that show through his body in the x-ray flashes. Each one sits in the part it belongs to, so it follows his pose.
const BONE = new THREE.MeshBasicMaterial({ color: 0xf2fbff, depthTest: false, fog: false }), SOCKET = new THREE.MeshBasicMaterial({ color: 0x000421, depthTest: false, fog: false });
const CUBE = new THREE.BoxGeometry(1, 1, 1);
// How Flo looks while a live cable has him: 0 = himself, 1 = x-ray (dark, with his bones showing), 2 = white-hot, 3 = charred (soot black; his eyes stay as they are). [colour, glow] for each.
const LOOK = [null, [0x0a1c44, 0x040c26], [0xffffff, 0xbfe8ff], [0x1c1b1a, 0x000000]];
export function shockFlo(f, mode) {
  if (f.mode === mode) return;
  f.mode = mode;
  for (const k in M) {
    const own = !mode || (mode === 3 && (k === 'white' || k === 'green'));
    M[k].color.set(own ? C[k] : LOOK[mode][0]); M[k].emissive.set(own ? 0 : LOOK[mode][1]);
  }
  f.logoMat.color.set(mode ? LOOK[mode][0] : 0xffffff); f.logoMat.emissive.set(mode ? LOOK[mode][1] : 0);
  for (const b of f.bones) b.visible = mode === 1;
}

// Flo faces +Z. root sits at his feet; body pivots at his middle.
export function createFlo(logoSrc) {
  const root = new THREE.Group(), body = new THREE.Group();
  body.position.y = 0.75; root.add(body);

  add(body, sph(0.27), M.khaki, 0, -0.2, 0, 1, 0.62, 0.86);          // shorts
  add(body, sph(0.3, 20, 14), M.blue, 0, 0.03, 0, 1, 1.08, 0.86);    // tee
  const logoMat = new THREE.MeshLambertMaterial({ map: logoTexture(logoSrc) });
  const logoGeo = new THREE.CylinderGeometry(0.304, 0.304, 0.13, 12, 1, true, -0.62, 1.24);
  const chest = add(body, logoGeo, logoMat, 0, 0.09, 0, 1, 1, 0.86);
  const back = add(body, logoGeo, logoMat, 0, 0.09, 0, 1, 1, 0.86);
  back.rotation.y = Math.PI; chest.renderOrder = back.renderOrder = 1;

  const head = new THREE.Group();
  head.position.set(0, 0.6, 0.02); body.add(head);
  add(head, sph(0.36, 22, 16), M.orange, 0, 0, 0, 1.08, 0.95, 1);
  add(head, sph(0.3), M.cream, 0, -0.15, 0.08, 1.18, 0.62, 0.95);    // white lower face
  add(head, sph(0.15), M.cream, 0, -0.1, 0.33, 1.1, 0.8, 1.2);       // muzzle
  add(head, sph(0.052, 10, 8), M.strap, 0, -0.06, 0.51);             // nose
  const eyes = [];
  for (const s of [1, -1]) {
    const tuft = add(head, cone(0.11, 0.26), M.cream, s * 0.37, -0.17, 0.04);
    tuft.rotation.z = -s * (Math.PI / 2 + 0.35);
    const eye = new THREE.Group();
    eye.position.set(s * 0.135, 0.05, 0.3); head.add(eye); eyes.push(eye);
    add(eye, sph(0.09), M.white, 0, 0, 0, 1, 1.25, 0.6);
    add(eye, sph(0.05, 12, 8), M.green, 0, 0, 0.045, 1, 1, 0.5);
    add(eye, sph(0.026, 10, 8), M.strap, 0, 0, 0.066, 1, 1, 0.5);
    const ear = new THREE.Group();
    ear.position.set(s * 0.21, 0.27, -0.02); ear.rotation.z = -s * 0.28; ear.scale.z = 0.6; head.add(ear);
    add(ear, cone(0.13, 0.4), M.orange, 0, 0.18, 0);
    add(ear, cone(0.073, 0.215), M.dark, 0, 0.286, 0);
    add(ear, cone(0.075, 0.24), M.cream, 0, 0.14, 0.06);
    // goggles pushed up on the forehead
    const gg = new THREE.Group();
    gg.position.set(s * 0.123, 0.273, 0.239); gg.rotation.set(0.72, 0, -s * 0.3); head.add(gg);
    add(gg, new THREE.CylinderGeometry(0.09, 0.09, 0.06, 16), M.strap);
    add(gg, new THREE.CylinderGeometry(0.066, 0.066, 0.075, 16), M.amber);
  }
  const strap = add(head, new THREE.TorusGeometry(0.325, 0.028, 6, 28), M.strap, 0, 0.165, -0.05, 1.1, 1, 1);
  strap.rotation.x = Math.PI / 2 - 0.27;

  const limb = (x, y, upper, lowerMat, len, r, endGeo, endMat, ez, esz) => {
    const g = new THREE.Group();
    g.position.set(x, y, 0); body.add(g);
    if (upper) add(g, sph(0.115), M.blue, 0, -0.02, 0);
    add(g, new THREE.CapsuleGeometry(r, len, 4, 10), lowerMat, 0, -(len / 2 + r + 0.01), 0);
    add(g, endGeo, endMat, 0, -(len + r * 2 + 0.02), ez, 1, esz ? 0.75 : 1, esz || 1);
    return g;
  };
  const armA = limb(0.3, 0.2, true, M.orange, 0.24, 0.068, sph(0.092), M.dark, 0, 0);
  const armB = limb(-0.3, 0.2, true, M.orange, 0.24, 0.068, sph(0.092), M.dark, 0, 0);
  const legA = limb(0.14, -0.27, false, M.khaki, 0.18, 0.085, sph(0.12), M.boot, 0.05, 1.5);
  const legB = limb(-0.14, -0.27, false, M.khaki, 0.18, 0.085, sph(0.12), M.boot, 0.05, 1.5);

  const tail = new THREE.Group(), tail2 = new THREE.Group();
  tail.position.set(0, -0.2, -0.2); body.add(tail);
  add(tail, sph(0.12), M.orange, 0, 0, -0.08);
  tail2.position.set(0, 0.02, -0.2); tail.add(tail2);
  add(tail2, sph(0.18), M.orange, 0, 0.02, -0.12, 1, 1, 1.35);
  add(tail2, sph(0.12), M.cream, 0, 0.04, -0.33, 1, 1, 1.25);
  root.scale.setScalar(1.12);

  const bones = [];
  const bone = (parent, geo, x, y, z, sx = 1, sy = 1, sz = 1, m = BONE) => { const b = add(parent, geo, m, x, y, z, sx, sy, sz); b.visible = false; b.renderOrder = m === BONE ? 5 : 6; bones.push(b); };
  bone(body, CUBE, 0, 0.03, 0, 0.06, 0.56, 0.06);                                              // spine
  for (const y of [0.2, 0.09, -0.02]) bone(body, CUBE, 0, y, 0, 0.42 - Math.abs(y - 0.09), 0.045, 0.05);   // ribs
  bone(body, CUBE, 0, -0.22, 0, 0.3, 0.07, 0.06);                                              // hips
  bone(head, sph(0.25), 0, 0.02, 0, 1.05, 0.95, 1);                                            // skull
  bone(head, CUBE, 0, -0.1, 0.3, 0.14, 0.1, 0.24);                                             // snout
  for (const s of [1, -1]) bone(head, sph(0.075, 10, 8), s * 0.11, 0.04, 0.2, 1, 1, 0.5, SOCKET);
  for (const g of [armA, armB]) bone(g, CUBE, 0, -0.2, 0, 0.05, 0.3, 0.05);
  for (const g of [legA, legB]) bone(g, CUBE, 0, -0.17, 0, 0.06, 0.26, 0.06);
  bone(tail2, CUBE, 0, 0.02, -0.2, 0.05, 0.05, 0.4);

  return { root, body, head, eyes, armA, armB, legA, legB, tail, tail2, bones, logoMat, mode: 0, a: { phase: 0, lean: 0, bob: 0, head: 0 } };
}

const ease = t => t * t * (3 - 2 * t);

// s: { speed 0..1, grounded, vy, spin (-1 or 0..1), flip (-1 or 0..1), t, hang, swing (how fast the trapeze is turning), shock (1 = rigid in the current, 2 = charred) }
export function animateFlo(f, s, dt) {
  const a = f.a, k = 1 - Math.exp(-14 * dt);
  let legA = 0, legB = 0, legZ = 0, armA = 0, armB = 0, armZ = 0.14, armLen = 1, armY = 0.2, headX = 0, lean = 0, bob = 0, tailX = 0, tailY = Math.sin(s.t * 3) * 0.3;
  if (s.grounded) {
    if (s.speed > 0.05) {
      a.phase += dt * (7 + 9 * s.speed);
      const sw = Math.sin(a.phase);
      legA = sw * 0.95 * s.speed; legB = -legA; armA = -sw * 0.9 * s.speed; armB = -armA;
      lean = 0.2 * s.speed; bob = Math.abs(Math.cos(a.phase)) * 0.06 * s.speed;
      tailX = 0.1; tailY = sw * 0.35;
    } else {
      bob = Math.sin(s.t * 2.2) * 0.012; armZ = 0.15 + Math.sin(s.t * 2.2) * 0.03;
    }
  } else {
    const up = s.vy > 0;
    legA = up ? -0.7 : 0.25; legB = up ? 0.5 : -0.35;
    armA = armB = up ? -2.4 : -1.2; armZ = up ? 0.35 : 0.9;
    lean = up ? 0.1 : -0.08; tailX = up ? -0.45 : 0.55;
  }
  if (s.spin >= 0) { armZ = 1.45; armA = armB = 0; legA = 0.25; legB = -0.25; }
  if (s.hang) {   // hanging from a bar: arms up and stretched so his hands clear his head, head tipped forward, legs and tail trailing behind the swing
    const trail = Math.max(-0.6, Math.min(0.6, s.swing * 0.3));
    armA = armB = -Math.PI; armZ = 0.4; armLen = 1.65; armY = 0.37; headX = 0.3; legA = trail + 0.12; legB = trail - 0.12; lean = 0; tailX = trail; tailY *= 0.4;
  }
  // a live cable: arms and legs flung out like a star, tail straight up; then charred, he sags
  if (s.shock === 1) { armA = armB = legA = legB = lean = tailY = 0; armZ = 2.3; legZ = 0.5; headX = -0.25; tailX = -1.3; bob = 0; }
  else if (s.shock) { armA = armB = 0.15; armZ = 0.1; legA = legB = tailY = 0; lean = 0.12; headX = 0.3; tailX = 0.7; bob = 0; }
  const L = (o, p, v) => { o[p] += (v - o[p]) * k; };
  L(f.legA.rotation, 'x', legA); L(f.legB.rotation, 'x', legB); L(f.legA.rotation, 'z', legZ); L(f.legB.rotation, 'z', -legZ);
  L(f.armA.rotation, 'x', armA); L(f.armB.rotation, 'x', armB);
  L(f.armA.rotation, 'z', armZ); L(f.armB.rotation, 'z', -armZ);
  for (const arm of [f.armA, f.armB]) { L(arm.scale, 'y', armLen); L(arm.position, 'y', armY); }
  L(f.tail.rotation, 'x', tailX); L(f.tail.rotation, 'y', tailY); f.tail2.rotation.y = f.tail.rotation.y * 1.2;
  L(a, 'lean', lean); L(a, 'bob', bob); L(a, 'head', headX);
  f.body.position.y = 0.75 + a.bob;
  f.body.rotation.x = a.lean + (s.flip >= 0 ? ease(s.flip) * Math.PI * 2 : 0);
  f.body.rotation.y = s.spin >= 0 ? ease(s.spin) * Math.PI * 6 : 0;
  f.head.rotation.x = -a.lean * 0.6 + a.head;
  const blink = s.shock === 1 ? 1.5 : (s.t % (s.shock ? 0.45 : 3.4)) < 0.12 ? 0.12 : 1;   // wide-eyed in the current, blinking fast afterwards
  f.eyes[0].scale.y = f.eyes[1].scale.y = blink;
}
