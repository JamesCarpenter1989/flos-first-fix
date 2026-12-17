"""Headless check: a bot plays the level, frames are captured into one contact sheet, then trapezes, bridges, the drum chase, the gold clamp, checkpoints, lives, game over, the sounds and the frame-rate watch are checked."""
import json, os, threading, http.server, socketserver
from playwright.sync_api import sync_playwright
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# The bot follows the solids in order. It jumps only where there is a gap or a step, and double jumps for long gaps and high steps.
# Where trapezes hang between two solids it plays like one thumb on a phone: one button at a time, never Jump and Grab together, and no steering sideways at all (the game has to line him up).
# It lets go of each trapeze on the forward swing at the angle __rel (or at the top of the swing if it never gets that far), and its thumb is off the button for 0.15 s.
# __mode: 'hold' = hold Grab and let Flo leap by himself. 'react' = press Grab 0.2 s after the bar starts to glow. 'manual' = a short tap on Jump at the edge, then Grab 0.2 s later.
# 'tap' = a quick tap on Grab 0.2 s after the bar starts to glow, never a hold. __wait = frames the thumb is off the button after letting go (9, or more for a slow thumb). __stick = how far the stick is pushed.
# On the basket bridges it taps Spin when a crate is close, jumps a cable lying across the basket __jd metres before it (__tapj = a quick tap, which is a short hop),
# and stops for hanging cables until they have gone dark, as a person would. Crates, the gold clamp's side branch and the van are left out of the list of solids it follows.
# In the drum chase the camera faces Flo, so the bot pulls the stick down and steers the other way round. __late = frames after the camera turns for which it is still pushing up, as a surprised thumb would be.
# __je = how far before an edge it jumps. __nospin = it jumps crates and never spins.
BOT = r"""
(() => { const F = window.__flo, S = F.solids.filter(s => !s.crate && !s.side), TR = F.level.traps, CR = F.level.crates, SP = F.level.sparks, D = F.level.drum, P = F.P, G = F.G; let cur = 0, wait = 0, seen = 0, down = false, jt = -1, tap = 0, tapped = false, over = false, rt = 0, ls = 0;
  window.__late = 0; window.__je = 0.55; window.__nospin = false; window.__near = 99; window.__D = D; window.__secs = [];
  window.__BC = CR.filter(b => !b.chase && b.cz < F.level.starts[1].spawn.z); window.__CC = CR.filter(b => b.chase);   // the crates on the bridges, and in the chase
  window.__jd = 1.7; window.__tapj = false; window.__CR = CR; window.__SP = SP; const cl = (v, a, b) => Math.max(a, Math.min(b, v));
  window.__T = TR; window.__rel = 0.55; window.__mode = 'hold'; window.__wait = 9; window.__stick = 1; window.__cur = () => cur;
  window.__bot = () => {
    if (G.sec > ls) { window.__secs[ls] = [G.nuts, G.washers]; ls = G.sec; }   // what he had at the end of each section, first run
    if (D.state === 'roll') window.__near = Math.min(window.__near, +(D.z - P.z).toFixed(2));
    const on = P.grounded ? S.indexOf(P.ground) : -1;
    if (on >= 0) cur = on;
    const c = S[cur], last = cur === S.length - 1, n = S[Math.min(cur + 1, S.length - 1)];
    const cc = c.cxAt(P.z - 1), nx = n.cxAt(n.maxZ - 0.6), gap = c.minZ - n.maxZ;
    const rise = n.topAt(nx, n.maxZ) - c.topAt(c.cxAt(c.minZ), c.minZ), hop = !last && (gap > 0.3 || Math.abs(rise) > 0.3);
    const tr = TR.filter(t => t.pz < c.minZ && t.pz > n.maxZ);
    if (P.grounded) over = false;
    const tx = over ? c.cxAt(P.z - 1.5) : !P.grounded ? nx : hop ? cl(nx, cc - c.hw + .5, cc + c.hw - .5) : cc;
    const o = { x: cl((tx - P.x) * 2.5, -1, 1), y: 1, held: true, jump: false, grab: false };
    if (tr.length) {
      const m = window.__mode; o.held = false;
      o.x = 0; o.y = window.__stick;
      if (P.hang) { const t = P.hang; wait = window.__wait; seen = 0; down = false; jt = -1; o.grab = m !== 'tap' && !((t.om > 0 && t.th >= window.__rel) || (t.th > 0.2 && t.om <= 0.05)); return o; }
      if (wait > 0) { wait--; return o; }
      if (m === 'react') { if (!down) { seen = P.reach ? seen + 1 : 0; down = seen >= 12; } o.grab = down; }
      else if (m === 'tap') { if (!down) { seen = P.reach ? seen + 1 : 0; if (seen >= 12) { down = true; tap = 4; } } o.grab = tap-- > 0; }
      else if (m === 'manual' && P.grounded) { if (P.z - c.minZ < 0.55) { o.jump = true; jt = 0; } }
      else if (m === 'manual' && jt >= 0) { jt++; o.held = jt < 5; o.grab = jt >= 12; }
      else o.grab = true;
      return o;
    }
    if (P.grounded) tapped = false;
    const sp = SP.find(s => P.z - s.z > 0.3 && P.z - s.z < 2.6 && Math.abs(P.x - s.x) < s.hw + 0.5);
    if (sp && sp.kind) { const ph = (P.t + sp.off) % 2.8; if (ph < 1.25 || ph > 2.1) o.y = 0; }
    else if (sp && P.grounded && P.z - sp.z < window.__jd) { o.jump = true; over = true; tapped = window.__tapj; }
    if (tapped) o.held = false;
    const cr = CR.find(b => !b.gone && Math.abs(b.cx - P.x) < 1.3 && P.z - b.cz > 0 && P.z - b.cz < 2.6);
    if (cr && window.__nospin) { if (P.grounded) o.jump = true; } else if (cr && P.z - cr.cz < 2) o.spin = true;
    if (hop && P.grounded && P.z - c.minZ < window.__je) o.jump = true;
    else if (hop && !P.grounded && P.jumps === 1 && P.vy < 0.5 && (rise > 1.6 || gap > 5)) o.jump = true;
    rt = G.rev ? rt + 1 : 0;
    if (G.rev) { if (rt <= window.__late) { o.x = 0; o.y = 1; } else { o.x = -o.x; o.y = -o.y; } }
    return o; };
  // tray pieces by kind, so the checks below survive changes to the course
  const T = S.filter(s => s.oneWay), SET = { tray: T, rust: T.filter(s => s.rust), rock: T.filter(s => s.rock), basket: T.filter(s => s.basket), road: T.filter(s => s.road) };
  window.__road = S.indexOf(SET.road[0]);
  window.__long = S.findIndex((s, i) => S[i + 1] && s.minZ - S[i + 1].maxZ > 6);   // the piece before the double-jump gap
  window.__u = (set, k) => { const s = SET[set][k]; return P.grounded && P.ground === s ? (s.maxZ - P.z) / s.len : -1; };
  window.__until = (cond, max) => { let i = 0; for (; i < max && !cond() && !G.paused; i++) F.sim(1, window.__bot); return i; };
  window.__st = () => ({ cur, z: +P.z.toFixed(1), deaths: P.deaths, won: P.won, nuts: G.nuts, washers: G.washers, lives: G.lives, time: +G.time.toFixed(1), sec: G.sec, paused: G.paused,
    panel: document.getElementById('panel').hidden ? '' : document.getElementById('pTitle').textContent + ' | ' + document.getElementById('pText').textContent });
  // stand Flo in sparking cable k: when it is live, and for a hanging one also when it is dark. Each answer is how many lives that cost (1 then 0).
  window.__zap = k => { const s = SP[k], out = [s.kind]; for (const live of s.kind ? [true, false] : [true]) { F.restart({ i: 1, got: '', test: 1 });
    for (let n = 0; n < 400 && (s.live !== live || s.warn); n++) F.sim(1); const d = P.deaths; P.x = s.x; P.z = s.z; P.y = s.y + 0.02; P.vx = P.vy = P.vz = 0; F.sim(3); out.push(P.deaths - d); } return out; };
  // the whole shock: the stages it goes through, that the current holds him still, and where and how he comes back
  window.__shock = () => { const s = SP[0]; F.restart({ i: 1, got: '', test: 1 }); F.sim(5); P.x = s.x; P.z = s.z; P.y = s.y + 0.02; const seen = []; let moved = 0;
    for (let i = 0; i < 110; i++) { F.sim(1, () => ({ y: 1, x: 1 })); if (!seen.includes(P.shock)) seen.push(P.shock); if (P.shock === 2) moved = Math.max(moved, Math.hypot(P.z - s.z, P.x - s.x)); }
    return { stages: seen, moved_while_held: +moved.toFixed(2), lives: G.lives, back_at: +P.z.toFixed(1), fade: document.getElementById('fade').className }; };
  // run at the first crate without spinning (it should stop him), then spin
  window.__crate = () => { F.restart({ i: 1, got: '', test: 1 }); const b = window.__BC[0]; F.sim(150, () => ({ y: 1 })); const stuck = [+(P.z - b.cz).toFixed(2), b.gone, G.nuts];
    F.sim(1, () => ({ y: 1, spin: true })); F.sim(60, () => ({ y: 1 })); return { stopped_at: stuck, after_spin: [b.gone, G.nuts, +(P.z - b.cz).toFixed(1)] }; };
  // put Flo's hands on trapeze k of the rusty or the plain ones and hold Grab for n frames, pushing the stick by y
  window.__hang = (rust, k, n, y) => { const t = TR.filter(t => t.rust === rust)[k]; if (!P.hang) { P.x = t.px; P.z = t.pz + 0.3; P.y = t.by - 2.05; P.vx = P.vy = P.vz = 0; P.grounded = false; }
    F.sim(n, () => ({ grab: true, y: y || 0 })); return { hanging: !!P.hang, snapped: t.snapped, lives: G.lives, th: +t.th.toFixed(2) }; };
  // throw Flo off the side and wait for the fall to cost a life
  window.__drop = () => { const d = P.deaths; P.x += 30; P.grounded = false; for (let i = 0; i < 600 && P.deaths === d; i++) F.sim(1); F.sim(40); return G.lives; };
  // the depot: the first message, and the first crate stops him if he does not spin
  window.__depot = () => { F.restart(); const b = CR[0]; F.sim(4); const tip = document.getElementById('toast').textContent; window.__until(() => P.z < b.cz + 4, 900); F.sim(120, () => ({ y: 1 }));
    return { tip, stopped_at: [+(P.z - b.cz).toFixed(2), b.gone], lives: G.lives }; };
  // the drum: do nothing once it has come down and it must flatten him, and he comes back at the start of the drum chase (its checkpoint) with the drum back on its gantry.
  // Then run part-way down the road jumping the crates, so the drum smashes them, and stop: flattened again, back at the start again, and the crates are back with their nuts inside. Then on to the van.
  window.__squash = () => { F.restart({ i: 2, got: '', test: 1 }); const out = {}; window.__until(() => G.rev, 900); F.sim(340);
    const CC = window.__CC, loose = () => F.level.pickups.filter(p => p.home && p.home.chase && !p.got && !p.box).length, nuts0 = G.nuts;
    out.first = { lives: G.lives, rev: G.rev, drum: D.state, z: +P.z.toFixed(1), start: D.spawn.z };
    window.__nospin = true; window.__until(() => window.__u('road', 2) > 0.5, 2500); window.__nospin = false;
    const z0 = P.z, l = G.lives, had = G.nuts; let flat = false, smashed = 0, out_of_crates = 0; for (let i = 0; i < 400 && G.lives === l; i++) { F.sim(1); flat = flat || P.flat; smashed = Math.max(smashed, CC.filter(b => b.gone).length); out_of_crates = Math.max(out_of_crates, loose()); } F.sim(150);
    out.second = { lives: G.lives, flat, rev: G.rev, drum: D.state, z: [+z0.toFixed(1), +P.z.toFixed(1)], crates_smashed_then_back: [smashed, CC.filter(b => b.gone).length], nuts_out_then_back_in: [out_of_crates, loose()], kept_nuts: [had - nuts0, G.nuts - nuts0] };
    window.__until(() => G.paused, 4000); out.end = window.__st().panel.slice(0, 16) + ', lives ' + G.lives; return out; };
  // caught by the drum, a few frames on: for the picture
  window.__flat = () => { F.restart({ i: 2, got: '', test: 1 }); window.__until(() => G.rev, 900); for (let i = 0; i < 400 && !P.flat; i++) F.sim(1); F.sim(8); return P.flat; };
  // a fall in the chase: a life, and he is back at the start of the chase with the drum on its gantry, the same as when the drum catches him
  window.__cfall = () => { F.restart({ i: 2, got: '', test: 1 }); window.__until(() => window.__u('road', 3) > 0.3, 2500); const l = G.lives, z0 = P.z; window.__drop();
    return { lost: l - G.lives, rev: G.rev, drum: D.state, z: [+z0.toFixed(1), +P.z.toFixed(1)], start: D.spawn.z }; };
  // the gold clamp: the wall on the tower's edge stops him, the doorway lets him out along the plank to the ledge, and he can walk back
  window.__clamp = () => { F.restart({ i: 1, got: '', test: 1 }); const side = F.solids.filter(s => s.side), plank = side[2], ledge = side[3], tw = S.find(s => !s.oneWay && s.maxZ >= plank.maxZ && s.minZ <= plank.minZ), out = {};
    P.x = tw.cx; P.z = tw.maxZ - 1; P.y = tw.top; F.sim(90, () => ({ x: -1 })); out.wall_stops_him = [+(P.x - (tw.cx - tw.hw)).toFixed(2), G.lives];
    P.x = tw.cx; P.z = (plank.maxZ + plank.minZ) / 2; P.vx = 0; for (let i = 0; i < 200 && !G.clamp; i++) F.sim(1, () => ({ x: -1 })); F.sim(25);
    out.found = [G.clamp, P.ground === ledge, G.lives, document.getElementById('toast').textContent]; F.shot(); out.hud = !document.getElementById('hGold').hidden; window.__tw = tw; return out; };
  window.__clampBack = () => { const tw = window.__tw; for (let i = 0; i < 300 && P.x < tw.cx - 0.5; i++) F.sim(1, () => ({ x: 1 })); F.sim(25); return [P.ground === tw, G.lives, +(P.x - tw.cx).toFixed(1)]; };
  // stand Flo on tray piece k, part-way along, and leave him alone for n frames
  window.__stand = (set, k, u, n) => { const s = SET[set][k], z = s.maxZ - u * s.len, x = s.cxAt(z); P.x = x; P.z = z; P.y = s.topAt(x, z) + 0.05; P.vx = P.vy = P.vz = 0; F.sim(n); return [G.lives, P.deaths, G.paused]; };
})()
"""
SHOTS = [('gate', '__flo.P.z < 1.5'), ('crate1', '__flo.P.z < __CR[0].cz + 4.5'), ('spin', '__flo.P.spin > 0.4'), ('row', '__flo.P.z < __CR[1].cz + 4.5'), ('wall', '__cur() === 4 && __flo.P.jumps === 2'),
         ('rust', '__u("tray", 5) > 0.75'), ('gap', '__cur() === __long && __flo.P.jumps === 2 && __flo.P.vy < 3'), ('cheer', '__flo.G.cp && __flo.P.z < __flo.level.checkpoints[0].z - 1.6'),
         ('entry', '__flo.G.sec === 2 && __flo.P.z < __T[0].pz + 13'), ('cue', '__flo.P.reach'), ('grab', '__flo.P.hang === __T[0] && __T[0].th > 0.3'),
         ('fly', '__flo.P.lock === __T[3] && !__flo.P.hang && __flo.P.lockT < 0.25'), ('rusty', '__flo.P.hang === __T[6]'), ('chain', '__flo.P.hang === __T[15] && __T[15].th > 0.3'),
         ('crate', '__flo.G.sec === 3 && __flo.P.z < __BC[0].cz + 5'), ('basket', '__u("basket", 0) > 0.3'), ('low', '__u("basket", 1) > 0.34'), ('zap', '__u("basket", 2) > 0.22 && __SP[1].live'), ('crates', '__flo.P.z < __BC[1].cz + 4'),
         ('broken', '__u("basket", 3) > 0.5'), ('sway', '__u("basket", 6) > 0.3'), ('last', '__u("basket", 7) > 0.4'),
         ('arch5', '__flo.G.cp && __flo.G.cp.i === 1'), ('gantry', '__flo.P.z < __D.z + 6'), ('drop', '__D.state === "drop" && __D.vy < -4'), ('roll', '__D.state === "roll" && __D.v > 6'),
         ('cgap', '__cur() === __road && !__flo.P.grounded && __flo.P.vy < 2'), ('ccrate', '__flo.P.z < __CC[0].cz + 5'), ('crow', '__flo.P.z < __CC[1].cz + 6'), ('steps', '__u("road", 5) > 0.2'),
         ('pair', '__flo.P.z < __CC[4].cz + 6'), ('stuck', '__D.state === "stuck"'), ('van', '__flo.P.won > 0 && __flo.P.won < 0.9'), ('win', '__flo.G.paused')]
NEW = ['spin', 'cheer', 'grab', 'rusty', 'roll', 'van']   # shots with the stage 6 effects in them, which also go on a sheet of their own at full size
W, H = 844, 390
# the page is served from this machine, so that the saved checkpoint is kept between visits as it is on the real page
class Quiet(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=ROOT + '/dist', **k)
    def log_message(self, *a): pass
srv = socketserver.TCPServer(('127.0.0.1', 0), Quiet)
threading.Thread(target=srv.serve_forever, daemon=True).start()
HOME = 'http://127.0.0.1:%d/' % srv.server_address[1]
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': W, 'height': H}, has_touch=True, is_mobile=True)
    pg = ctx.new_page()
    logs = []
    pg.on('console', lambda m: logs.append(m.text) if m.type in ('error', 'warning') and 'ReadPixels' not in m.text else None)
    pg.on('pageerror', lambda e: logs.append('PAGEERROR ' + str(e)))
    failed = set(); pg.on('requestfailed', lambda r: failed.add(r.url.split('?')[0]))   # the font is fetched from Google, which the test blocks: that one is expected
    pg.route('**/*', lambda r: r.continue_() if r.request.url.startswith(HOME) else r.abort())
    def load(again=True):
        pg.reload(wait_until='domcontentloaded') if again else pg.goto(HOME + 'index.html#test', wait_until='domcontentloaded')
        pg.wait_for_function('window.__flo', timeout=15000)
    load(False)
    pg.evaluate('try { localStorage.clear() } catch (e) {}'); load()
    shots = []
    def shot(name):
        pg.evaluate('__flo.shot()'); f = ROOT + f'/test/{name}.png'; pg.screenshot(path=f); shots.append(f)
    first = pg.evaluate('document.getElementById("resume").disabled')   # nothing to resume on a first visit
    pg.screenshot(path=ROOT + '/test/start.png'); shots.append(ROOT + '/test/start.png')
    pg.evaluate('__flo.begin()'); pg.evaluate(BOT); pg.evaluate('__flo.S.log = {}')
    frames, drawn = 0, {}
    for name, cond in SHOTS:
        frames += pg.evaluate('__until(() => %s, 3000)' % cond); shot(name)
        if name in ('gate', 'rust', 'chain', 'last', 'roll', 'van'): drawn[name] = pg.evaluate('[__flo.info.calls, __flo.info.triangles]')   # draw calls and triangles in view at points along the course
    clean = pg.evaluate('Object.assign({}, __flo.S.log)')   # the sounds asked for in the clean run: there should be no falling whistle, shock or squash among them
    run = pg.evaluate('__st()'); run['by_section_nuts_washers'] = pg.evaluate('__secs'); run['drum_nearest'] = pg.evaluate('__near')
    run['missed_kind_x_y_z'] = pg.evaluate('__flo.level.pickups.filter(p => !p.got).map(p => [p.kind, +p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)])')
    info = pg.evaluate('({solids: __flo.solids.length, available: __flo.level.count})'); info['calls_triangles_at'] = drawn
    crates = [pg.evaluate('__CR.filter(b => b.gone).length'), pg.evaluate('__CR.length')]
    # the end of the run: the drum is jammed under the barrier, the best time is saved and the saved checkpoint is cleared; "Play again" puts everything back
    end = pg.evaluate('({drum: __D.state, at_barrier: Math.abs(__D.z - __D.stopZ) < 0.01, rev: __flo.G.rev, best: localStorage.getItem("flo.best"), checkpoint: localStorage.getItem("flo.checkpoint")})')
    pg.click('#pMain'); end['play_again'] = pg.evaluate('[__flo.G.rev, __D.state, +__flo.P.z.toFixed(1), __flo.G.nuts, __CR.filter(b => b.gone).length]')
    depot = pg.evaluate('__depot()')
    # checkpoint: a second run as far as the crates on the bridges; out of lives there brings him back to the canopy's checkpoint (there is none at the bridges) with what he had at it, and the crates he smashed after it are back
    pg.evaluate('__flo.restart()'); pg.evaluate('__until(() => __flo.G.cp && __flo.G.cp.i === 0 && __flo.P.z < __BC[2].cz - 3, 9000)')
    cp = {'saved': pg.evaluate('JSON.parse(localStorage.getItem("flo.checkpoint") || "null")'), 'bridge_crates_smashed': pg.evaluate('__BC.filter(b => b.gone).length'), 'lives': [pg.evaluate('__drop()') for _ in range(3)], 'over': pg.evaluate('__st()')['panel']}
    pg.click('#pMain'); cp['after'] = pg.evaluate('[+__flo.P.z.toFixed(1), __flo.level.checkpoints[0].spawn.z, __flo.G.lives, __flo.G.nuts, __flo.G.washers]'); cp['bridge_crates_back'] = pg.evaluate('__BC.filter(b => !b.gone).length')
    cp['saved'] = {k: (len(v) if k == 'got' else v) for k, v in (cp['saved'] or {}).items()}
    # how forgiving the trapezes are: the canopy from its checkpoint as far as the next one, in each way of pressing the buttons, letting go early, on time, and only at the top of each swing (9)
    sweep = {}
    # then a slow thumb (0.3 s off the button between bars) and a stick pushed only 60% of the way. Each must reach the bridges (1) with 3 lives.
    for mode, wait, stick in [(m, 9, 1) for m in ('hold', 'react', 'manual', 'tap')] + [('hold', 18, 1), ('manual', 18, 1), ('hold', 9, 0.6), ('tap', 9, 0.6)]:
        for rel in (0.3, 0.55, 9):
            pg.evaluate('window.__mode = "%s"; window.__rel = %s; window.__wait = %s; window.__stick = %s; __flo.restart({ i: 0, got: "" })' % (mode, rel, wait, stick)); pg.evaluate('__until(() => __flo.P.grounded && __flo.P.z < __flo.level.starts[1].z, 6000)')
            st = pg.evaluate('__st()'); sweep.setdefault('%s wait %s stick %s' % (mode, wait, stick), []).append([rel, st['lives'], st['nuts'], pg.evaluate('__flo.P.z < __flo.level.starts[1].z ? 1 : 0')])
    pg.evaluate('window.__mode = "hold"; window.__rel = 0.55; window.__wait = 9; window.__stick = 1')
    # the bridges from their start: full jumps and quick taps over the cables on the deck, early, on time and late. Each must reach the drum chase's checkpoint (1) with 3 lives.
    bridges = []
    for tapj, jd in [('false', 1.0), ('false', 1.7), ('false', 2.5), ('true', 1.0), ('true', 1.6), ('true', 2.2)]:
        pg.evaluate('window.__tapj = %s; window.__jd = %s; __flo.restart({ i: 1, got: "", test: 1 })' % (tapj, jd)); pg.evaluate('__until(() => __flo.G.paused || (__flo.G.cp && __flo.G.cp.i >= 1), 6000)')
        st = pg.evaluate('__st()'); bridges.append([tapj, jd, st['lives'], st['nuts'], st['washers'], st['time'], pg.evaluate('__flo.G.cp ? __flo.G.cp.i : -1')])
    pg.evaluate('window.__tapj = false; window.__jd = 1.7')
    # the drum chase from its checkpoint: pulling the stick down at once, and 0.33 s, 0.67 s and 1 s after the camera turns; jumping at the edges and 1.5 m early; spinning through crates or jumping them. Each must end on the finish card with 3 lives.
    chase = []
    for late, je, nospin in [(0, 0.55, 'false'), (20, 0.55, 'false'), (40, 0.55, 'false'), (60, 0.55, 'false'), (0, 1.5, 'false'), (20, 1.5, 'true'), (40, 0.55, 'true')]:
        pg.evaluate('window.__late = %s; window.__je = %s; window.__nospin = %s; window.__near = 99; __flo.restart({ i: 2, got: "", test: 1 })' % (late, je, nospin)); pg.evaluate('__until(() => __flo.G.paused, 4000)')
        st = pg.evaluate('__st()'); chase.append([late, je, nospin, st['lives'], st['nuts'], st['washers'], st['time'], pg.evaluate('__near'), st['panel'][:16]])
    pg.evaluate('window.__late = 0; window.__je = 0.55; window.__nospin = false')
    squash = pg.evaluate('__squash()'); cfall = pg.evaluate('__cfall()'); pg.evaluate('__flat()'); shot('flat')
    clamp = pg.evaluate('__clamp()'); f = ROOT + '/test/clamp.png'; pg.screenshot(path=f); shots.append(f); clamp['walks_back'] = pg.evaluate('__clampBack()')
    # live cables cost a life, dark ones do not; a crate stops him until he spins; standing still on the swaying basket costs a life
    zap = [pg.evaluate('__zap(%d)' % k) for k in range(pg.evaluate('__SP.length'))]
    crate = pg.evaluate('__crate()'); shock = pg.evaluate('__shock()')
    pg.evaluate('__flo.restart()'); sway = pg.evaluate('__stand("basket", 6, 0.5, 600)')
    # the Grab button lights up while a bar is in reach and Grab is not held
    pg.evaluate('__flo.restart({ i: 0, got: "" }); __flo.sim(1); for (let i = 0; i < 600 && !__flo.P.reach; i++) __flo.sim(1, () => ({ y: 1 })); __flo.shot()')
    hot = pg.evaluate('[__flo.P.reach, document.getElementById("bGrab").classList.contains("hot"), __flo.level.lit === __T[0]]')
    # trapezes: he can hang on a plain one as long as he likes and pump it with the stick; a rusty one snaps and drops him, which costs a life
    pg.evaluate('__flo.restart()')
    hang = [pg.evaluate('__hang(false, 0, 300)'), pg.evaluate('__hang(false, 0, 200, 1)')]
    pg.evaluate('__flo.restart()'); hang.append(pg.evaluate('__hang(true, 0, 95)')); shot('snap'); hang.append(pg.evaluate('__hang(true, 0, 300)'))
    # touch: a thumb pressed on Jump and rolled across to Grab holds Grab without lifting
    pg.evaluate('__flo.restart(); __flo.input.sim = null')
    def ev(kind, sel):
        return pg.evaluate('''([kind, sel]) => { const b = document.querySelector(sel), r = b.getBoundingClientRect(), i = __flo.input;
            (kind === 'pointerdown' ? b : window).dispatchEvent(new PointerEvent(kind, { pointerId: 7, pointerType: 'touch', bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
            i.poll(); return [i.jumpHeld, i.grab, i.takeJump()]; }''', [kind, sel])
    thumb = [ev('pointerdown', '#bJump'), ev('pointermove', '#bGrab'), ev('pointermove', '#stickZone'), ev('pointermove', '#bJump'), ev('pointerup', '#bJump')]
    # lives: standing still on a banked tray, a rusty tray and a see-saw should each cost a life, and the third ends the game
    pg.evaluate('__flo.restart()')
    lives = [pg.evaluate('__stand("tray", 2, 0.8, 300)'), pg.evaluate('__stand("rust", 0, 0.5, 300)'), pg.evaluate('__stand("rock", 0, 0.5, 600)')]
    over = pg.evaluate('__st()'); shot('over')
    pg.click('#pMain')
    again = pg.evaluate('__st()')
    # a fresh visit offers the saved checkpoint on the start screen, and starts there; the best time of the finished runs is shown
    heard = pg.evaluate('__flo.S.log')   # every sound the game asked for in all of the above, and how often
    pg.evaluate('__flo.restart({ i: 1, got: "", test: 1 })'); pg.evaluate('__until(() => __flo.G.cp && __flo.G.cp.i >= 1, 6000)')
    load()
    best = [pg.evaluate('document.getElementById("best").hidden'), pg.evaluate('document.getElementById("best").textContent')]
    pg.screenshot(path=ROOT + '/test/start2.png')
    CPS = '[...document.getElementById("cpList").children].filter(b => !b.hidden).map(b => b.textContent).join(" | ")'
    cp['start_button'] = [first, pg.evaluate('document.getElementById("resume").disabled'), pg.evaluate(CPS)]   # Start and Resume: Resume offers every checkpoint reached
    if not cp['start_button'][1]:
        pg.click('#resume'); cp['chooser'] = pg.evaluate('[document.getElementById("sMain").hidden, document.getElementById("sCps").hidden]')
        pg.click('#cpList button:last-child'); pg.evaluate('__flo.sim(2)'); cp['started_at'] = pg.evaluate('[+__flo.P.z.toFixed(1), __flo.G.nuts, __flo.G.lives]')
    # the skip button has gone; a checkpoint saved by the stage 5 build (three checkpoints: 0 canopy, 1 bridges, 2 drum chase) still offers the right place
    old = [pg.evaluate('!!document.getElementById("playSkip")')]
    for i in (0, 1, 2):
        pg.evaluate('localStorage.removeItem("flo.checkpoints"); localStorage.setItem("flo.checkpoint", JSON.stringify({ i: %d, nuts: 5, washers: 1, time: 60, got: "0".repeat(133) }))' % i); load()
        old.append(pg.evaluate(CPS))
    # the sounds, each played once into a context that renders faster than real time: [loudest point, average level, the part of that above 400 Hz]. None may be silent and none may reach 1.
    audit = pg.evaluate('__flo.S.audit()')
    quiet = [n for n, v in audit.items() if v[0] < 0.03 or v[2] < 0.25 * v[1]]; loud = [n for n, v in audit.items() if v[0] > 0.9]   # too quiet = hardly there at all, or nearly all of it too low for a phone speaker
    missing = [n for n in audit if n not in heard and n not in ('click', 'chirp', 'rumble', 'hum', 'wind')]
    # the sound button and a real tap on Play (which starts the sound system)
    pg.evaluate('localStorage.clear()'); load(); pg.click('#play'); pg.evaluate('__flo.sim(30, () => ({ y: 1 }))'); pg.evaluate('__flo.panel("pause")')
    snd = [pg.evaluate('__flo.S.on'), pg.evaluate('document.getElementById("pSound").textContent')]; pg.click('#pSound'); snd += [pg.evaluate('__flo.S.on'), pg.evaluate('document.getElementById("pSound").textContent'), pg.evaluate('localStorage.getItem("flo.sound")'), pg.evaluate('document.getElementById("pPerf").textContent')]
    pg.screenshot(path=ROOT + '/test/pause.png'); pg.click('#pSound')
    # the frame-rate watch. A device that manages 30 frames a second and then 58 once the picture is drawn with fewer pixels: one step down, and it stays there.
    # A device held at 30 whatever is drawn (a battery saver): one step down is tried, makes no difference, is undone, and it stops trying.
    def paced(seq):
        load(); pg.evaluate('for (let i = 0; i < 150; i++) __flo.pace(1 / 60)')
        for fps, n in seq: pg.evaluate('for (let i = 0; i < %d; i++) __flo.pace(1 / %d)' % (n, fps))
        r = pg.evaluate('__flo.perf()'); return [r['prI'], r['prLock'], round(r['ratio'], 2), round(1 / r['ft'])]
    pace = {'steady_60': paced([(60, 300)]), 'slow_then_fine': paced([(30, 90), (58, 300)]), 'still_slow_twice': paced([(30, 90), (40, 600)]), 'held_at_30': paced([(30, 500)])}
    # ---- gamepad. The browser's list of pads is replaced by the test's: a made-up Xbox pad, and a "ghost" (a device that only looks like a pad: sticks stuck hard over, no buttons), which must never do anything. ----
    PAD = r"""
(() => { const F = window.__flo, P = F.P, G = F.G, mk = (id, index) => ({ connected: true, mapping: 'standard', id, index, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) });
  const pad = window.__pad = mk('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', 0), ghost = window.__ghost = mk('uinput-fpc', 3);
  ghost.axes = [-1, -1, 0, 0]; window.__buzz = [];
  pad.vibrationActuator = { playEffect(kind, o) { window.__buzz.push([kind, o.duration, o.strongMagnitude, o.weakMagnitude]); return Promise.resolve('complete'); } };
  window.__pads = [];
  Object.defineProperty(navigator, 'getGamepads', { value: () => window.__pads, configurable: true });
  const btn = window.__btn = (i, d) => { const b = pad.buttons[i]; b.pressed = !!d; b.value = d ? 1 : 0; };
  window.__up = () => { for (let i = 0; i < 17; i++) btn(i, 0); pad.axes[0] = pad.axes[1] = 0; };
  // press button i for one look, then let it go for one look: one press as the game sees it
  window.__press = i => { btn(i, 1); F.real(1); btn(i, 0); F.real(1); };
  window.__sel = () => { const s = document.querySelector('.sel'); return s ? s.id : ''; };
  // The usual bot, playing through the pad: the stick is the left stick, a jump is a press of A (kept down while the bot would hold it, let go after landing so the next press is a new one,
  // and let go for a frame first if it is still down), a spin is X pressed over and over, Grab is RB held.
  let a = 0, want = false, sp = 0;
  window.__padBot = () => { const c = window.__bot();
    pad.axes[0] = c.x || 0; pad.axes[1] = -(c.y || 0);
    if (c.jump) want = true;
    if (want) { if (a > 0) a = 0; else { a = 1; want = false; } }
    else if (a > 0) { a++; if ((!c.held && a > 3) || (P.grounded && a > 6)) a = 0; }
    btn(0, a > 0);
    sp = c.spin ? sp + 1 : 0; btn(2, sp > 0 && (sp - 1) % 6 < 3);
    btn(5, !!c.grab); };
  window.__padRun = max => { let i = 0; for (; i < max && !G.paused; i++) F.real(1, window.__padBot); window.__up(); return i; };
})()
"""
    cls = "document.body.classList.contains('pad')"
    pg.evaluate('localStorage.clear()'); load(); pg.evaluate(BOT); pg.evaluate(PAD); pg.wait_for_timeout(700)
    pad = {}
    pad['ghost_only_device_running_padclass_tip'] = pg.evaluate("(() => { __pads = [__ghost]; __flo.real(8); return [__flo.input.device, __flo.isRunning(), %s, document.getElementById('padTip').hidden]; })()" % cls)
    # B wakes the pad on the start screen (the tip and the outline show, nothing starts); then A plays
    pad['start_B_device_running_tip_outlined'] = pg.evaluate("(() => { __pads = [__ghost, __pad]; __press(1); return [__flo.input.device, __flo.isRunning(), document.getElementById('padTip').textContent, __sel()]; })()")
    pg.screenshot(path=ROOT + '/test/padstart.png')
    pad['start_A_running_padclass_help'] = pg.evaluate("(() => { __press(0); return [__flo.isRunning(), %s, document.getElementById('keys').textContent, document.getElementById('keys').className, getComputedStyle(document.getElementById('touch')).transitionProperty]; })()" % cls)
    # the sound: started from the pad it may be asleep (no tap yet), and the note says so; a real key press wakes it, and the note stays away when the pad is picked up again
    pg.evaluate('__flo.shot()'); snd2 = [pg.evaluate('__flo.S.awake'), pg.evaluate('document.getElementById("snd").hidden')]
    pg.keyboard.press('ArrowLeft'); pg.wait_for_timeout(300); pg.evaluate('__flo.shot()'); snd2 += [pg.evaluate('__flo.input.device'), pg.evaluate('__flo.S.awake'), pg.evaluate('document.getElementById("snd").hidden')]
    pg.evaluate('__press(3); __flo.shot()'); snd2 += [pg.evaluate('__flo.input.device'), pg.evaluate('document.getElementById("snd").hidden')]
    pad['sound_awake_notehidden__key_awake_notehidden__pad_notehidden'] = snd2
    # this Chrome lets the sound start without a tap, so the note is checked by telling the game the sound is asleep: it shows; awake again, it goes
    pg.evaluate("Object.defineProperty(__flo.S, 'awake', { get: () => window.__asleep ? false : true, configurable: true }); window.__asleep = true; __flo.shot()"); note = [pg.evaluate('document.getElementById("snd").hidden'), pg.evaluate('document.getElementById("snd").textContent')]
    pg.screenshot(path=ROOT + '/test/padnote.png'); pg.evaluate('window.__asleep = false; __flo.shot()'); note.append(pg.evaluate('document.getElementById("snd").hidden')); pad['note_when_asleep_hidden_text_then_hidden'] = note
    # the words on screen for each make of pad, then for touch
    pad['words'] = pg.evaluate("""(() => { const out = {}, id0 = __pad.id, say = () => __flo.words('{move} · {jump} · {spin} · {grab} · {down}');
      for (const id of [id0, 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)', 'Generic USB Joystick']) { __pad.id = id; __press(3); out[id.slice(0, 14)] = say(); }
      __pad.id = id0; __press(3); out.first_message = (__flo.restart(), __flo.real(6), document.getElementById('toast').textContent); return out; })()""")
    # the stick: nothing near the middle, full by nine tenths out, and the D-pad
    pad['stick_x_y'] = pg.evaluate("""[[0.15, 0.1], [0, -1], [0.9, 0], [0.5, 0], [-1, 1]].map(([x, y]) => { __pad.axes[0] = x; __pad.axes[1] = y; __flo.input.poll(); return [+__flo.input.x.toFixed(2), +__flo.input.y.toFixed(2)]; })
      .concat([[12, 0, 1], [13, 0, -1], [14, -1, 0], [15, 1, 0]].map(([b]) => { __up(); __btn(b, 1); __flo.input.poll(); const r = [__flo.input.x, __flo.input.y]; __up(); return r; }))""")
    # the whole level played through the pad, from the gate
    pg.evaluate('__flo.restart(); __up()'); pframes = pg.evaluate('__padRun(14000)'); pst = pg.evaluate('__st()')
    pad['whole_level'] = {'frames': pframes, 'deaths': pst['deaths'], 'lives': pst['lives'], 'nuts': pst['nuts'], 'washers': pst['washers'], 'time': pst['time'], 'panel': pst['panel'][:16]}
    # the finish card with the pad: its main button is outlined; A pressed at once does nothing (it may be a jump being hammered), A after a moment plays again
    win = [pg.evaluate('__sel()')]; pg.evaluate('__press(0)'); win.append(pg.evaluate('__flo.G.paused')); pg.wait_for_timeout(700); pg.evaluate('__press(0)'); win += [pg.evaluate('__flo.G.paused'), pg.evaluate('+__flo.P.z.toFixed(1)')]
    pad['win_outlined_stillup_afterA_paused_z'] = win
    # pause: Start pauses; a stick already held over does not move the outline; right, right, right goes round the three buttons; A on the sound button switches it; B carries on; Start, Start pauses and carries on
    pg.evaluate('__flo.restart(); __pad.axes[1] = -1; __flo.real(40)')
    pz = [pg.evaluate('__flo.G.paused')]; pg.evaluate('__press(9)'); pz += [pg.evaluate('__flo.G.paused'), pg.evaluate('document.getElementById("pTitle").textContent'), pg.evaluate('__sel()')]
    pg.evaluate('__flo.real(3)'); pz.append(pg.evaluate('__sel()')); pg.evaluate('__up(); __flo.real(2)')
    order = []
    for _ in range(3): pg.evaluate('__press(15)'); order.append(pg.evaluate('__sel()'))
    pg.evaluate('__pad.axes[0] = -1; __flo.real(2); __up(); __flo.real(1)'); order.append(pg.evaluate('__sel()'))   # the stick pushed left: back one
    pg.screenshot(path=ROOT + '/test/padpause.png'); shots.append(ROOT + '/test/padpause.png')
    pg.wait_for_timeout(700); son = [pg.evaluate('__flo.S.on')]; pg.evaluate('__press(0)'); son += [pg.evaluate('__flo.S.on'), pg.evaluate('document.getElementById("pSound").textContent'), pg.evaluate('__flo.G.paused')]; pg.evaluate('__press(0)'); son.append(pg.evaluate('__flo.S.on'))
    pg.evaluate('__press(1)'); back = [pg.evaluate('__flo.G.paused'), pg.evaluate('__sel()')]
    pg.evaluate('__press(9)'); pg.wait_for_timeout(700); back.append(pg.evaluate('__flo.G.paused')); pg.evaluate('__press(9)'); back.append(pg.evaluate('__flo.G.paused'))
    pad['pause'] = {'before_after_title_outlined': pz, 'right_right_right_left': order, 'sound_button_on_off_label_stillpaused_on': son, 'B_resumes_paused_outline__start_start': back}
    # A during play is a jump and X a spin, each once per press; RB held is Grab
    pg.evaluate('__flo.restart(); __flo.real(5)')
    pad['buttons_jump_spin_grab'] = pg.evaluate("(() => { const P = __flo.P, o = []; __btn(0, 1); __flo.real(3); o.push(!P.grounded && P.jumps === 1); __flo.real(60); o.push(P.grounded); __up(); __flo.real(2); __btn(2, 1); __flo.real(2); o.push(P.spin >= 0); __flo.real(60); o.push(P.spin < 0); __up(); __btn(5, 1); __flo.input.poll(); o.push(__flo.input.grab); __up(); __btn(7, 1); __flo.input.poll(); o.push(__flo.input.grab); __up(); __flo.input.poll(); o.push(__flo.input.grab); return o; })()")
    # a game picture with the pad in use: no on-screen stick or buttons, and the pad's help line
    pg.evaluate('__flo.restart(); __pad.axes[1] = -1; __flo.real(50); __up(); __flo.shot()'); pg.wait_for_timeout(400); pg.screenshot(path=ROOT + '/test/padplay.png'); shots.append(ROOT + '/test/padplay.png')
    pad['touch_controls_opacity'] = pg.evaluate("getComputedStyle(document.getElementById('touch')).opacity")
    # the buzz: a shock, a fall and the drum each buzz the pad; with a thumb back on the screen nothing buzzes
    pad['buzz_in_whole_level'] = pg.evaluate('__buzz.splice(0)')   # the drum landing and jamming at the barrier
    pg.evaluate("(() => { const s = __SP[0], P = __flo.P; __flo.restart({ i: 1, got: '', test: 1 }); __press(3); for (let n = 0; n < 400 && !s.live; n++) __flo.real(1); P.x = s.x; P.z = s.z; P.y = s.y + 0.02; __flo.real(120); })()")
    buzz = [pg.evaluate('__buzz.splice(0)')]
    pg.evaluate("(() => { const P = __flo.P, d = P.deaths; __flo.restart(); __press(3); P.x += 30; P.grounded = false; for (let i = 0; i < 600 && P.deaths === d; i++) __flo.real(1); __flo.real(40); })()"); buzz.append(pg.evaluate('__buzz.splice(0)'))
    pg.evaluate("(() => { __flo.restart({ i: 2, got: '', test: 1 }); __press(3); __pad.axes[1] = -1; for (let i = 0; i < 900 && !__flo.G.rev; i++) __flo.real(1); __up(); __flo.real(340); })()"); buzz.append(pg.evaluate('__buzz.splice(0)'))
    pad['buzz_shock_fall_drum'] = buzz
    # the pad goes away in the middle of play: the game pauses and the on-screen controls come back; a touch does the same without a pause
    pg.evaluate('__flo.restart(); __press(3); __flo.real(10)'); lost = [pg.evaluate(cls), pg.evaluate('__flo.G.paused')]; pg.evaluate('__pads = [__ghost]; __flo.real(2)'); lost += [pg.evaluate(cls), pg.evaluate('__flo.G.paused'), pg.evaluate('__flo.input.device')]
    pg.evaluate('__pads = [__ghost, __pad]; __flo.panel(); __press(3)'); lost.append(pg.evaluate(cls)); pg.touchscreen.tap(300, 200); lost += [pg.evaluate(cls), pg.evaluate('__flo.input.device'), pg.evaluate('__flo.G.paused')]
    pad['lost_padclass_paused__gone__back_then_touch'] = lost
    # the ghost on its own, during play: Flo must not move
    pad['ghost_in_play_moved'] = pg.evaluate("(() => { __pads = [__ghost]; __flo.restart(); const x = __flo.P.x, z = __flo.P.z; __flo.real(60); return [+(__flo.P.x - x).toFixed(2), +(__flo.P.z - z).toFixed(2), __flo.input.device]; })()")
    # the page for GitHub Pages: the same game, with the manifest and icons beside it
    site = {'files': sorted(os.listdir(ROOT + '/dist/site')), 'manifest': json.load(open(ROOT + '/dist/site/manifest.webmanifest'))['icons'], 'icon_sizes': {f: Image.open(ROOT + '/dist/site/' + f).size for f in os.listdir(ROOT + '/dist/site') if f.endswith('.png')}}
    pg.goto(HOME + 'site/index.html#test', wait_until='domcontentloaded'); pg.wait_for_function('window.__flo', timeout=15000)
    site['page'] = pg.evaluate("[!!document.querySelector('link[rel=manifest]'), !!document.querySelector('link[rel=icon]'), !!document.querySelector('link[rel=apple-touch-icon]'), __flo.level.count]")
    print(json.dumps({'frames': frames, 'run': run, 'gamepad': pad, 'pages_site': site, 'end': end, 'info': info, 'crates_smashed': crates, 'depot': depot, 'sweep_rel_lives_nuts_checkpoint': sweep, 'bridges_tap_jd_lives_nuts_washers_time_checkpoint': bridges,
                      'chase_late_je_nospin_lives_nuts_washers_time_nearest': chase, 'squash': squash, 'chase_fall': cfall, 'clamp': clamp, 'best_hidden_text': best, 'zap_kind_live_dark': zap, 'crate': crate, 'shock': shock, 'sway_lives_deaths_paused': sway,
                      'old_save_skip_button_then_start_at': old, 'sound_audit_peak_level_above400': audit, 'sounds_too_quiet': quiet, 'sounds_too_loud': loud, 'sounds_never_asked_for': missing, 'heard_in_clean_run': clean, 'heard_in_all': heard, 'sound_button': snd, 'pace_step_locked_ratio_fps': pace, 'hot_reach_button_glow': hot, 'checkpoint': cp, 'hang': hang, 'thumb_jumpHeld_grab_jumped': thumb, 'lives_deaths_paused': lives,
                      'over': over, 'after_try_again': again, 'failed_requests': sorted(failed), 'logs': sorted(set(logs))[:12]}, indent=1))
    b.close()
def sheet(files, cols, name, w=W, h=H):
    im = Image.new('RGB', (w * cols, h * -(-len(files) // cols)))
    for i, f in enumerate(files):
        im.paste(Image.open(f).convert('RGB').resize((w, h)), ((i % cols) * w, (i // cols) * h))
    im.save(ROOT + '/test/' + name, quality=80)
sheet(shots, 5, 'sheet.jpg', W // 2, H // 2)   # everything, small
sheet([ROOT + '/test/%s.png' % n for n in NEW], 2, 'sheet6.jpg')   # the stage 6 effects, full size
