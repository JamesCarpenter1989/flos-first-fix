// Flo's First Fix: game loop, player physics, pick-ups, HUD and camera.
import * as THREE from 'three';
import { createFlo, animateFlo, shockFlo } from './flo.js';
import { buildLevel, HANG } from './level.js';
import { createInput } from './input.js';
import { LOGO } from './logo.js';

const $ = id => document.getElementById(id);
const TEST = location.hash === '#test';
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;   // no flicker, shake or screen flash for people who have asked their device for less motion

if (LOGO) $('tab').innerHTML = '<img alt="Armaflo" src="' + LOGO + '">';
if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
addEventListener('pointerdown', e => { if (e.pointerType === 'touch') document.body.classList.add('touch'); }, true);

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: TEST });
} catch (e) {
  $('card').innerHTML = '<h1>Sorry</h1><p class="sub">This browser can’t show 3D graphics, so the game can’t run here.</p>';
  throw e;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

function skyTexture() {
  const c = document.createElement('canvas');
  c.width = 4; c.height = 256;
  const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#2c4844'); gr.addColorStop(0.2, '#7d7f58'); gr.addColorStop(0.34, '#e0a75e'); gr.addColorStop(0.42, '#b08550'); gr.addColorStop(1, '#b08550');
  g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const scene = new THREE.Scene();
scene.background = skyTexture();
scene.fog = new THREE.Fog(0xb08550, 28, 150);
scene.add(new THREE.HemisphereLight(0xffe6bf, 0x33402e, 2.3));
const sun = new THREE.DirectionalLight(0xffd8a0, 2.2);
sun.position.set(6, 12, 9); scene.add(sun);
const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 500);

const level = buildLevel(scene, LOGO), solids = level.solids, pickups = level.pickups;
const flo = createFlo(LOGO);
scene.add(flo.root);
const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.42, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
scene.add(shadow);
const input = createInput();

// ---- player ----
const SPEED = 8.2, ACC = 46, AIR = 26, GRAV = 26, JUMP = 9.5, JUMP2 = 9, STEP = 0.35, HEIGHT = 1.6, RW = 0.35, RS = 0.25, SLIDE = 11, LIVES = 3;
// trapezes: how close his hands must be to a bar to catch it (along the course, and up or down), the hop he gets for letting go, and how long before he can catch the same bar again
const CATCH_Z = 1.1, CATCH_Y = 1.0, HOP = 3, REGRAB = 0.45, PULL = 3.5, AIM = 0.8, WANT = 0.7, MIN_HANG = 0.3, CP_KEY = 'flo.checkpoint', BEST_KEY = 'flo.best';
const SMASH = 1.6;   // how close a crate's middle must be for a spin to smash it
const P = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, grounded: true, ground: null, coyote: 0, buffer: 0, jumps: 0, yaw: 0, spin: -1, spinCd: 0, flip: -1, dead: 0, won: 0, deaths: 0, t: 0, safe: level.spawn, hang: null, lock: null, lockT: 0, flung: false, oy: 0, oz: 0, tilt: 0, target: null, reach: false, want: 0, hangT: 0, grabWas: false, shock: 0, flat: false };
const G = { nuts: 0, washers: 0, clamp: 0, lives: LIVES, time: 0, sec: 0, paused: false, over: false, cp: null, rev: false, whole: true };   // the run so far; cp = the checkpoint reached; rev = the drum chase is on: the camera faces Flo and the stick is turned round to match; whole = the run has covered the whole level (not started from the test button)
const approach = (v, t, d) => v < t ? Math.min(v + d, t) : Math.max(v - d, t);
const inside = (s, x, z, pad) => !s.gone && z >= s.minZ - pad && z <= s.maxZ + pad && Math.abs(x - s.cxAt(z)) <= s.hw + pad;

// highest surface under (x, z) that is no higher than maxTop; its height is left in gTop
let gTop = 0;
function ground(x, z, maxTop) {
  let best = null;
  for (const s of solids) if (inside(s, x, z, RS)) { const t = s.topAt(x, z); if (t <= maxTop && (!best || t > gTop)) { best = s; gTop = t; } }
  return best;
}
function blocked(x, z, feet) {
  for (const s of solids) if (!s.oneWay && inside(s, x, z, RW)) { const t = s.topAt(x, z); if (t > feet + STEP && t - s.thick < feet + HEIGHT) return true; }
  return false;
}
let snapCam = true;
function place(p, yaw) {
  P.x = p.x; P.y = p.y; P.z = p.z; P.vx = P.vy = P.vz = 0;
  P.grounded = true; P.ground = null; P.jumps = 0; P.spin = P.flip = -1;
  if (P.hang) P.hang.held = false;
  P.hang = P.lock = null; P.tilt = P.want = P.shock = 0; P.flat = false; shockFlo(flo, 0);
  if (yaw !== undefined) P.yaw = yaw;
  snapCam = true;
}
// restart() starts the level again; restart(cp) starts from a checkpoint with what he had when he reached it
function restart(cp) {
  Object.assign(G, { nuts: 0, washers: 0, clamp: 0, lives: LIVES, time: 0, sec: 0, over: false, cp: null, rev: false });
  level.reset(true);
  const c = cp && level.checkpoints[cp.i];
  G.whole = !c || cp.got.length === pickups.length;
  if (c && cp.got.length === pickups.length) {
    Object.assign(G, { nuts: cp.nuts, washers: cp.washers, time: cp.time, cp });
    pickups.forEach((p, k) => { p.got = cp.got[k] === '1'; p.pop = p.got ? 1 : 0; });
    G.clamp = pickups.filter(p => p.kind === 2 && p.got).length;
  }   // a checkpoint saved by an older build of the level still gives the place, and is saved afresh as he lands there
  for (const b of level.crates) b.gone = b.picks.length > 0 && b.picks.every(p => p.got);   // crates he had already emptied stay smashed
  P.dead = P.won = 0; P.safe = c ? c.spawn : level.spawn; place(P.safe, c ? Math.PI : 0);
  fade(false); panel();
}
function saveCp(i) {
  G.cp = { i, nuts: G.nuts, washers: G.washers, time: G.time, got: pickups.map(p => p.got ? 1 : 0).join('') };
  try { localStorage.setItem(CP_KEY, JSON.stringify(G.cp)); } catch (e) { /* no storage here: the checkpoint still works until the page is closed */ }
  toast('Checkpoint', 1500);
}

// the next trapeze he could go for: the first one not far ahead and roughly in line
function target() {
  for (const t of level.traps) {
    if (t.snapped || (t === P.lock && P.lockT > 0)) continue;
    const dz = P.z - t.bz;
    if (dz > -1.2 && dz < 9 && Math.abs(P.x - t.px) <= t.hw + 3) return t;
  }
  return null;
}
// With a bar to go for he drifts sideways into line with the middle of it (in the air always, on the ground while Grab is held): this is the speed of that drift from x.
const pullTo = (t, x) => Math.max(-PULL, Math.min(PULL, (t.px - x) * 5));
// Would he catch trapeze t by holding Grab from now on? Plays the next part of his flight forward (starting with a jump, if he is on the ground).
// k < 1 asks for a catch with room to spare.
function willCatch(t, jump, k) {
  let x = P.x, z = P.z, y = P.y, vz = P.vz, vy = jump ? JUMP : P.vy;
  const fwd = -input.y * SPEED, h = 1 / 60;
  for (let i = 0; i < 50; i++) {
    x += pullTo(t, x) * h; vz = approach(vz, fwd, AIR * h); z += vz * h; vy = Math.max(-28, vy - GRAV * h); y += vy * h;
    const dz = (z - t.bz) / (CATCH_Z * k), dy = (y + HANG - t.by) / (CATCH_Y * k);
    if (dz * dz + dy * dy <= 1) return Math.abs(x - t.px) <= t.hw + 0.2;
  }
  return false;
}

// let go of the trapeze: he leaves with the speed of the swing, plus a hop if he chose to let go, and still has his air jump
function letGo(hop) {
  const t = P.hang, v = (t.L + 1) * t.om;
  P.vx = 0; P.vz = -v * Math.cos(t.th); P.vy = v * Math.sin(t.th) + hop;
  t.held = false; t.push = 0; P.hang = null; P.lock = t; P.lockT = REGRAB;
  P.grounded = false; P.ground = null; P.coyote = 0; P.jumps = 1; P.flung = true;
  // a helping hand, when he lets go on the way forward: with another bar ahead, the hop is nudged to within AIM of the one that brings his hands to that bar;
  // with a platform ahead instead, the hop is raised if it would drop him short of it. T = how long the flight there takes with the stick where it is now.
  if (!hop || t.om < -0.5) return;
  const n = target(), s = n ? null : solids.find(s => !s.oneWay && s.maxZ < P.z - 1 && s.maxZ > P.z - 10 && Math.abs(P.x - s.cx) < s.hw + 1);
  const d = n ? P.z - n.pz - 0.2 : s ? P.z - s.maxZ + 1.2 : 0, y = n ? n.py - n.L + 0.1 - HANG : s ? s.top + 0.3 : 0;
  if (d > 1) {
    const top = SPEED * Math.max(0.3, input.y), v0 = Math.min(top, Math.max(0, -P.vz)), t1 = (top - v0) / AIR, d1 = v0 * t1 + AIR * t1 * t1 / 2;
    const T = d > d1 ? t1 + (d - d1) / top : (Math.sqrt(v0 * v0 + 2 * AIR * d) - v0) / AIR, need = (y - P.y) / T + GRAV * T / 2;
    P.vy = Math.min(10, Math.max(n ? need - AIM : need, n ? Math.min(need + AIM, P.vy) : P.vy));
  }
}

// Losing a life: a fall (a quick dark fade), or a live cable. A shock plays out first, and P.shock says where it has got to:
// 1 = a pale flash of the screen, 2 = held rigid in the air, flickering between his bones and white-hot, with bolts and sparks, 3 = charred and smoking, 4 = the dark fade.
// The drum ('flat') leaves him as a pancake on the road for a moment before the fade.
const SHOCK = 1.5, FLAT = 0.9;   // how long each of those takes
function die(how) {
  if (P.dead || G.over) return;
  P.deaths++; G.lives--; P.spin = P.flip = -1;
  if (how === 'flat') { P.dead = FLAT; P.flat = true; P.vx = P.vy = P.vz = 0; return; }
  if (how !== 'zap') { P.dead = 0.45; return fade(true); }
  P.dead = SHOCK; P.shock = 1;
  if (!CALM) fade(true, true);
}

function tick(dt) {
  P.t += dt;
  level.step(P.t, dt, P.z, P.x);
  input.poll();
  if (input.takeRestart()) return restart(G.cp);
  const free = !P.dead && !P.won && !G.over;
  if (free) G.time += dt;
  // In the drum chase the camera faces Flo, so the stick is turned round: down runs towards the screen, and left and right stay left and right as seen.
  // Up does nothing there (he cannot run back at the drum), so a thumb still pushing up as the camera turns only stops him.
  const ix = !free ? 0 : G.rev ? -input.x : input.x, iy = !free ? 0 : G.rev ? Math.max(0, -input.y) : input.y;

  let sp = 0;
  P.lockT = Math.max(0, P.lockT - dt);
  // a tap on Grab counts for a moment afterwards, so a quick tap catches a bar as well as a hold does
  if (free && input.grab && !P.grabWas && !P.hang) P.want = WANT; else P.want = Math.max(0, P.want - dt);
  P.grabWas = input.grab;
  const grab = input.grab || P.want > 0;
  if (P.hang) {
    // hanging from a trapeze: Flo goes where the bar goes, and the stick pumps the swing
    const t = P.hang, k = Math.exp(-16 * dt), jump = input.takeJump();
    t.push = iy; P.oy *= k; P.oz *= k; P.target = null; P.reach = false;
    P.x += (Math.max(t.px - t.hw + 0.4, Math.min(t.px + t.hw - 0.4, P.x)) - P.x) * (1 - k);
    P.y = t.by - HANG * Math.cos(t.th) + P.oy; P.z = t.bz - HANG * Math.sin(t.th) + P.oz;
    let d = Math.PI - P.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); P.yaw += d * (1 - k);
    P.hangT += dt; P.want = 0;
    if (t.snapped) letGo(0);
    else if (!free || jump || (!input.grab && P.hangT >= MIN_HANG)) { letGo(HOP); if (jump && free) P.buffer = 0.13; }   // he always hangs on for a moment, so a tap still gets a swing
  } else {
    // trapeze help: tg = the bar he could go for; reach = holding Grab now would catch it; pull = the drift into line with it
    const tg = P.target = free ? target() : null;
    P.reach = !!tg && willCatch(tg, P.grounded, 0.9);
    const pull = tg && (grab || !P.grounded) ? pullTo(tg, P.x) : 0;

    if (P.shock && P.shock < 3) P.vx = P.vy = P.vz = 0;   // the current holds him where he is
    // run; a banked tray slides Flo towards its low side
    const slide = P.grounded && P.ground ? -P.ground.bankAt(P.z) * SLIDE : 0, acc = (P.grounded ? ACC : AIR) * dt;
    P.vx = approach(P.vx, ix * SPEED + slide + pull, acc); P.vz = approach(P.vz, -iy * SPEED, acc);
    const nx = P.x + P.vx * dt;
    if (blocked(nx, P.z, P.y)) P.vx = 0; else P.x = nx;
    const nz = P.z + P.vz * dt;
    if (blocked(P.x, nz, P.y)) P.vz = 0; else P.z = nz;
    const mx = P.vx - slide;   // his own effort, without the slide
    sp = Math.hypot(mx, P.vz);
    if (sp > 0.6) { let d = Math.atan2(mx, P.vz) - P.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); P.yaw += d * (1 - Math.exp(-14 * dt)); }

    // jump, with a little forgiveness at edges and a double jump
    P.buffer = input.takeJump() && free ? 0.13 : Math.max(0, P.buffer - dt);
    if (P.grounded) { P.coyote = 0.1; P.jumps = 0; } else P.coyote = Math.max(0, P.coyote - dt);
    // holding Grab on the ground, he leaps for the bar by himself as soon as it is well within reach, or at the last moment at the edge
    if (P.grounded && tg && grab && (willCatch(tg, true, 0.7) || (P.ground && P.z - P.ground.minZ < 0.4 && P.vz < -1))) P.buffer = 0.13;
    if (P.buffer > 0) {
      // flung = no short hop: a jump towards a trapeze is always a full one, however briefly Jump was touched
      if (P.coyote > 0) { P.vy = JUMP; P.grounded = false; P.coyote = 0; P.buffer = 0; P.jumps = 1; P.flung = !!tg; }
      else if (P.jumps < 2) { P.vy = JUMP2; P.jumps = 2; P.buffer = 0; P.flip = 0; }
    }
    if (P.vy > 0 && P.jumps === 1 && !P.flung && !input.jumpHeld) P.vy -= GRAV * 0.9 * dt;   // short tap = short hop
    P.vy = Math.max(-28, P.vy - GRAV * dt);
    let ny = P.y + P.vy * dt;
    if (P.vy <= 0) {
      const g = ground(P.x, P.z, P.y + STEP);
      if (g && (ny <= gTop || (P.grounded && gTop >= P.y - STEP))) {
        P.y = gTop; P.vy = 0; P.grounded = true; P.ground = g; P.flip = -1;
        if (g.rust && g.touch < 0) g.touch = 0;
        if (g.safe) {
          const z = g.spawnZ, cx = g.cxAt(z), x = Math.max(cx - g.hw + 0.6, Math.min(cx + g.hw - 0.6, P.x));
          P.safe = { x, y: g.topAt(x, z), z };
        }
      } else { P.y = ny; P.grounded = false; }
    } else {
      for (const s of solids) if (!s.oneWay && inside(s, P.x, P.z, RS)) { const b = s.topAt(P.x, P.z) - s.thick; if (b >= P.y + HEIGHT - 0.01 && b < ny + HEIGHT) { ny = b - HEIGHT; P.vy = 0; } }
      P.y = ny; P.grounded = false;
    }


    // catch a trapeze: in the air, Grab held or just tapped, hands close to the bar
    if (!P.grounded && free && grab) for (const t of level.traps) {
      if (t.snapped || (t === P.lock && P.lockT > 0) || Math.abs(P.x - t.px) > t.hw + 0.3) continue;
      const dz = (P.z - t.bz) / CATCH_Z, dy = (P.y + HANG - t.by) / CATCH_Y;
      if (dz * dz + dy * dy > 1) continue;
      // his speed along the swing sets it going; the rest of the gap between hands and bar closes over the next few frames
      t.om = Math.max(-2.2, Math.min(2.2, (-P.vz * Math.cos(t.th) + P.vy * Math.sin(t.th)) / (t.L + 1)));
      t.held = true; if (t.rust && t.touch < 0) t.touch = 0;
      P.oy = P.y - (t.by - HANG * Math.cos(t.th)); P.oz = P.z - (t.bz - HANG * Math.sin(t.th));
      P.hang = t; P.hangT = 0; P.vx = P.vy = P.vz = 0; P.flip = P.spin = -1;
      break;
    }
  }

  // spin and flip timers
  P.spinCd = Math.max(0, P.spinCd - dt);
  if (input.takeSpin() && free && !P.hang && P.spin < 0 && P.spinCd <= 0) P.spin = 0;
  if (P.spin >= 0) { P.spin += dt / 0.45; if (P.spin >= 1) { P.spin = -1; P.spinCd = 0.12; } }
  if (P.flip >= 0) { P.flip += dt / 0.5; if (P.flip >= 1) P.flip = -1; }
  // a spin smashes any crate within reach, and a live cable costs a life
  if (P.spin >= 0 && free) for (const b of level.crates) if (!b.gone && Math.abs(b.cx - P.x) < SMASH && Math.abs(b.cz - P.z) < SMASH && Math.abs(b.base - P.y) < 1.6) { const got = level.smash(b); G.nuts += got[0]; G.washers += got[1]; }
  // the drum: it comes off its gantry once he is far enough down the road, and flattens him if it catches him
  const dr = level.drum;
  if (free && dr.state === 'wait' && P.z < dr.trigZ) { dr.go(); G.rev = true; toast('{down} to run towards the screen!', 5000); }
  if (free && (dr.state === 'roll' || dr.state === 'drop') && Math.abs(P.z - dr.z) < 1.3 && Math.abs(P.x - dr.x) < dr.hw + 0.35 && P.y < dr.y + 2 * dr.R && P.y + HEIGHT > dr.y) die('flat');
  if (free) for (const s of level.sparks) if (s.live && Math.abs(P.z - s.z) < s.dz && Math.abs(P.x - s.x) < s.hw && P.y < s.hi && P.y + HEIGHT > s.lo) die('zap');

  // pick-ups, and which section he is in
  if (free) for (const p of pickups) if (!p.got && !p.box && Math.abs(p.x - P.x) < 0.8 && Math.abs(p.z - P.z) < 0.8 && Math.abs(p.y - P.y - 0.85) < 1.2) { p.got = true; if (p.kind === 2) { G.clamp++; toast('Gold beam clamp found!', 2600); } else if (p.kind) G.washers++; else G.nuts++; }
  let sec = 0;
  while (sec < level.sections.length - 1 && P.z < level.sections[sec].z1) sec++;
  if (sec > G.sec && level.sections[sec].hint) toast(level.sections[sec].hint, 4500);
  G.sec = sec;
  for (const m of level.tips) if (!m.on && P.z < m.z) { m.on = true; toast(m.text, 3600); }
  if (free && P.grounded) level.checkpoints.forEach((c, i) => { if (P.z < c.z && (!G.cp || G.cp.i < i)) saveCp(i); });
  level.lit = P.reach ? P.target : null;

  // falling off costs a life; finishing
  if (P.y < P.safe.y - 12) die();
  if (P.dead) {
    P.dead -= dt;
    const st = !P.shock ? 0 : P.dead > SHOCK - 0.12 ? 1 : P.dead > 0.7 ? 2 : P.dead > 0.3 ? 3 : 4;
    if (st !== P.shock) { P.shock = st; if (st === 2) fade(false); if (st === 4) fade(true); }
    if (P.flat && P.dead < 0.4) fade(true);
    if (P.dead <= 0) {
      const caught = P.flat;
      P.dead = 0; level.reset();
      // Caught by the drum: back to the start of the drum chase, with the drum on its gantry again and the crates back. He keeps what he has collected.
      if (caught) { level.resetChase(); G.rev = false; place(dr.spawn, Math.PI); }
      else {
        place(P.safe, G.rev ? Math.PI : undefined);
        // a fall in the chase: he comes back where he last stood, with the drum set back behind him; from before the drum came down, it is back on its gantry
        if (G.rev && dr.state !== 'stuck') { if (P.safe.z > dr.trigZ) { G.rev = false; dr.reset(); } else dr.back(P.safe.z); }
      }
      if (G.lives <= 0) { G.over = true; panel('over'); } else fade(false);
    }
  }
  if (!P.won && P.grounded && P.z < level.finish.z + 0.5 && Math.abs(P.y - level.finish.y) < 0.1) { P.won = 1.3; P.spin = 0; }
  if (P.won > 0.01) { P.won = Math.max(0.01, P.won - dt); if (P.won === 0.01) { saveBest(); panel('win'); } }

  P.tilt += ((P.hang ? P.hang.th : 0) - P.tilt) * (1 - Math.exp(-20 * dt));   // hanging, he lines up with the rods
  // a shock: he turns to face us, is lifted and shaken, and flickers between x-ray and white-hot; then he stands there charred
  const rigid = P.shock === 1 || P.shock === 2, jit = k => rigid && !CALM ? (Math.random() - 0.5) * k : 0;
  if (P.shock) { let d = -P.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); P.yaw += d * (1 - Math.exp(-25 * dt)); }
  shockFlo(flo, !P.shock ? 0 : !rigid ? 3 : CALM || Math.floor(P.t / 0.09) % 2 ? 1 : 2);
  level.shock = rigid ? P : null; level.smoke = P.shock === 3 ? P : null;
  flo.root.position.set(P.x + jit(0.12), P.y + (rigid ? 0.3 : 0) + jit(0.08), P.z); flo.root.rotation.set(P.tilt, P.yaw, jit(0.3));
  flo.root.scale.set(P.flat ? 1.5 : 1, P.flat ? 0.06 : 1, P.flat ? 1.5 : 1);
  animateFlo(flo, { speed: P.shock ? 0 : Math.min(1, sp / SPEED), grounded: P.grounded, vy: P.vy, spin: P.spin, flip: P.flip, t: P.t, hang: !!P.hang, swing: P.hang ? P.hang.om : 0, shock: rigid ? 1 : P.shock ? 2 : 0 }, dt);
  const g = ground(P.x, P.z, P.y + STEP);
  shadow.visible = !!g;
  if (g) {
    const k = Math.max(0.35, 1 - (P.y - gTop) * 0.16);
    shadow.position.set(P.x, gTop + 0.06, P.z); shadow.rotation.set(-Math.PI / 2, -Math.atan(g.bankAt(P.z)), 0); shadow.scale.set(k, k, k);
  }
}

// ---- camera: behind Flo, looking into the screen; in the drum chase it swings round in front of him and looks back up the road ----
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), tp = new THREE.Vector3(), tl = new THREE.Vector3();
let camY = 0, camWide = 0, camA = 0, portrait = false;   // camA = how far round Flo the camera is: 0 behind him, PI in front
function updateCamera(dt) {
  // on a trapeze the camera stays level and follows only part of the swing, so the swing can be seen; in the canopy and on the bridges it sits a little further back and higher
  const t = P.hang, lowest = P.safe.y - 2.5, y = t ? t.py - t.L - HANG : Math.max(P.y, lowest), z = t ? t.pz + (P.z - t.pz) * 0.4 : P.z;
  if (snapCam) camY = y;
  else if (P.grounded || t || y < camY) camY += (y - camY) * (1 - Math.exp(-(y < camY ? 10 : 5) * dt));
  else if (y - camY > 2.6) camY = y - 2.6;
  camWide += ((level.sections[G.sec].wide ? 1 : 0) - camWide) * (snapCam ? 1 : 1 - Math.exp(-2 * dt));
  camA = snapCam ? (G.rev ? Math.PI : 0) : approach(camA, G.rev ? Math.PI : 0, Math.PI / 0.9 * dt);
  // k = 0 behind him, 1 in front. In front it is further off and higher, so the road ahead of him (between him and the camera) can be seen.
  // At the end of the chase it stops short of the finish and comes down, and he runs up to it.
  const FR = portrait ? 12.5 : 9, FH = portrait ? 7.5 : 5.6, k = (1 - Math.cos(camA)) / 2, held = G.rev ? Math.max(0, level.drum.camStop - (z - FR)) : 0;
  const back = portrait ? 9.5 : 5.0 + 1.3 * camWide, up = portrait ? 5.0 : 2.9 + 0.5 * camWide;
  const R = back + (FR - back) * k - held * k, h = up + (FH - Math.min(2.4, held * 0.6) - up) * k;
  tp.set(P.x * 0.55 + Math.sin(camA) * R * 0.35, camY + h, z + Math.cos(camA) * R);   // it goes round just outside the edge of the road
  tl.set(P.x * 0.8, camY + 1.3 - 0.5 * k, z - Math.cos(camA) * (5 - 4 * k));
  if (snapCam) { camPos.copy(tp); camLook.copy(tl); snapCam = false; }
  else { const f = 1 - Math.exp(-8 * dt); camPos.lerp(tp, f); camLook.lerp(tl, f); }
  camera.position.copy(camPos);
  sun.position.z = 9 * Math.cos(camA);   // the light comes round with the camera, so his face is lit in the chase
  const thump = CALM ? 0 : level.drum.shake, zap = (P.shock === 1 || P.shock === 2) && !CALM ? 0.18 : 0, sh = Math.max(zap, thump * 0.6);   // a shock shakes the view, and so does the drum landing
  if (sh) { camera.position.x += (Math.random() - 0.5) * sh; camera.position.y += (Math.random() - 0.5) * sh; }
  camera.lookAt(camLook);
}
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  portrait = h > w;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.fov = portrait ? 74 : 58; camera.updateProjectionMatrix();
  if (G.paused) renderer.render(scene, camera);
}
addEventListener('resize', resize);
resize();

// ---- HUD, messages and the pause / result panel ----
const hud = {}, shown = {};
for (const k of ['Nuts', 'Wash', 'Time', 'Lives', 'Sec', 'Num', 'Bar', 'Gold']) hud[k] = $('h' + k);
const show = (k, v) => { if (shown[k] !== v) { shown[k] = v; hud[k].textContent = v; } };
const clock = () => { const t = Math.floor(G.time); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
function drawHud() {
  const s = level.sections[G.sec], pc = Math.round(100 * Math.max(0, Math.min(1, (s.z0 - P.z) / (s.z0 - s.z1))));
  show('Nuts', G.nuts); show('Wash', G.washers); show('Lives', '× ' + Math.max(0, G.lives)); show('Time', clock());
  show('Sec', s.name); show('Num', (G.sec + 1) + ' of ' + level.total);
  if (shown.Bar !== pc) { shown.Bar = pc; hud.Bar.style.width = pc + '%'; }
  if (shown.Gold !== G.clamp) { shown.Gold = G.clamp; hud.Gold.hidden = !G.clamp; }
  const hot = P.reach && !input.grab;   // the Grab button lights up while pressing it would catch a bar
  if (shown.hot !== hot) { shown.hot = hot; $('bGrab').classList.toggle('hot', hot); }
}
let toastTimer = 0;
// {grab} and the like become the words for the controls in use: [touch, keyboard]
const WORDS = { grab: ['Grab', 'G'], spin: ['Spin', 'E'], jump: ['Tap Jump', 'Press Space'], move: ['Left thumb', 'Arrow keys'], down: ['Pull the stick down', 'Hold the down arrow'] };
function toast(msg, ms) { const t = $('toast'), key = document.body.classList.contains('touch') ? 0 : 1; t.textContent = msg.replace(/\{(\w+)\}/g, (m, w) => WORDS[w][key]); t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), ms || 1800); }
// the best time and the most nuts of any finished run are kept for the start screen, and a finished run clears the saved checkpoint
function saveBest() {
  try {
    const b = JSON.parse(localStorage.getItem(BEST_KEY)) || {};
    if (G.whole) localStorage.setItem(BEST_KEY, JSON.stringify({ time: Math.min(b.time || 1e9, Math.floor(G.time)), nuts: Math.max(b.nuts || 0, G.nuts), clamp: b.clamp || G.clamp ? 1 : 0 }));
    localStorage.removeItem(CP_KEY);
  } catch (e) { /* no storage here */ }
}
function fade(on, zap) { $('fade').classList.toggle('zap', !!zap); $('fade').classList.toggle('on', on); }

// panel('pause' | 'over' | 'win') stops the game and shows the card; panel() closes it and carries on
let panelKind = '';
function panel(kind) {
  panelKind = kind || ''; G.paused = !!kind; input.enabled = running && !kind;
  $('panel').hidden = !kind;
  if (!kind) { input.takeJump(); input.takeSpin(); last = performance.now(); return; }
  const stats = 'Hex nuts ' + G.nuts + ' of ' + level.count[0] + ' · Washers ' + G.washers + ' of ' + level.count[1] + (G.clamp ? ' · Gold beam clamp' : '') + ' · Time ' + clock();
  const [title, text, main, alt] = {
    pause: ['Paused', level.sections[G.sec].name + ' · ' + stats, 'Resume', 'Restart level'],
    over: ['Out of lives', 'Flo goes back to ' + (G.cp ? 'the checkpoint at ' + level.checkpoints[G.cp.i].name : 'the depot gate') + ' with ' + LIVES + ' lives.', 'Try again', G.cp ? 'Restart level' : ''],
    win: ['Level 1 complete', stats + ' · Lives left ' + G.lives + (G.clamp ? '' : ' · The gold beam clamp is still out there'), 'Play again', ''],
  }[kind];
  $('pTitle').textContent = title; $('pText').textContent = text; $('pMain').textContent = main;
  $('pAlt').textContent = alt; $('pAlt').hidden = !alt;
  drawHud();
  if (!document.body.classList.contains('touch')) $('pMain').focus();
}
$('pMain').addEventListener('click', () => panelKind === 'pause' ? panel() : restart(panelKind === 'over' ? G.cp : null));
$('pAlt').addEventListener('click', () => restart());
$('bPause').addEventListener('click', e => { e.currentTarget.blur(); if (running && !G.paused) panel('pause'); });
addEventListener('keydown', e => {
  if (!running || e.repeat || (e.code !== 'KeyP' && e.code !== 'Escape')) return;
  e.preventDefault();
  if (panelKind === 'pause') panel(); else if (!G.paused) panel('pause');
});
document.addEventListener('visibilitychange', () => { if (document.hidden && running && !G.paused) panel('pause'); });

// ---- loop ----
let running = false, last = 0;
function draw(dt) { updateCamera(dt); level.update(P.t, P.z, dt); drawHud(); renderer.render(scene, camera); }
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000 || 0, 0.05);
  last = now;
  if (document.hidden || G.paused) return;
  const n = dt > 1 / 50 ? 2 : 1;
  for (let i = 0; i < n && !G.paused; i++) tick(dt / n);
  draw(dt);
}
function begin(cp) {
  if (running) return;
  running = true; input.enabled = true;
  $('start').style.display = 'none'; document.body.classList.add('play');
  if (cp) restart(cp); else place(level.spawn, 0);
  setTimeout(() => $('keys').classList.add('off'), 12000);
  if (!TEST) { last = performance.now(); requestAnimationFrame(frame); }
}
// a checkpoint reached on an earlier visit can be started from
let savedCp = null;
try { const c = JSON.parse(localStorage.getItem(CP_KEY)); if (c && level.checkpoints[c.i] && typeof c.got === 'string') savedCp = c; } catch (e) { /* no storage here */ }
if (savedCp) { $('playCp').textContent = 'Start at ' + level.checkpoints[savedCp.i].name; $('playCp').hidden = false; }
try {
  const b = JSON.parse(localStorage.getItem(BEST_KEY));
  if (b && b.time) { $('best').textContent = 'Best ' + Math.floor(b.time / 60) + ':' + String(b.time % 60).padStart(2, '0') + ' · Nuts ' + b.nuts + ' / ' + level.count[0] + (b.clamp ? ' · Gold clamp found' : ''); $('best').hidden = false; }
} catch (e) { /* no storage here */ }
const play = cp => {
  if (document.body.classList.contains('touch')) {
    try {
      const el = document.documentElement, p = el.requestFullscreen && el.requestFullscreen({ navigationUI: 'hide' });
      if (p && p.then) p.then(() => { try { const l = screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape'); if (l && l.catch) l.catch(() => {}); } catch (e) { /* not allowed here */ } }).catch(() => {});
    } catch (e) { /* not allowed here */ }
  }
  window.focus();
  begin(cp);
};
$('play').addEventListener('click', () => play());
$('playCp').addEventListener('click', () => play(savedCp));
// For testing: go straight to the newest section (the drum chase). Take this button out when the level has been tested.
const skip = level.checkpoints.length - 1;
$('playSkip').textContent = 'Skip to ' + level.checkpoints[skip].name; $('playSkip').hidden = !!savedCp && savedCp.i === skip;
$('playSkip').addEventListener('click', () => play({ i: skip, got: '' }));

if (TEST) {
  window.__flo = {
    P, G, solids, level, input, begin, restart, panel, info: renderer.info.render,
    sim(n, bot) { for (let i = 0; i < n && !G.paused; i++) { const c = bot ? bot() : {}; input.sim = c; if (c.jump) input.press('jump'); if (c.spin) input.press('spin'); tick(1 / 60); } },
    shot() { snapCam = true; draw(1); },
    play(n, bot) { for (let i = 0; i < n; i++) { this.sim(1, bot); draw(1 / 60); } },   // n frames drawn one by one, so the camera moves as it does in play
  };
}
