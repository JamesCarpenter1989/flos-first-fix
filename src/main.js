// Flo's First Fix: game loop, player physics, pick-ups, HUD and camera.
import * as THREE from 'three';
import { createFlo, animateFlo } from './flo.js';
import { buildLevel } from './level.js';
import { createInput } from './input.js';
import { LOGO } from './logo.js';

const $ = id => document.getElementById(id);
const TEST = location.hash === '#test';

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

const level = buildLevel(scene), solids = level.solids, pickups = level.pickups;
const flo = createFlo(LOGO);
scene.add(flo.root);
const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.42, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
scene.add(shadow);
const input = createInput();

// ---- player ----
const SPEED = 8.2, ACC = 46, AIR = 26, GRAV = 26, JUMP = 9.5, JUMP2 = 9, STEP = 0.35, HEIGHT = 1.6, RW = 0.35, RS = 0.25, SLIDE = 11, LIVES = 3;
const P = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, grounded: true, ground: null, coyote: 0, buffer: 0, jumps: 0, yaw: 0, spin: -1, spinCd: 0, flip: -1, dead: 0, won: 0, deaths: 0, t: 0, safe: level.spawn };
const G = { nuts: 0, washers: 0, lives: LIVES, time: 0, sec: 0, paused: false, over: false };   // the run so far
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
  if (yaw !== undefined) P.yaw = yaw;
  snapCam = true;
}
function restart() {
  Object.assign(G, { nuts: 0, washers: 0, lives: LIVES, time: 0, sec: 0, over: false });
  level.reset(true);
  P.dead = P.won = 0; P.safe = level.spawn; place(level.spawn, 0);
  fade(false); panel();
}

function tick(dt) {
  P.t += dt;
  level.step(P.t, dt);
  input.poll();
  if (input.takeRestart()) return restart();
  const free = !P.dead && !P.won && !G.over;
  if (free) G.time += dt;
  const ix = free ? input.x : 0, iy = free ? input.y : 0;

  // run; a banked tray slides Flo towards its low side
  const slide = P.grounded && P.ground ? -P.ground.bankAt(P.z) * SLIDE : 0, acc = (P.grounded ? ACC : AIR) * dt;
  P.vx = approach(P.vx, ix * SPEED + slide, acc); P.vz = approach(P.vz, -iy * SPEED, acc);
  const nx = P.x + P.vx * dt;
  if (blocked(nx, P.z, P.y)) P.vx = 0; else P.x = nx;
  const nz = P.z + P.vz * dt;
  if (blocked(P.x, nz, P.y)) P.vz = 0; else P.z = nz;
  const mx = P.vx - slide, sp = Math.hypot(mx, P.vz);   // his own effort, without the slide
  if (sp > 0.6) { let d = Math.atan2(mx, P.vz) - P.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); P.yaw += d * (1 - Math.exp(-14 * dt)); }

  // jump, with a little forgiveness at edges and a double jump
  P.buffer = input.takeJump() && free ? 0.13 : Math.max(0, P.buffer - dt);
  if (P.grounded) { P.coyote = 0.1; P.jumps = 0; } else P.coyote = Math.max(0, P.coyote - dt);
  if (P.buffer > 0) {
    if (P.coyote > 0) { P.vy = JUMP; P.grounded = false; P.coyote = 0; P.buffer = 0; P.jumps = 1; }
    else if (P.jumps < 2) { P.vy = JUMP2; P.jumps = 2; P.buffer = 0; P.flip = 0; }
  }
  if (P.vy > 0 && P.jumps === 1 && !input.jumpHeld) P.vy -= GRAV * 0.9 * dt;   // short tap = short hop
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

  // spin and flip timers
  P.spinCd = Math.max(0, P.spinCd - dt);
  if (input.takeSpin() && free && P.spin < 0 && P.spinCd <= 0) P.spin = 0;
  if (P.spin >= 0) { P.spin += dt / 0.45; if (P.spin >= 1) { P.spin = -1; P.spinCd = 0.12; } }
  if (P.flip >= 0) { P.flip += dt / 0.5; if (P.flip >= 1) P.flip = -1; }

  // pick-ups, and which section he is in
  if (free) for (const p of pickups) if (!p.got && Math.abs(p.x - P.x) < 0.8 && Math.abs(p.z - P.z) < 0.8 && Math.abs(p.y - P.y - 0.85) < 1.2) { p.got = true; if (p.kind) G.washers++; else G.nuts++; }
  let sec = 0;
  while (sec < level.sections.length - 1 && P.z < level.sections[sec].z1) sec++;
  if (sec > G.sec && level.sections[sec].hint) toast(level.sections[sec].hint, 3600);
  G.sec = sec;

  // falling off costs a life; finishing
  if (P.y < P.safe.y - 12 && !P.dead && !G.over) { P.dead = 0.45; P.deaths++; G.lives--; fade(true); }
  if (P.dead) {
    P.dead -= dt;
    if (P.dead <= 0) {
      P.dead = 0; level.reset(); place(P.safe);
      if (G.lives <= 0) { G.over = true; panel('over'); } else fade(false);
    }
  }
  if (!P.won && P.grounded && P.z < level.finish.z + 0.5 && Math.abs(P.y - level.finish.y) < 0.1) { P.won = 1.3; P.spin = 0; }
  if (P.won > 0.01) { P.won = Math.max(0.01, P.won - dt); if (P.won === 0.01) panel('win'); }

  flo.root.position.set(P.x, P.y, P.z); flo.root.rotation.y = P.yaw;
  animateFlo(flo, { speed: Math.min(1, sp / SPEED), grounded: P.grounded, vy: P.vy, spin: P.spin, flip: P.flip, t: P.t }, dt);
  const g = ground(P.x, P.z, P.y + STEP);
  shadow.visible = !!g;
  if (g) {
    const k = Math.max(0.35, 1 - (P.y - gTop) * 0.16);
    shadow.position.set(P.x, gTop + 0.06, P.z); shadow.rotation.set(-Math.PI / 2, -Math.atan(g.bankAt(P.z)), 0); shadow.scale.set(k, k, k);
  }
}

// ---- camera: behind Flo, looking into the screen ----
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), tp = new THREE.Vector3(), tl = new THREE.Vector3();
let camY = 0, portrait = false;
function updateCamera(dt) {
  const lowest = P.safe.y - 2.5, y = Math.max(P.y, lowest);
  if (snapCam) camY = y;
  else if (P.grounded || y < camY) camY += (y - camY) * (1 - Math.exp(-(y < camY ? 10 : 5) * dt));
  else if (y - camY > 2.6) camY = y - 2.6;
  tp.set(P.x * 0.55, camY + (portrait ? 5.0 : 2.9), P.z + (portrait ? 9.5 : 5.0));
  tl.set(P.x * 0.8, camY + 1.3, P.z - 5);
  if (snapCam) { camPos.copy(tp); camLook.copy(tl); snapCam = false; }
  else { const k = 1 - Math.exp(-8 * dt); camPos.lerp(tp, k); camLook.lerp(tl, k); }
  camera.position.copy(camPos); camera.lookAt(camLook);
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
for (const k of ['Nuts', 'Wash', 'Time', 'Lives', 'Sec', 'Num', 'Bar']) hud[k] = $('h' + k);
const show = (k, v) => { if (shown[k] !== v) { shown[k] = v; hud[k].textContent = v; } };
const clock = () => { const t = Math.floor(G.time); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
function drawHud() {
  const s = level.sections[G.sec], pc = Math.round(100 * Math.max(0, Math.min(1, (s.z0 - P.z) / (s.z0 - s.z1))));
  show('Nuts', G.nuts); show('Wash', G.washers); show('Lives', '× ' + Math.max(0, G.lives)); show('Time', clock());
  show('Sec', s.name); show('Num', (G.sec + 1) + ' of ' + level.total);
  if (shown.Bar !== pc) { shown.Bar = pc; hud.Bar.style.width = pc + '%'; }
}
let toastTimer = 0;
function toast(msg, ms) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), ms || 1800); }
function fade(on) { $('fade').classList.toggle('on', on); }

// panel('pause' | 'over' | 'win') stops the game and shows the card; panel() closes it and carries on
let panelKind = '';
function panel(kind) {
  panelKind = kind || ''; G.paused = !!kind; input.enabled = running && !kind;
  $('panel').hidden = !kind;
  if (!kind) { input.takeJump(); input.takeSpin(); last = performance.now(); return; }
  const stats = 'Hex nuts ' + G.nuts + ' of ' + level.count[0] + ' · Washers ' + G.washers + ' of ' + level.count[1] + ' · Time ' + clock();
  const [title, text, main, alt] = {
    pause: ['Paused', level.sections[G.sec].name + ' · ' + stats, 'Resume', 'Restart level'],
    over: ['Out of lives', 'Flo goes back to the depot gate with ' + LIVES + ' lives.', 'Try again', ''],
    win: ['Tray run complete', stats + ' · Lives left ' + G.lives, 'Play again', ''],
  }[kind];
  $('pTitle').textContent = title; $('pText').textContent = text; $('pMain').textContent = main;
  $('pAlt').textContent = alt; $('pAlt').hidden = !alt;
  drawHud();
  if (!document.body.classList.contains('touch')) $('pMain').focus();
}
$('pMain').addEventListener('click', () => panelKind === 'pause' ? panel() : restart());
$('pAlt').addEventListener('click', restart);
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
function begin() {
  if (running) return;
  running = true; input.enabled = true;
  $('start').style.display = 'none'; document.body.classList.add('play');
  place(level.spawn, 0);
  setTimeout(() => $('keys').classList.add('off'), 12000);
  if (!TEST) { last = performance.now(); requestAnimationFrame(frame); }
}
$('play').addEventListener('click', () => {
  if (document.body.classList.contains('touch')) {
    try {
      const el = document.documentElement, p = el.requestFullscreen && el.requestFullscreen({ navigationUI: 'hide' });
      if (p && p.then) p.then(() => { try { const l = screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape'); if (l && l.catch) l.catch(() => {}); } catch (e) { /* not allowed here */ } }).catch(() => {});
    } catch (e) { /* not allowed here */ }
  }
  window.focus();
  begin();
});

if (TEST) {
  window.__flo = {
    P, G, solids, level, begin, restart, panel, info: renderer.info.render,
    sim(n, bot) { for (let i = 0; i < n && !G.paused; i++) { const c = bot ? bot() : {}; input.sim = c; if (c.jump) input.press('jump'); if (c.spin) input.press('spin'); tick(1 / 60); } },
    shot() { snapCam = true; draw(1); },
  };
}
