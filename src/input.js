// Keyboard, touch and gamepad controls. Read x/y (move), jumpHeld, grab (held), takeJump() and takeSpin() each frame.
export function createInput() {
  const st = { x: 0, y: 0, jumpHeld: false, grab: false, enabled: false, sim: null, device: '', onDevice: null };
  const keys = new Set(), $ = id => document.getElementById(id);
  let sx = 0, sy = 0, qJump = false, qSpin = false, qRestart = false;
  const GAME = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyN', 'KeyM', 'KeyE', 'KeyX', 'KeyR', 'KeyG', 'KeyF', 'ShiftLeft', 'ShiftRight'];
  const has = (a, b) => keys.has(a) || keys.has(b) ? 1 : 0;

  // which controls are in use, 'touch', 'keys' or 'pad': the words on screen follow it, and the on-screen stick and buttons hide while a pad is in use
  const coarse = matchMedia('(pointer: coarse)').matches;
  st.device = coarse ? 'touch' : 'keys';
  const use = d => { if (st.device !== d) { st.device = d; if (st.onDevice) st.onDevice(d); } };
  addEventListener('pointerdown', e => use(e.pointerType === 'touch' || e.pointerType === 'pen' ? 'touch' : 'keys'), true);
  addEventListener('keydown', e => { if (e.isTrusted !== false) use('keys'); }, true);

  addEventListener('keydown', e => {
    if (!st.enabled || !GAME.includes(e.code) || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'Space') qJump = true;
    if (e.code === 'KeyN' || e.code === 'KeyE' || e.code === 'KeyX') qSpin = true;   // N is the key shown on screen (James, 17 Dec 2026); E and X still work
    if (e.code === 'KeyR') qRestart = true;
  });
  addEventListener('keyup', e => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
  addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('touchmove', e => e.preventDefault(), { passive: false });

  // floating thumb stick: touch anywhere on the left half
  const zone = $('stickZone'), stick = $('stick'), knob = $('knob'), R = 46;
  let sid = null, ox = 0, oy = 0;
  const move = e => {
    let dx = e.clientX - ox, dy = e.clientY - oy;
    const d = Math.hypot(dx, dy);
    if (d > R) { dx *= R / d; dy *= R / d; }
    knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
    if (d < 8) { sx = sy = 0; } else { sx = dx / R; sy = -dy / R; }
  };
  const end = e => {
    if (e.pointerId !== sid) return;
    sid = null; sx = sy = 0;
    knob.style.transform = ''; stick.style.left = stick.style.top = stick.style.bottom = '';
  };
  zone.addEventListener('pointerdown', e => {
    if (sid !== null) return;
    sid = e.pointerId; ox = e.clientX; oy = e.clientY;
    try { zone.setPointerCapture(sid); } catch (err) { /* older browsers */ }
    stick.style.left = (ox - 60) + 'px'; stick.style.top = (oy - 60) + 'px'; stick.style.bottom = 'auto';
    move(e);
  });
  zone.addEventListener('pointermove', e => { if (e.pointerId === sid) move(e); });
  zone.addEventListener('pointerup', end);
  zone.addEventListener('pointercancel', end);

  // right-hand buttons. A thumb can roll from one button onto the next without lifting (Jump, then across to Grab),
  // and a button stays held if the thumb drifts off it, until the thumb lifts.
  const BTNS = ['bJump', 'bSpin', 'bGrab'], ptr = new Map();   // pointer id -> { on: the button under it, jumped: it has pressed Jump }
  const under = (x, y) => {
    let best = '', bd = 10;
    for (const id of BTNS) { const r = $(id).getBoundingClientRect(), d = Math.hypot(x - r.left - r.width / 2, y - r.top - r.height / 2) - r.width / 2; if (d < bd) { bd = d; best = id; } }
    return best;
  };
  const go = (p, id) => {
    if (!id || p.on === id) return;
    if (p.on) $(p.on).classList.remove('down');
    p.on = id; $(id).classList.add('down');
    if (id === 'bJump') { qJump = true; p.jumped = true; } else if (id === 'bSpin') qSpin = true;
  };
  for (const id of BTNS) $(id).addEventListener('pointerdown', e => {
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ }
    const p = { on: '', jumped: false };
    ptr.set(e.pointerId, p); go(p, id);
  });
  addEventListener('pointermove', e => { const p = ptr.get(e.pointerId); if (p) go(p, under(e.clientX, e.clientY)); });
  const lift = e => { const p = ptr.get(e.pointerId); if (p) { $(p.on).classList.remove('down'); ptr.delete(e.pointerId); } };
  addEventListener('pointerup', lift); addEventListener('pointercancel', lift);
  const thumb = f => { for (const p of ptr.values()) if (f(p)) return true; return false; };

  // Gamepad, with the buttons where a standard pad has them: the left stick or the D-pad moves; the bottom button (A, or Cross) jumps; the left and right ones (X and B, or Square and Circle) spin;
  // any shoulder button or trigger, or the top button (Y, or Triangle), grabs while it is held; Start pauses. A browser only shows a pad to the page once a button on it has been pressed.
  // The pad in use is the one whose button was pressed last. Sticks are read from that pad only, so that a device which only looks like a pad (some phones have one) can never steer Flo.
  // scan() looks at the pads. During play it queues jumps, spins and the pause; on the start screen and on a card it answers with what was pressed instead:
  // 'ok' (bottom button), 'back' (right button), 'start', and 'next' / 'prev' as the stick or D-pad is pushed down or right / up or left.
  const DEAD = 0.22, FULL = 0.9, B = { jump: 1, back: 2, spin: 4 | 2, grab: 8 | 16 | 32 | 64 | 128, start: 512, up: 4096, down: 8192, left: 16384, right: 32768 };
  const pad = st.pad = { on: false, x: 0, y: 0, jump: false, grab: false, id: '' }, masks = {}, acts = [];
  let cur = -1, nav = 0, qPause = false, qLost = false, qHit = false;
  st.scan = () => {
    acts.length = 0;
    let g = null, gm = 0, hit = 0;
    try {
      const list = navigator.getGamepads ? navigator.getGamepads() : [];
      for (let k = 0; k < list.length; k++) {
        const p = list[k];
        if (!p || !p.connected) continue;
        let m = 0;
        for (let i = 0; i < 16 && i < p.buttons.length; i++) if (p.buttons[i].pressed || p.buttons[i].value > 0.5) m |= 1 << i;
        const fresh = m & ~(masks[p.index] || 0);
        masks[p.index] = m;
        if (fresh) { cur = p.index; hit = fresh; }
        if (p.index === cur) { g = p; gm = m; }
      }
    } catch (e) { /* this page is not allowed to see gamepads */ }
    if (!g) {
      if (pad.on) { pad.on = pad.jump = pad.grab = false; pad.x = pad.y = 0; cur = -1; nav = 0; qLost = true; if (st.device === 'pad') use(coarse ? 'touch' : 'keys'); }
      return acts;
    }
    if (g.index !== cur) hit = 0;
    let x = g.axes[0] || 0, y = -(g.axes[1] || 0);
    const l = Math.hypot(x, y);
    if (l < DEAD) x = y = 0; else { const k = Math.min(1, (l - DEAD) / (FULL - DEAD)) / l; x *= k; y *= k; }   // nothing near the middle, everything by nine tenths of the way out
    x += (gm & B.right ? 1 : 0) - (gm & B.left ? 1 : 0); y += (gm & B.up ? 1 : 0) - (gm & B.down ? 1 : 0);
    pad.on = true; pad.id = g.id || ''; pad.x = x; pad.y = y; pad.jump = !!(gm & B.jump); pad.grab = !!(gm & B.grab);
    if (hit) qHit = true;
    if (hit || l >= DEAD) use('pad');
    // the stick as a menu key: it counts once each time it is pushed over, and one already held over when a card comes up does not count
    const way = x > 0.6 || y < -0.6 ? 1 : x < -0.6 || y > 0.6 ? -1 : 0, turned = way !== nav && way !== 0;
    nav = way;
    if (st.enabled) {
      if (hit & B.jump) qJump = true;
      if (hit & B.spin) qSpin = true;
      if (hit & B.start) qPause = true;
    } else {
      if (turned) acts.push(way > 0 ? 'next' : 'prev');
      if (hit & B.jump) acts.push('ok');
      if (hit & B.back) acts.push('back');
      if (hit & B.start) acts.push('start');
    }
    return acts;
  };
  // a buzz on the pad in use, if it can: ms long, the heavy motor and the light one from 0 to 1
  st.rumble = (ms, strong, weak) => {
    if (st.device !== 'pad' || !pad.on) return;
    try {
      let a = null;
      for (const g of navigator.getGamepads()) if (g && g.index === cur) a = g.vibrationActuator;
      const p = a && a.playEffect && a.playEffect('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: strong, weakMagnitude: weak });
      if (p && p.catch) p.catch(() => {});
    } catch (e) { /* this pad cannot */ }
  };

  st.poll = () => {
    if (st.sim) { st.x = st.sim.x || 0; st.y = st.sim.y || 0; st.jumpHeld = !!st.sim.held; st.grab = !!st.sim.grab; return; }
    st.scan();
    let x = sx + has('ArrowRight', 'KeyD') - has('ArrowLeft', 'KeyA') + pad.x;
    let y = sy + has('ArrowUp', 'KeyW') - has('ArrowDown', 'KeyS') + pad.y;
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    st.x = x; st.y = y; st.jumpHeld = thumb(p => p.jumped) || keys.has('Space') || pad.jump;
    st.grab = thumb(p => p.on === 'bGrab') || has('KeyM', 'KeyG') + has('KeyF', 'ShiftLeft') + has('ShiftRight', 'ShiftRight') > 0 || pad.grab;   // M is the key shown on screen (James, 17 Dec 2026); G, F and Shift still work, but tapping Shift over and over sets off Sticky Keys on Windows
  };
  st.takeJump = () => { const v = qJump; qJump = false; return v; };
  st.takeSpin = () => { const v = qSpin; qSpin = false; return v; };
  st.takeRestart = () => { const v = qRestart; qRestart = false; return v; };
  st.takePause = () => { const v = qPause; qPause = false; return v; };   // Start was pressed on the pad
  st.takeHit = () => { const v = qHit; qHit = false; return v; };       // a button on the pad has just gone down
  st.takeLost = () => { const v = qLost; qLost = false; return v; };     // the pad in use has gone (switched off, or out of range)
  st.press = k => { if (k === 'jump') qJump = true; else if (k === 'spin') qSpin = true; };
  return st;
}
