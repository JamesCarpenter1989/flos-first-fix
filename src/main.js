// Flo's First Fix: game loop, player physics, pick-ups, HUD and camera.
import * as THREE from 'three';
import { createFlo, animateFlo, shockFlo } from './flo.js';
import { buildLevel, HANG } from './level.js';
import { createInput } from './input.js';
import { LOGO } from './logo.js';
import { createSound } from './sound.js';

const $ = id => document.getElementById(id);
const TEST = location.hash === '#test';
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;   // no flicker, shake or screen flash for people who have asked their device for less motion

// The real Armaflo logo (assets/armaflo-logo.svg, put in by the build) goes on the start screen's tab and on the tee of the fox drawn there, in place of the lettering.
if (LOGO) {
  $('tab').innerHTML = '<img alt="Armaflo" src="' + LOGO + '">';
  const t = $('teeText'), im = document.createElementNS('http://www.w3.org/2000/svg', 'image');
  for (const [k, v] of [['href', LOGO], ['x', -21], ['y', 8], ['width', 42], ['height', 11]]) im.setAttribute(k, v);
  if (t) t.parentNode.replaceChild(im, t);
}
if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
// That is only the first guess: from then on the phone or the keyboard layout follows whichever is really being used (input.onDevice, below).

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
const S = createSound();
// things that happen out on the course and make a sound (the drum landing or jamming, a crate it smashes, a rod snapping, rusty tray dropping away): quieter the further off they are
level.listen((name, z) => { const v = Math.max(0, 1 - Math.abs(P.z - z) / 70); if (v > 0) S.play(name, name === 'smash' ? 0.25 + 0.5 * v : undefined); if (name === 'thump' || name === 'jam') input.rumble(300, 0.8 * v, 0.4 * v); });
// the swirl round Flo as he spins: two arcs of light
const swirlMat = new THREE.MeshBasicMaterial({ color: 0xffb060, transparent: true, opacity: 0, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
const swirl = new THREE.Group(), arcGeo = new THREE.RingGeometry(0.72, 1.02, 14, 1, 0, 2.1);
for (const a of [0, Math.PI]) { const m = new THREE.Mesh(arcGeo, swirlMat); m.rotation.z = a; swirl.add(m); }
swirl.visible = false; scene.add(swirl);

// ---- player ----
const SPEED = 8.2, ACC = 46, AIR = 26, GRAV = 26, JUMP = 9.5, JUMP2 = 9, STEP = 0.35, HEIGHT = 1.6, RW = 0.35, RS = 0.25, SLIDE = 11, LIVES = 3;
// trapezes: how close his hands must be to a bar to catch it (along the course, and up or down), the hop he gets for letting go, and how long before he can catch the same bar again
const CATCH_Z = 1.1, CATCH_Y = 1.0, HOP = 3, REGRAB = 0.45, PULL = 3.5, AIM = 0.8, WANT = 0.7, MIN_HANG = 0.3, CP_KEY = 'flo.checkpoint', CPS_KEY = 'flo.checkpoints', BEST_KEY = 'flo.best';
const SMASH = 1.6;   // how close a crate's middle must be for a spin to smash it
const P = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, grounded: true, ground: null, coyote: 0, buffer: 0, jumps: 0, yaw: 0, spin: -1, spinCd: 0, flip: -1, dead: 0, won: 0, deaths: 0, t: 0, safe: level.spawn, hang: null, lock: null, lockT: 0, flung: false, oy: 0, oz: 0, tilt: 0, target: null, reach: false, want: 0, hangT: 0, grabWas: false, shock: 0, flat: false, sq: 0, fell: false, stepN: 0, clack: 0 };   // sq = squash (below 0) or stretch (above) left over from a landing or a jump; fell = the falling whistle has gone off
const G = { nuts: 0, washers: 0, clamp: 0, lives: LIVES, time: 0, sec: 0, paused: false, over: false, cp: null, rev: false, whole: true };   // the run so far; cp = the checkpoint reached; rev = the drum chase is on: the camera faces Flo and the stick is turned round to match; whole = the run has covered the whole level (not started part-way along)
const SAFE = { x: 0, y: 0, z: 0 }, ANIM = {};   // kept and re-used, so that nothing is thrown away every frame for the phone to clear up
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
  P.hang = P.lock = null; P.tilt = P.want = P.shock = P.sq = 0; P.flat = P.fell = false; shockFlo(flo, 0);
  if (yaw !== undefined) P.yaw = yaw;
  snapCam = true;
}
// restart() starts the level again; restart(cp) starts from a checkpoint with what he had when he reached it
function restart(cp) {
  Object.assign(G, { nuts: 0, washers: 0, clamp: 0, lives: LIVES, time: 0, sec: 0, over: false, cp: null, rev: false });
  level.reset(true);
  const c = cp && (cp.test ? level.starts : level.checkpoints)[cp.i];   // cp.test (the test only) = start at section 3, 4 or 5 with nothing collected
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
  G.cp = { i, v: 6, nuts: G.nuts, washers: G.washers, time: G.time, got: pickups.map(p => p.got ? 1 : 0).join('') };   // v: 6 = saved by a build with two checkpoints
  savedCps[i] = G.cp;   // each checkpoint is kept as it was the last time he reached it, for Resume on the start screen
  try { localStorage.setItem(CPS_KEY, JSON.stringify(savedCps)); localStorage.removeItem(CP_KEY); } catch (e) { /* no storage here: the checkpoint still works until the page is closed */ }
  toast('Checkpoint', 1500); S.play('checkpoint'); level.cheer(level.checkpoints[i]);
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
  if (hop) S.play('letgo');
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
// The drum ('flat') rolls over him and away down the road, under the camera, leaving him as a pancake to be looked at before the fade.
const SHOCK = 1.5, FLAT = 2.1;   // how long each of those takes. Of FLAT, the drum hides him for about the first 0.8 s and the fade is the last 0.4 s
function die(how) {
  if (P.dead || G.over) return;
  P.deaths++; G.lives--; P.spin = P.flip = -1;
  pulse(hud.Lives, 1.5, 500);
  // a pad that can buzz does: a thud for the drum, a short knock for a fall, a long fizz for a shock
  if (how === 'flat') { P.dead = FLAT; P.flat = true; P.vx = P.vy = P.vz = 0; level.drum.squash(P.x, P.y, P.z); S.play('squash'); input.rumble(450, 1, 0.6); return; }
  if (how !== 'zap') { P.dead = 0.45; if (!P.fell) S.play('fall'); input.rumble(160, 0.5, 0.4); return fade(true); }
  P.dead = SHOCK; P.shock = 1; S.play('shock'); input.rumble(800, 0.4, 1);
  if (!CALM) fade(true, true);
}

function tick(dt) {
  P.t += dt;
  level.step(P.t, dt, P.z, P.x);
  input.poll();
  if (input.takeRestart()) return restart(G.cp);
  if (input.takePause() | input.takeLost()) return panel('pause');   // Start on the pad, or the pad has gone (switched off, flat, out of range): the game waits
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
      if (P.coyote > 0) { P.vy = JUMP; P.grounded = false; P.coyote = 0; P.buffer = 0; P.jumps = 1; P.flung = !!tg; P.sq = 0.22; S.play('jump'); level.puff(P.x, P.y, P.z, 4, 0.7); }
      else if (P.jumps < 2) { P.vy = JUMP2; P.jumps = 2; P.buffer = 0; P.flip = 0; P.sq = 0.16; S.play('jump2'); level.puff(P.x, P.y + 0.1, P.z, 8, 1.5, 0xfff3e2); }
    }
    if (P.vy > 0 && P.jumps === 1 && !P.flung && !input.jumpHeld) P.vy -= GRAV * 0.9 * dt;   // short tap = short hop
    P.vy = Math.max(-28, P.vy - GRAV * dt);
    let ny = P.y + P.vy * dt;
    if (P.vy <= 0) {
      const g = ground(P.x, P.z, P.y + STEP);
      if (g && (ny <= gTop || (P.grounded && gTop >= P.y - STEP))) {
        if (!P.grounded && P.vy < -4) { const v = Math.min(1, -P.vy / 22); P.sq = -0.32 * v; S.play('land', v); level.puff(P.x, gTop, P.z, 3 + Math.round(6 * v), 0.6 + v); }   // a landing: a thud, a squash and a puff of dust, all bigger the further he fell
        P.y = gTop; P.vy = 0; P.grounded = true; P.ground = g; P.flip = -1; P.fell = false;
        if (g.rust && g.touch < 0) { g.touch = 0; S.play('rattle'); }
        if (g.safe) {
          const z = g.spawnZ, cx = g.cxAt(z), x = Math.max(cx - g.hw + 0.6, Math.min(cx + g.hw - 0.6, P.x));
          SAFE.x = x; SAFE.y = g.topAt(x, z); SAFE.z = z; P.safe = SAFE;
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
      S.play('grab', t.rust); level.puff(P.x, P.y + HANG - 0.1, P.z, 4, 0.5, t.rust ? 0xa5562b : 0xffe9a8);
      P.oy = P.y - (t.by - HANG * Math.cos(t.th)); P.oz = P.z - (t.bz - HANG * Math.sin(t.th));
      P.hang = t; P.hangT = 0; P.vx = P.vy = P.vz = 0; P.flip = P.spin = -1;
      break;
    }
  }

  // spin and flip timers
  P.spinCd = Math.max(0, P.spinCd - dt);
  if (input.takeSpin() && free && !P.hang && P.spin < 0 && P.spinCd <= 0) { P.spin = 0; S.play('spin'); }
  if (P.spin >= 0) { P.spin += dt / 0.45; if (P.spin >= 1) { P.spin = -1; P.spinCd = 0.12; } }
  if (P.flip >= 0) { P.flip += dt / 0.5; if (P.flip >= 1) P.flip = -1; }
  // a spin smashes any crate within reach, and a live cable costs a life
  if (P.spin >= 0 && free) for (const b of level.crates) if (!b.gone && Math.abs(b.cx - P.x) < SMASH && Math.abs(b.cz - P.z) < SMASH && Math.abs(b.base - P.y) < 1.6) { const got = level.smash(b); G.nuts += got[0]; G.washers += got[1]; S.play('smash', 1, got[0] + got[1]); }
  // the drum: it comes off its gantry once he is far enough down the road, and flattens him if it catches him
  const dr = level.drum;
  if (free && dr.state === 'wait' && P.z < dr.trigZ) { dr.go(); G.rev = true; S.play('chocks'); toast('{down} to run towards the screen!', 5000); }
  if (free && (dr.state === 'roll' || dr.state === 'drop') && Math.abs(P.z - dr.z) < 1.3 && Math.abs(P.x - dr.x) < dr.hw + 0.35 && P.y < dr.y + 2 * dr.R && P.y + HEIGHT > dr.y) die('flat');
  if (free) for (const s of level.sparks) if (s.live && Math.abs(P.z - s.z) < s.dz && Math.abs(P.x - s.x) < s.hw && P.y < s.hi && P.y + HEIGHT > s.lo) die('zap');
  // the continuous sounds: the hum of the nearest live cable (fainter while one is only warning), the drum's rumble and the clap of its battens, the wind, a bird now and then
  let hum = 0;
  for (const s of level.sparks) if (s.live || s.warn) hum = Math.max(hum, (s.live ? 1 : 0.3) * Math.max(0, 1 - Math.hypot(P.z - s.z, P.x - s.x) / 16));
  const roll = dr.state === 'roll' ? Math.min(1, dr.v / 6) * Math.max(0, 1 - Math.abs(P.z - dr.z) / 50) : 0, cl = Math.floor(-dr.rot / 1.2566);
  S.loop('hum', P.shock ? 0 : hum * hum); S.loop('rumble', roll); S.loop('wind', 0.6 + 0.4 * Math.sin(P.t * 0.31));
  if (cl !== P.clack) { P.clack = cl; if (roll > 0.05) S.play('clack', roll); }
  if (free && !G.rev) S.birds();

  // pick-ups, and which section he is in
  if (free) for (const p of pickups) if (!p.got && !p.box && Math.abs(p.x - P.x) < 0.8 && Math.abs(p.z - P.z) < 0.8 && Math.abs(p.y - P.y - 0.85) < 1.2) { p.got = true; level.sparkle(p); if (p.kind === 2) { G.clamp++; S.play('gold'); toast('Gold beam clamp found!', 2600); } else if (p.kind) { G.washers++; S.play('washer'); } else { G.nuts++; S.play('nut'); } }
  let sec = 0;
  while (sec < level.sections.length - 1 && P.z < level.sections[sec].z1) sec++;
  if (sec > G.sec && level.sections[sec].hint) toast(level.sections[sec].hint, 4500);
  G.sec = sec;
  for (const m of level.tips) if (!m.on && P.z < m.z) { m.on = true; toast(m.text, 3600); }
  if (free && P.grounded) for (let i = 0; i < level.checkpoints.length; i++) if (P.z < level.checkpoints[i].z && (!G.cp || G.cp.i < i)) saveCp(i);
  level.lit = P.reach ? P.target : null;

  // falling off costs a life; finishing
  if (free && !P.fell && !P.hang && P.vy < -6 && P.y < P.safe.y - 5) { P.fell = true; S.play('fall'); }   // he is not going to land: the whistle starts before the fade
  if (P.y < P.safe.y - 12) die();
  if (P.dead) {
    P.dead -= dt;
    const st = !P.shock ? 0 : P.dead > SHOCK - 0.12 ? 1 : P.dead > 0.7 ? 2 : P.dead > 0.3 ? 3 : 4;
    if (st !== P.shock) { P.shock = st; if (st === 2) fade(false); if (st === 3) S.play('sizzle'); if (st === 4) fade(true); }
    if (P.flat && P.dead < 0.4) fade(true);
    if (P.dead <= 0) {
      const chase = P.flat || G.rev;
      P.dead = 0; level.reset();
      // A life lost once the drum is down, to the drum or to a fall: back to the start of the drum chase, with the drum on its gantry again and the crates back. He keeps what he has collected.
      if (chase) { level.resetChase(); G.rev = false; place(dr.spawn, Math.PI); }
      else place(P.safe);
      if (G.lives <= 0) { G.over = true; panel('over'); S.play('over'); } else fade(false);
    }
  }
  if (!P.won && P.grounded && P.z < level.finish.z + 0.5 && Math.abs(P.y - level.finish.y) < 0.1) { P.won = 1.3; P.spin = 0; S.play('win'); }
  if (P.won > 0.01) { P.won = Math.max(0.01, P.won - dt); level.confetti(P.x, P.y, P.z, 2); if (P.won === 0.01) { saveBest(); panel('win'); } }

  P.tilt += ((P.hang ? P.hang.th : 0) - P.tilt) * (1 - Math.exp(-20 * dt));   // hanging, he lines up with the rods
  // a shock: he turns to face us, is lifted and shaken, and flickers between x-ray and white-hot; then he stands there charred
  const rigid = P.shock === 1 || P.shock === 2, jit = k => rigid && !CALM ? (Math.random() - 0.5) * k : 0;
  if (P.shock) { let d = -P.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); P.yaw += d * (1 - Math.exp(-25 * dt)); }
  shockFlo(flo, !P.shock ? 0 : !rigid ? 3 : CALM || Math.floor(P.t / 0.09) % 2 ? 1 : 2);
  level.shock = rigid ? P : null; level.smoke = P.shock === 3 ? P : null;
  flo.root.position.set(P.x + jit(0.12), P.y + (rigid ? 0.3 : 0) + jit(0.08), P.z); flo.root.rotation.set(P.tilt, P.yaw, jit(0.3));
  P.sq *= Math.exp(-11 * dt);   // squash and stretch: he is squat for a moment after a landing and tall for a moment after a jump
  const wide = 1 - P.sq * 0.5;
  flo.root.scale.set(P.flat ? 1.5 : wide, P.flat ? 0.06 : 1 + P.sq, P.flat ? 1.5 : wide);
  swirl.visible = P.spin >= 0;
  if (swirl.visible) { const k = Math.sin(P.spin * Math.PI); swirl.position.set(P.x, P.y + 0.8, P.z); swirl.rotation.set(-Math.PI / 2, 0, -P.spin * 16); swirl.scale.setScalar(0.85 + 0.45 * k); swirlMat.opacity = 0.6 * k; }
  ANIM.speed = P.shock ? 0 : Math.min(1, sp / SPEED); ANIM.grounded = P.grounded; ANIM.vy = P.vy; ANIM.spin = P.spin; ANIM.flip = P.flip; ANIM.t = P.t; ANIM.hang = !!P.hang; ANIM.swing = P.hang ? P.hang.om : 0; ANIM.shock = rigid ? 1 : P.shock ? 2 : 0;
  animateFlo(flo, ANIM, dt);
  // footsteps, two to a stride: a tap that suits what he is running on, and a speck of dust on concrete
  const stepN = Math.floor(flo.a.phase / Math.PI);
  if (stepN !== P.stepN) {
    P.stepN = stepN;
    if (free && P.grounded && P.ground && sp > 3) { const on = P.ground, hard = !on.oneWay || on.road; S.play('step', on.basket ? 2 : hard ? 0 : 1); if (hard) level.puff(P.x, P.y, P.z, 1, 0.45); }
  }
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
// a counter jumps as it changes (not for people who have asked their device for less motion)
function pulse(el, big, ms) { if (!CALM && el && el.animate) el.animate([{ transform: 'scale(' + big + ')', color: '#ED721A' }, { transform: 'scale(1)', color: '#fff' }], { duration: ms, easing: 'ease-out' }); }
const show = (k, v) => { if (shown[k] !== v) { if ((k === 'Nuts' || k === 'Wash') && shown[k] !== undefined && v) pulse(hud[k], 1.35, 180); shown[k] = v; hud[k].textContent = v; } };
const clock = () => { const t = Math.floor(G.time); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
function drawHud() {
  const s = level.sections[G.sec], pc = Math.round(100 * Math.max(0, Math.min(1, (s.z0 - P.z) / (s.z0 - s.z1))));
  const sec = Math.floor(G.time);
  show('Nuts', G.nuts); show('Wash', G.washers); show('Sec', s.name);
  if (shown.lv !== G.lives) { shown.lv = G.lives; show('Lives', '× ' + Math.max(0, G.lives)); }
  if (shown.t !== sec) { shown.t = sec; show('Time', clock()); }
  if (shown.n !== G.sec) { shown.n = G.sec; show('Num', (G.sec + 1) + ' of ' + level.total); }
  if (shown.Bar !== pc) { shown.Bar = pc; hud.Bar.style.width = pc + '%'; }
  if (shown.Gold !== G.clamp) { shown.Gold = G.clamp; hud.Gold.hidden = !G.clamp; }
  const hot = P.reach && !input.grab;   // the Grab button lights up while pressing it would catch a bar
  if (shown.hot !== hot) { shown.hot = hot; $('bGrab').classList.toggle('hot', hot); }
  // Started from a gamepad, the sound may still be waiting: most browsers only let a page make sound after a tap or a key press, and some do not count a pad's buttons. A note says so for a while.
  const mute = running && input.device === 'pad' && S.on && !S.awake;
  if (mute && !muteAt) muteAt = performance.now();
  const note = mute && performance.now() - muteAt < 15000;
  if (shown.note !== note) { shown.note = note; $('snd').hidden = !note; }
}
let muteAt = 0;
let toastTimer = 0;
// {grab} and the like become the words for the controls in use: [touch, keyboard, gamepad]. A pad's own names for its buttons go in where the {0}, {1} and {2} are.
const WORDS = { grab: ['Grab', 'M', '{2}'], spin: ['Spin', 'N', '{1}'], jump: ['Tap Jump', 'Press Space', 'Press {0}'], move: ['Left thumb', 'Arrow keys', 'Left stick'], down: ['Pull the stick down', 'Hold the down arrow', 'Pull the stick down'] };
// what the pad in use calls its buttons: [jump, spin, grab, pause], going by the name the pad gives itself. Anything unknown is taken to be lettered like an Xbox pad, as most are.
const PADS = [[/playstation|dualsense|dualshock|sony|054c/i, ['Cross', 'Square', 'R1', 'Options']], [/xbox|xinput|045e/i, ['A', 'X', 'RB', 'Menu']], [/nintendo|joy-con|pro controller|057e/i, ['B', 'Y', 'R', '+']], [/./, ['A', 'X', 'RB', 'Start']]];
const padNames = () => { const id = input.pad.id || 'pad'; return PADS.find(p => p[0].test(id))[1]; };
const words = msg => { const key = input.device === 'pad' ? 2 : document.body.classList.contains('touch') ? 0 : 1, n = padNames(); return msg.replace(/\{([a-z]+)\}/g, (m, w) => WORDS[w][key]).replace(/\{(\d)\}/g, (m, i) => n[i]); };
function toast(msg, ms) { const t = $('toast'); t.textContent = words(msg); t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), ms || 1800); }
// the best time and the most nuts of any finished run are kept for the start screen. The checkpoints he has reached stay, for Resume (17 Dec 2026, James).
function saveBest() {
  try {
    const b = JSON.parse(localStorage.getItem(BEST_KEY)) || {};
    if (G.whole) localStorage.setItem(BEST_KEY, JSON.stringify({ time: Math.min(b.time || 1e9, Math.floor(G.time)), nuts: Math.max(b.nuts || 0, G.nuts), clamp: b.clamp || G.clamp ? 1 : 0 }));
  } catch (e) { /* no storage here */ }
}
function fade(on, zap) { $('fade').classList.toggle('zap', !!zap); $('fade').classList.toggle('on', on); }

// panel('pause' | 'over' | 'win') stops the game and shows the card; panel() closes it and carries on
let panelKind = '';
function panel(kind) {
  panelKind = kind || ''; G.paused = !!kind; input.enabled = running && !kind; S.hush(!!kind);
  $('panel').hidden = !kind; cardAt = performance.now();
  if (!kind) { input.takeJump(); input.takeSpin(); input.takePause(); mark(0); last = performance.now(); settle = Math.max(settle, 1); return; }
  const stats = 'Hex nuts ' + G.nuts + ' of ' + level.count[0] + ' · Washers ' + G.washers + ' of ' + level.count[1] + (G.clamp ? ' · Gold beam clamp' : '') + ' · Time ' + clock();
  const [title, text, main, alt] = {
    pause: ['Paused', level.sections[G.sec].name + ' · ' + stats, 'Resume', 'Restart level'],
    over: ['Out of lives', 'Flo goes back to ' + (G.cp ? 'the checkpoint at ' + level.checkpoints[G.cp.i].name : 'the depot gate') + ' with ' + LIVES + ' lives.', 'Try again', G.cp ? 'Restart level' : ''],
    win: ['Level 1 complete', stats + ' · Lives left ' + G.lives + (G.clamp ? '' : ' · The gold beam clamp is still out there'), 'Play again', ''],
  }[kind];
  $('pTitle').textContent = title; $('pText').textContent = text; $('pMain').textContent = main;
  $('pAlt').textContent = alt; $('pAlt').hidden = !alt;
  // the pause card says how smoothly this device is running the game, so it can be reported
  $('pPerf').hidden = kind !== 'pause';
  cardKeys();
  $('pPerf').textContent = 'Running at ' + Math.round(1 / ft) + ' frames a second' + (prI ? ', with the picture at ' + Math.round(PR_STEPS[prI] * 100) + '% sharpness to keep it smooth' : '');
  drawHud(); mark(0);
  if (!document.body.classList.contains('touch')) $('pMain').focus();
}
// ---- a gamepad on the start screen and on the cards ----
// The stick or the D-pad moves a white outline from button to button, the bottom button (A) presses the outlined one, Start does the main one, and on the pause card B or Start carries on.
let sel = 0, cardAt = 0, cpsOpen = false;   // cpsOpen = the start screen is showing the checkpoints to resume from
const menuBtns = () => (running ? ['pMain', 'pAlt', 'pSound'].map($) : cpsOpen ? [...$('cpList').children, $('cpBack')] : [$('play'), $('resume')]).filter(b => !b.hidden && !b.disabled);
function mark(i) {
  for (const b of document.querySelectorAll('.sel')) b.classList.remove('sel');
  const bs = menuBtns();
  sel = ((i % bs.length) + bs.length) % bs.length;
  if (input.device === 'pad' && (!running || G.paused)) bs[sel].classList.add('sel');
}
function menuPad() {
  const acts = input.scan();
  input.takeLost();
  if (input.takeHit() && running) S.start();
  for (const a of acts) {
    if (a === 'next' || a === 'prev') { mark(sel + (a === 'next' ? 1 : -1)); continue; }
    if (performance.now() - cardAt < CARD_WAIT) continue;   // a button being hammered as a card comes up does not press the card's buttons
    if (a === 'back') { if (panelKind === 'pause') panel(); else if (!running && cpsOpen) chooser(false); else continue; }
    else if (a === 'start' && panelKind === 'pause') panel();
    else menuBtns()[a === 'start' ? 0 : sel].click();
    break;
  }
}
const CARD_WAIT = 600;
// The controls in use have changed. With a pad: its words go on the help line, which shows again for a while, the on-screen stick and buttons hide, and the buttons on a card get their outline.
const keysText = $('keys').textContent;
// The pause card lists the keys (or the pad's buttons). On a phone the buttons are on screen already.
function cardKeys() { const k = $('pKeys'); k.textContent = $('keys').textContent; k.hidden = panelKind !== 'pause' || input.device === 'touch'; }
let padHelp = 0;
input.onDevice = d => {
  const pad = d === 'pad';
  document.body.classList.toggle('pad', pad);
  if (!pad) document.body.classList.toggle('touch', d === 'touch');   // a key or the mouse brings the key hints, a touch brings the thumb stick and buttons
  $('keys').textContent = pad ? words('Left stick or D-pad to move · {0} to jump, again in the air for a double jump · Hold {2} to grab a trapeze · {1} to spin · {3} to pause') : keysText;
  $('padTip').textContent = pad ? words('Gamepad ready · {0} to play') : '';
  $('padTip').hidden = !pad;
  if (pad) { $('keys').classList.remove('off'); clearTimeout(padHelp); padHelp = setTimeout(() => $('keys').classList.add('off'), running ? 9000 : 6e5); }
  else if (d === 'keys') { $('keys').classList.remove('off'); clearTimeout(padHelp); padHelp = setTimeout(() => $('keys').classList.add('off'), 12000); }
  cardKeys();
  mark(sel);
};
$('pMain').addEventListener('click', () => { S.play('click'); if (panelKind === 'pause') panel(); else restart(panelKind === 'over' ? G.cp : null); });
$('pAlt').addEventListener('click', () => { S.play('click'); restart(); });
// sound on and off: the button on every card, or M. The choice is kept on the device.
const soundLabel = () => { $('pSound').textContent = S.on ? 'Turn sound off' : 'Turn sound on'; };
const soundSwitch = () => { S.start(); S.toggle(); soundLabel(); S.play('click'); };
$('pSound').addEventListener('click', soundSwitch);
soundLabel();
$('bPause').addEventListener('click', e => { e.currentTarget.blur(); if (running && !G.paused) panel('pause'); });
addEventListener('keydown', e => {
  if (running && !e.repeat && e.code === 'KeyV') { soundSwitch(); if (!G.paused) toast(S.on ? 'Sound on' : 'Sound off', 1200); return; }   // V for sound: M is the grab key now (17 Dec 2026)
  if (!running || e.repeat || (e.code !== 'KeyP' && e.code !== 'Escape')) return;
  e.preventDefault();
  if (panelKind === 'pause') panel(); else if (!G.paused) panel('pause');
});
document.addEventListener('visibilitychange', () => { S.sleep(document.hidden); if (document.hidden && running && !G.paused) panel('pause'); });
// a browser may put the sound to sleep on its own: any tap or key wakes it
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => { if (running) S.start(); }, true);

// ---- loop ----
let running = false, last = 0;
// Frame rate. If the device cannot keep up (under about 48 frames a second for a while), the picture is drawn with fewer pixels, a step at a time: slightly softer, much less work.
// If a step makes no difference, pixels were not the hold-up (a battery saver holding the screen at 30, say), so the step is undone and it stops trying.
// ft = time per frame, smoothed; slow = seconds spent too slow; settle = seconds to wait before judging; tried = ft before the step just made.
const PR0 = Math.min(window.devicePixelRatio || 1, 2), PR_STEPS = [1, 0.85, 0.72, 0.6, 0.5];
let prI = 0, ft = 1 / 60, slow = 0, settle = 2, tried = 0, prLock = false;
function sharp(i) { prI = i; renderer.setPixelRatio(PR0 * PR_STEPS[i]); }
function pace(raw) {
  if (raw <= 0 || raw > 0.25) { settle = Math.max(settle, 1); return; }   // a gap (the page was in the background): start measuring afresh
  ft += (raw - ft) * (1 - Math.exp(-raw / 0.25));   // smoothed over about a quarter of a second, whatever the frame rate
  if (settle > 0) {
    settle -= raw;
    if (settle <= 0 && tried) { if (ft > tried * 0.9) { sharp(prI - 1); prLock = true; } tried = 0; slow = 0; }
    return;
  }
  if (prLock) return;
  slow = ft > 1 / 48 ? slow + raw : Math.max(0, slow - raw);
  if (slow > 1.5 && prI < PR_STEPS.length - 1 && PR0 * PR_STEPS[prI + 1] >= 0.6) { tried = ft; sharp(prI + 1); settle = 2.5; slow = 0; }
}
// which way the camera faces, for the level to leave out what is behind it: -1 down the course, 1 back up it (the chase), 0 while it swings round
function draw(dt) { updateCamera(dt); level.update(P.t, P.z, dt, camA < 0.05 ? -1 : camA > Math.PI - 0.05 ? 1 : 0); drawHud(); renderer.render(scene, camera); }
function frame(now) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000 || 0, dt = Math.min(raw, 0.05);
  last = now;
  if (document.hidden) return;
  if (G.paused) return menuPad();
  if (input.takeHit()) S.start();   // a button on the pad: wake the sound, if this browser counts that as a tap
  pace(raw);
  const n = dt > 1 / 50 ? 2 : 1;
  for (let i = 0; i < n && !G.paused; i++) tick(dt / n);
  draw(dt);
}
function begin(cp) {
  if (running) return;
  running = true; input.enabled = true;
  $('start').style.display = 'none'; document.body.classList.add('play');
  if (cp) restart(cp); else place(level.spawn, 0);
  clearTimeout(padHelp); setTimeout(() => $('keys').classList.add('off'), 12000); mark(0);
  if (!TEST) { last = performance.now(); requestAnimationFrame(frame); }
}
// before the game starts, the start screen listens for a gamepad
function lobby() { if (running) return; requestAnimationFrame(lobby); menuPad(); }
if (!TEST) lobby();
// The start screen has Start and Resume (17 Dec 2026, James). Start always begins at the depot gate, where the moves are
// learnt. Resume is live once a checkpoint has been reached in this browser, and offers every checkpoint reached.
// savedCps[i] = checkpoint i as it was the last time he reached it (what he had collected, the time on the clock).
let savedCps = [];
try {
  let list = JSON.parse(localStorage.getItem(CPS_KEY));
  if (!Array.isArray(list)) {
    list = [];
    const c = JSON.parse(localStorage.getItem(CP_KEY));   // a save from before Resume: one checkpoint only, the furthest reached
    if (c && typeof c.got === 'string') {
      if (!c.v) { c.i = c.i === 2 ? 1 : 0; c.v = 6; }   // saved by a build that also had a checkpoint at the bridges: that one becomes the canopy's, and the drum chase's moves up
      list[c.i] = c;
    }
  }
  let far = -1;
  level.checkpoints.forEach((_, i) => { const c = list[i]; if (c && typeof c.got === 'string') { c.i = i; savedCps[i] = c; far = i; } });
  // a checkpoint before one he has reached was reached too: with nothing saved for it, it gives the place and nothing collected
  for (let i = 0; i < far; i++) if (!savedCps[i]) savedCps[i] = { i, v: 6, nuts: 0, washers: 0, time: 0, got: '' };
} catch (e) { /* no storage here */ }
level.checkpoints.forEach((c, i) => {
  const b = document.createElement('button'), n = c.name.replace(/^the /, '');
  b.className = 'go alt'; b.textContent = n[0].toUpperCase() + n.slice(1); b.hidden = !savedCps[i];
  b.addEventListener('click', () => play(savedCps[i]));
  $('cpList').appendChild(b);
});
$('resume').disabled = !savedCps.some(Boolean);
function chooser(on) {
  cpsOpen = on; $('sMain').hidden = on; $('sCps').hidden = !on;
  mark(0);
  if (input.device !== 'pad') (on ? menuBtns()[0] : $('resume')).focus();
}
$('resume').addEventListener('click', () => { S.play('click'); chooser(true); });
$('cpBack').addEventListener('click', () => { S.play('click'); chooser(false); });
addEventListener('keydown', e => { if (!running && cpsOpen && e.code === 'Escape') chooser(false); });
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
  S.start(); S.play('click');
  begin(cp);
};
$('play').addEventListener('click', () => play());
// every shader is built now, behind the start screen, so that nothing has to be built in the middle of a run the first time it is needed (the glow on a trapeze, the bones in a shock)
try { renderer.compile(scene, camera); } catch (e) { /* they are built as they are needed instead */ }

if (TEST) {
  window.__scene = scene;
  window.__flo = {
    P, G, S, solids, level, input, begin, restart, panel, pace, info: renderer.info.render, perf: () => ({ ft, prI, prLock, ratio: renderer.getPixelRatio() }),
    sim(n, bot) { for (let i = 0; i < n && !G.paused; i++) { const c = bot ? bot() : {}; input.sim = c; if (c.jump) input.press('jump'); if (c.spin) input.press('spin'); tick(1 / 60); } },
    shot() { snapCam = true; draw(1); },
    play(n, bot) { for (let i = 0; i < n; i++) { this.sim(1, bot); draw(1 / 60); } },   // n frames drawn one by one, so the camera moves as it does in play
    // n frames as the real loop runs them, reading the real controls (the test's made-up gamepad) and not a bot: f sets the pad's buttons and stick before each frame
    real(n, f) { input.sim = null; for (let i = 0; i < n; i++) { if (f) f(i); if (!running || G.paused) menuPad(); else { if (input.takeHit()) S.start(); tick(1 / 60); } } },
    words, isRunning: () => running,
  };
}
