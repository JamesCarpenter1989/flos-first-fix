// Keyboard and touch controls. Read x/y (move), jumpHeld, grab (held), takeJump() and takeSpin() each frame.
export function createInput() {
  const st = { x: 0, y: 0, jumpHeld: false, grab: false, enabled: false, sim: null };
  const keys = new Set(), $ = id => document.getElementById(id);
  let sx = 0, sy = 0, qJump = false, qSpin = false, qRestart = false;
  const GAME = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyX', 'KeyR', 'KeyG', 'KeyF', 'ShiftLeft', 'ShiftRight'];
  const has = (a, b) => keys.has(a) || keys.has(b) ? 1 : 0;

  addEventListener('keydown', e => {
    if (!st.enabled || !GAME.includes(e.code) || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'Space') qJump = true;
    if (e.code === 'KeyE' || e.code === 'KeyX') qSpin = true;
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

  st.poll = () => {
    if (st.sim) { st.x = st.sim.x || 0; st.y = st.sim.y || 0; st.jumpHeld = !!st.sim.held; st.grab = !!st.sim.grab; return; }
    let x = sx + has('ArrowRight', 'KeyD') - has('ArrowLeft', 'KeyA');
    let y = sy + has('ArrowUp', 'KeyW') - has('ArrowDown', 'KeyS');
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    st.x = x; st.y = y; st.jumpHeld = thumb(p => p.jumped) || keys.has('Space');
    st.grab = thumb(p => p.on === 'bGrab') || has('KeyG', 'KeyF') + has('ShiftLeft', 'ShiftRight') > 0;   // G is the key shown on screen: tapping Shift over and over sets off Sticky Keys on Windows
  };
  st.takeJump = () => { const v = qJump; qJump = false; return v; };
  st.takeSpin = () => { const v = qSpin; qSpin = false; return v; };
  st.takeRestart = () => { const v = qRestart; qRestart = false; return v; };
  st.press = k => { if (k === 'jump') qJump = true; else if (k === 'spin') qSpin = true; };
  return st;
}
