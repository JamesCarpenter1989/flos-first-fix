// Sounds, all made in code with the Web Audio API: there are no sound files.
// Nothing plays until start() has been called from a tap or a key press (browsers insist on that).
// play(name, a, b) = a one-off sound. loop(name, v) = how loud a continuous sound (the drum's rumble, a live cable's hum, the wind) should be now, 0 to 1.
// Phone speakers give almost nothing below about 400 Hz, so every sound has something above that: a thump is a low note plus a band of noise.
// Pass a context of your own (the test does: one that renders faster than real time) and it is used straight away with no limits.
export function createSound(given) {
  let ctx = null, out = null, bus = null, noise = null, voices = 0, at = 0, on = true, chirpAt = 0, combo = 0, comboT = -9, lvl = 1;
  const MAX = given ? 1e9 : 28;   // sounds going at once: past that, new ones are dropped
  const last = {}, loops = {}, rnd = k => Math.random() * k;
  const GAP = { step: 0.08, nut: 0.025, clack: 0.1, land: 0.08 };   // the least time between two of the same sound (0.04 s if not listed)
  // The mix: how loud each sound is against the recipe below (1 if not listed), and the continuous ones. Set with the test's audit, which measures each one; nobody has listened to them yet.
  const MASTER = 1, VOL = { step: 4.5, jump: 1.1, jump2: 1.3, spin: 3.4, nut: 1.2, washer: 1.5, gold: 1.8, smash: 1.65, grab: 1.6, squash: 1.25, letgo: 5, snap: 1.2, rattle: 2.8, drop: 2, shock: 1.15, sizzle: 1.4, fall: 1.4, chocks: 1.5, clack: 1.25, jam: 0.7, checkpoint: 1.7, over: 1.7, click: 1.6, chirp: 1.4 };
  const LOOPS = ['rumble', 'hum', 'wind'];
  try { on = localStorage.getItem('flo.sound') !== '0'; } catch (e) { /* no storage here */ }

  function init(c) {
    ctx = c;
    const comp = c.createDynamicsCompressor();   // keeps a pile-up of sounds from distorting
    comp.threshold.value = -10; comp.knee.value = 6; comp.ratio.value = 8; comp.attack.value = 0.004; comp.release.value = 0.2;
    out = c.createGain(); bus = c.createGain(); out.gain.value = on ? MASTER : 0;
    bus.connect(out); out.connect(comp); comp.connect(c.destination);
    noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // the continuous sounds run all the time at no volume. Each is a list of [volume control, its share].
    const hiss = (type, f, q, via) => { const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(); s.buffer = noise; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(via || bus); s.start(0, rnd(1.5)); return g; };
    const osc = (type, f, via) => { const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f; g.gain.value = 0; o.connect(g); g.connect(via || bus); o.start(); return g; };
    const buzz = c.createBiquadFilter(); buzz.type = 'highpass'; buzz.frequency.value = 500; buzz.connect(bus);
    loops.rumble = { v: 0, n: [[hiss('lowpass', 300, 0.7), 0.3], [hiss('bandpass', 640, 1.1), 0.42], [osc('sine', 62), 0.12]] };
    loops.hum = { v: 0, n: [[osc('sawtooth', 100, buzz), 0.095], [osc('sawtooth', 151, buzz), 0.03], [hiss('bandpass', 3800, 1.2), 0.05]] };
    loops.wind = { v: 0, n: [[hiss('bandpass', 450, 0.5), 0.05]] };
  }

  // one voice: a source, through a filter if there is one, with a quick attack and a decay
  function voice(src, via, t, dur, vol, a, off) {
    const g = ctx.createGain();
    g.gain.value = 0.0001;   // a volume control starts at full: without this, a sound booked for a moment from now lets its first instant through at full volume, which is a click (the test's audit caught it)
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * lvl), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dur);
    if (via) { src.connect(via); via.connect(g); } else src.connect(g);
    g.connect(out);
    src.start(t, off); src.stop(t + a + dur + 0.03);
    voices++; src.onended = () => { voices--; g.disconnect(); };
  }
  // a note that slides from f0 to f1 (or stays, if f1 is 0), starting dt seconds from now
  function tone(type, f0, f1, dur, vol, dt = 0, a = 0.006) {
    if (voices >= MAX) return;
    const t = ctx.currentTime + at + dt, o = ctx.createOscillator();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + a + dur);
    voice(o, null, t, dur, vol, a);
  }
  // a burst of noise through a filter that slides from f0 to f1
  function hiss(type, f0, f1, q, dur, vol, dt = 0, a = 0.006) {
    if (voices >= MAX) return;
    const t = ctx.currentTime + at + dt, s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
    s.buffer = noise; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + a + dur);
    voice(s, f, t, dur, vol, a, rnd(1.5));
  }
  const NOTE = n => 523.25 * Math.pow(2, n / 12);   // n semitones above the C above middle C
  const SCALE = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16];
  // hex nuts picked up one after another climb a scale
  function ting(dt = 0) {
    const t = ctx.currentTime + at + dt;
    combo = t - comboT < 0.9 ? Math.min(combo + 1, SCALE.length - 1) : 0; comboT = t;
    const f = NOTE(12 + SCALE[combo]);
    tone('sine', f, 0, 0.17, 0.1, dt); tone('sine', f * 2.76, 0, 0.06, 0.035, dt); tone('triangle', f * 2, 0, 0.04, 0.03, dt);
  }

  const FX = {
    // footsteps: k = 0 concrete or timber, 1 cable tray, 2 wire basket
    step(k = 0) {
      if (k === 1) { tone('triangle', 620 + rnd(160), 420, 0.04, 0.05); hiss('bandpass', 2400, 1800, 4, 0.03, 0.06); }
      else if (k === 2) { tone('triangle', 1300 + rnd(500), 1100, 0.03, 0.035); hiss('bandpass', 4200, 3600, 5, 0.03, 0.05); }
      else { hiss('bandpass', 620 + rnd(120), 380, 1.2, 0.05, 0.09); tone('sine', 150, 90, 0.04, 0.05); }
    },
    jump() { tone('triangle', 330, 640, 0.13, 0.12); hiss('bandpass', 700, 1600, 1.5, 0.1, 0.04); },
    jump2() { tone('triangle', 494, 988, 0.15, 0.12); tone('sine', 988, 1480, 0.12, 0.05, 0.05); hiss('bandpass', 900, 3200, 1.2, 0.16, 0.06); },
    // v = how hard he came down, 0 to 1
    land(v = 0.5) { hiss('bandpass', 700, 300, 1, 0.07, 0.06 + 0.14 * v); tone('sine', 190, 80, 0.08, 0.05 + 0.12 * v); },
    spin() { hiss('bandpass', 380, 2600, 2.2, 0.2, 0.14); hiss('bandpass', 2600, 520, 2.2, 0.22, 0.1, 0.2); tone('sine', 300, 760, 0.2, 0.04); },
    nut() { ting(); },
    washer() { tone('sine', NOTE(19), 0, 0.14, 0.1); tone('sine', NOTE(24), 0, 0.3, 0.1, 0.09); tone('sine', NOTE(24) * 2.4, 0, 0.1, 0.03, 0.09); },
    gold() { [12, 16, 19, 24, 28].forEach((n, i) => { tone('triangle', NOTE(n), 0, i === 4 ? 0.7 : 0.16, 0.1, i * 0.09); tone('sine', NOTE(n) * 2, 0, i === 4 ? 0.5 : 0.1, 0.04, i * 0.09); }); },
    // a crate goes to splinters: v = how loud (1 = Flo's spin; less when the drum does it further off), n = the fixings that jump out of it
    smash(v = 1, n = 0) {
      hiss('lowpass', 3600, 500, 0.8, 0.22, 0.3 * v); tone('square', 210, 70, 0.09, 0.07 * v);
      for (let i = 0; i < 4; i++) tone('triangle', 420 + rnd(520), 300, 0.045, 0.07 * v, 0.03 + rnd(0.16));
      for (let i = 0; i < n; i++) ting(0.12 + i * 0.09);
    },
    // a trapeze caught (a rusty one creaks), and let go of
    grab(rust) {
      tone('triangle', 660, 620, 0.12, 0.12); tone('sine', 1760, 0, 0.1, 0.05); hiss('bandpass', 3000, 2400, 5, 0.04, 0.1);
      if (rust) { tone('sawtooth', 190, 260, 0.28, 0.035, 0.05, 0.05); tone('sawtooth', 520, 430, 0.2, 0.02, 0.1, 0.04); }
    },
    letgo() { hiss('bandpass', 600, 2000, 1.4, 0.16, 0.08); },
    snap() { hiss('highpass', 2600, 2600, 0.7, 0.05, 0.22); tone('sawtooth', 1100, 160, 0.2, 0.12); tone('triangle', 330, 110, 0.3, 0.1, 0.03); },
    // rusty tray: it rattles as he steps on it, then drops away
    rattle() { for (let i = 0; i < 9; i++) tone('triangle', 520 + rnd(700), 0, 0.025, 0.05, i * 0.05 + rnd(0.02)); hiss('bandpass', 1700, 1500, 6, 0.45, 0.05); },
    drop() { hiss('bandpass', 1500, 400, 1.5, 0.5, 0.1); tone('triangle', 520, 140, 0.45, 0.06); },
    // a live cable has him, and the sizzle as he stands there charred
    shock() {
      tone('sawtooth', 110, 96, 0.7, 0.2, 0, 0.01); tone('square', 880, 620, 0.7, 0.05); hiss('highpass', 1800, 2400, 0.7, 0.7, 0.14);
      for (let i = 0; i < 12; i++) hiss('bandpass', 2500 + rnd(3500), 3000, 3, 0.03, 0.2, rnd(0.7));
    },
    sizzle() { hiss('highpass', 5200, 3000, 0.7, 0.6, 0.05); },
    fall() { tone('sine', 1040, 240, 0.5, 0.09); tone('triangle', 1050, 245, 0.5, 0.03); },
    // the drum: its chocks give way, it lands on the road, its battens clap on the road as it rolls (v = how near), it flattens him, it jams under the barrier
    chocks() { tone('square', 240, 120, 0.08, 0.09); hiss('lowpass', 2800, 600, 0.8, 0.18, 0.2); tone('sawtooth', 150, 210, 0.3, 0.05, 0.08, 0.06); },
    thump() { hiss('lowpass', 1400, 200, 0.8, 0.4, 0.5); tone('sine', 130, 48, 0.4, 0.4); tone('triangle', 420, 160, 0.12, 0.15); },
    clack(v = 1) { tone('triangle', 300 + rnd(60), 170, 0.05, 0.12 * v); hiss('bandpass', 1100, 700, 2, 0.05, 0.12 * v); },
    squash() { hiss('lowpass', 1800, 250, 0.9, 0.2, 0.45); tone('sine', 420, 70, 0.22, 0.3); tone('sine', 1300, 420, 0.3, 0.06, 0.16); },
    jam() { hiss('lowpass', 3200, 300, 0.8, 0.7, 0.5); tone('sine', 150, 45, 0.6, 0.4); tone('triangle', 392, 370, 0.5, 0.12); tone('triangle', 587, 560, 0.4, 0.08); tone('square', 260, 90, 0.15, 0.1); },
    checkpoint() { tone('triangle', NOTE(7), 0, 0.14, 0.11); tone('triangle', NOTE(14), 0, 0.4, 0.11, 0.11); tone('sine', NOTE(26), 0, 0.3, 0.03, 0.11); },
    over() { [7, 4, 0, -5].forEach((n, i) => tone('triangle', NOTE(n), NOTE(n) * 0.97, i === 3 ? 0.6 : 0.2, 0.11, i * 0.2)); },
    win() {
      [0, 4, 7, 12].forEach((n, i) => tone('triangle', NOTE(n), 0, 0.14, 0.1, i * 0.11));
      for (const n of [12, 16, 19, 24]) { tone('triangle', NOTE(n), 0, 0.9, 0.07, 0.46); tone('sine', NOTE(n) * 2, 0, 0.6, 0.02, 0.46); }
    },
    click() { tone('sine', 700, 880, 0.05, 0.07); },
    chirp() { const f = 2600 + rnd(1400), n = 2 + (rnd(3) | 0); for (let i = 0; i < n; i++) tone('sine', f, f * (1.15 + rnd(0.25)), 0.06, 0.02, i * 0.11); },
  };

  const S = {
    names: Object.keys(FX),
    get on() { return on; },
    get awake() { return !!ctx && ctx.state === 'running'; },   // it is making sound (a browser keeps it asleep until a tap or a key press)
    // call from a tap or a key press: makes the sound system, or wakes it
    start() {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!ctx && AC) { try { init(new AC()); } catch (e) { ctx = null; } }
      if (ctx && ctx.state !== 'running' && ctx.resume) { try { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* not allowed yet */ } }   // some phones make it asleep even inside a tap
    },
    play(name, a, b) {
      if (S.log) S.log[name] = (S.log[name] || 0) + 1;   // the test counts what the game asks for
      if (!ctx || !on || (!given && ctx.state !== 'running')) return;
      const t = ctx.currentTime + at;
      if (t - (last[name] === undefined ? -9 : last[name]) < (GAP[name] || 0.04)) return;
      last[name] = t; lvl = VOL[name] || 1; FX[name](a, b);
    },
    loop(name, v) {
      if (!ctx) return;
      const l = loops[name];
      v = Math.round(Math.max(0, Math.min(1, v)) * 40) / 40;
      if (l.v === v) return;
      l.v = v;
      for (const [g, w] of l.n) g.gain.setTargetAtTime(v * w, ctx.currentTime + at, 0.07);
    },
    // a bird now and then
    birds() { if (ctx && ctx.currentTime > chirpAt) { chirpAt = ctx.currentTime + 3 + rnd(8); S.play('chirp'); } },
    // the game is paused or over: the continuous sounds stop
    hush(h) { if (ctx) bus.gain.setTargetAtTime(h ? 0 : 1, ctx.currentTime, 0.05); },
    // the page has gone into the background, or come back
    sleep(s) { if (ctx && !given) { try { if (s) ctx.suspend(); else ctx.resume(); } catch (e) { /* not allowed here */ } } },
    toggle() {
      on = !on;
      try { localStorage.setItem('flo.sound', on ? '1' : '0'); } catch (e) { /* no storage here */ }
      if (ctx) out.gain.setTargetAtTime(on ? MASTER : 0, ctx.currentTime, 0.03);
      return on;
    },
    // For the test, which cannot listen: every sound played once into a context that renders faster than real time.
    // Answers { name: [its loudest point (1 = the most a speaker can take), its average level, how much of that a phone speaker would give (the part above 400 Hz)] }.
    async audit() {
      const SLOT = 1.6, rate = 44100, names = [...S.names, ...LOOPS], off = new OfflineAudioContext(1, Math.ceil(rate * SLOT * names.length), rate), e = createSound(off);
      names.forEach((n, i) => {
        e.at(i * SLOT);
        if (i < S.names.length) e.play(n, n === 'grab' ? true : undefined, n === 'smash' ? 2 : undefined);
        else { e.loop(n, 1); e.at(i * SLOT + 1.1); e.loop(n, 0); }
      });
      const d = (await off.startRendering()).getChannelData(0), res = {}, k = 1 / (1 + 2 * Math.PI * 400 / rate);
      names.forEach((n, i) => {
        let peak = 0, sum = 0, hi = 0, y = 0, px = 0;
        const i0 = Math.floor(i * SLOT * rate), i1 = i0 + Math.floor(1.2 * rate);
        for (let j = i0; j < i1; j++) { const x = d[j]; y = k * (y + x - px); px = x; peak = Math.max(peak, Math.abs(x)); sum += x * x; hi += y * y; }
        res[n] = [+peak.toFixed(3), +Math.sqrt(sum / (i1 - i0)).toFixed(4), +Math.sqrt(hi / (i1 - i0)).toFixed(4)];
      });
      return res;
    },
  };
  if (given) { init(given); on = true; out.gain.value = MASTER; S.at = t => { at = t; }; }
  return S;
}
