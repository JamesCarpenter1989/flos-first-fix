// Keyboard and touch controls. Read x/y (move), jumpHeld, takeJump() and takeSpin() each frame.
export function createInput() {
  const st = { x: 0, y: 0, jumpHeld: false, enabled: false, sim: null };
  const keys = new Set(), $ = id => document.getElementById(id);
  let sx = 0, sy = 0, tHeld = false, qJump = false, qSpin = false, qRestart = false;
  const GAME = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyX', 'KeyR', 'ShiftLeft', 'ShiftRight'];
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

  const btn = (id, down, up) => {
    const b = $(id);
    b.addEventListener('pointerdown', e => {
      e.preventDefault();
      try { b.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ }
      b.classList.add('down'); down();
    });
    const u = () => { b.classList.remove('down'); if (up) up(); };
    b.addEventListener('pointerup', u); b.addEventListener('pointercancel', u);
  };
  btn('bJump', () => { qJump = true; tHeld = true; }, () => { tHeld = false; });
  btn('bSpin', () => { qSpin = true; });
  btn('bGrab', () => {});

  st.poll = () => {
    if (st.sim) { st.x = st.sim.x || 0; st.y = st.sim.y || 0; st.jumpHeld = !!st.sim.held; return; }
    let x = sx + has('ArrowRight', 'KeyD') - has('ArrowLeft', 'KeyA');
    let y = sy + has('ArrowUp', 'KeyW') - has('ArrowDown', 'KeyS');
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    st.x = x; st.y = y; st.jumpHeld = tHeld || keys.has('Space');
  };
  st.takeJump = () => { const v = qJump; qJump = false; return v; };
  st.takeSpin = () => { const v = qSpin; qSpin = false; return v; };
  st.takeRestart = () => { const v = qRestart; qRestart = false; return v; };
  st.press = k => { if (k === 'jump') qJump = true; else if (k === 'spin') qSpin = true; };
  return st;
}
