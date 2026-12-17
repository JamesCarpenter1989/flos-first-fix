"""Headless check: a bot plays the level, frames are captured into one contact sheet, then trapezes, bridges, the drum chase, the gold clamp, checkpoints, lives and game over are checked."""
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
  window.__BC = CR.filter(b => !b.chase && b.cz < F.level.checkpoints[1].spawn.z); window.__CC = CR.filter(b => b.chase);   // the crates on the bridges, and in the chase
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
  window.__zap = k => { const s = SP[k], out = [s.kind]; for (const live of s.kind ? [true, false] : [true]) { F.restart({ i: 1, got: '' });
    for (let n = 0; n < 400 && (s.live !== live || s.warn); n++) F.sim(1); const d = P.deaths; P.x = s.x; P.z = s.z; P.y = s.y + 0.02; P.vx = P.vy = P.vz = 0; F.sim(3); out.push(P.deaths - d); } return out; };
  // the whole shock: the stages it goes through, that the current holds him still, and where and how he comes back
  window.__shock = () => { const s = SP[0]; F.restart({ i: 1, got: '' }); F.sim(5); P.x = s.x; P.z = s.z; P.y = s.y + 0.02; const seen = []; let moved = 0;
    for (let i = 0; i < 110; i++) { F.sim(1, () => ({ y: 1, x: 1 })); if (!seen.includes(P.shock)) seen.push(P.shock); if (P.shock === 2) moved = Math.max(moved, Math.hypot(P.z - s.z, P.x - s.x)); }
    return { stages: seen, moved_while_held: +moved.toFixed(2), lives: G.lives, back_at: +P.z.toFixed(1), fade: document.getElementById('fade').className }; };
  // run at the first crate without spinning (it should stop him), then spin
  window.__crate = () => { F.restart({ i: 1, got: '' }); const b = window.__BC[0]; F.sim(150, () => ({ y: 1 })); const stuck = [+(P.z - b.cz).toFixed(2), b.gone, G.nuts];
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
  window.__squash = () => { F.restart({ i: 2, got: '' }); const out = {}; window.__until(() => G.rev, 900); F.sim(340);
    const CC = window.__CC, loose = () => F.level.pickups.filter(p => p.home && p.home.chase && !p.got && !p.box).length, nuts0 = G.nuts;
    out.first = { lives: G.lives, rev: G.rev, drum: D.state, z: +P.z.toFixed(1), start: D.spawn.z };
    window.__nospin = true; window.__until(() => window.__u('road', 2) > 0.5, 2500); window.__nospin = false;
    const z0 = P.z, l = G.lives, had = G.nuts; let flat = false, smashed = 0, out_of_crates = 0; for (let i = 0; i < 400 && G.lives === l; i++) { F.sim(1); flat = flat || P.flat; smashed = Math.max(smashed, CC.filter(b => b.gone).length); out_of_crates = Math.max(out_of_crates, loose()); } F.sim(150);
    out.second = { lives: G.lives, flat, rev: G.rev, drum: D.state, z: [+z0.toFixed(1), +P.z.toFixed(1)], crates_smashed_then_back: [smashed, CC.filter(b => b.gone).length], nuts_out_then_back_in: [out_of_crates, loose()], kept_nuts: [had - nuts0, G.nuts - nuts0] };
    window.__until(() => G.paused, 4000); out.end = window.__st().panel.slice(0, 16) + ', lives ' + G.lives; return out; };
  // caught by the drum, a few frames on: for the picture
  window.__flat = () => { F.restart({ i: 2, got: '' }); window.__until(() => G.rev, 900); for (let i = 0; i < 400 && !P.flat; i++) F.sim(1); F.sim(8); return P.flat; };
  // a fall in the chase: a life, and he is back at the start of the chase with the drum on its gantry, the same as when the drum catches him
  window.__cfall = () => { F.restart({ i: 2, got: '' }); window.__until(() => window.__u('road', 3) > 0.3, 2500); const l = G.lives, z0 = P.z; window.__drop();
    return { lost: l - G.lives, rev: G.rev, drum: D.state, z: [+z0.toFixed(1), +P.z.toFixed(1)], start: D.spawn.z }; };
  // the gold clamp: the wall on the tower's edge stops him, the doorway lets him out along the plank to the ledge, and he can walk back
  window.__clamp = () => { F.restart({ i: 1, got: '' }); const side = F.solids.filter(s => s.side), plank = side[2], ledge = side[3], tw = S.find(s => !s.oneWay && s.maxZ >= plank.maxZ && s.minZ <= plank.minZ), out = {};
    P.x = tw.cx; P.z = tw.maxZ - 1; P.y = tw.top; F.sim(90, () => ({ x: -1 })); out.wall_stops_him = [+(P.x - (tw.cx - tw.hw)).toFixed(2), G.lives];
    P.x = tw.cx; P.z = (plank.maxZ + plank.minZ) / 2; P.vx = 0; for (let i = 0; i < 200 && !G.clamp; i++) F.sim(1, () => ({ x: -1 })); F.sim(25);
    out.found = [G.clamp, P.ground === ledge, G.lives, document.getElementById('toast').textContent]; F.shot(); out.hud = !document.getElementById('hGold').hidden; window.__tw = tw; return out; };
  window.__clampBack = () => { const tw = window.__tw; for (let i = 0; i < 300 && P.x < tw.cx - 0.5; i++) F.sim(1, () => ({ x: 1 })); F.sim(25); return [P.ground === tw, G.lives, +(P.x - tw.cx).toFixed(1)]; };
  // stand Flo on tray piece k, part-way along, and leave him alone for n frames
  window.__stand = (set, k, u, n) => { const s = SET[set][k], z = s.maxZ - u * s.len, x = s.cxAt(z); P.x = x; P.z = z; P.y = s.topAt(x, z) + 0.05; P.vx = P.vy = P.vz = 0; F.sim(n); return [G.lives, P.deaths, G.paused]; };
})()
"""
SHOTS = [('gate', '__flo.P.z < 1.5'), ('crate1', '__flo.P.z < __CR[0].cz + 4.5'), ('row', '__flo.P.z < __CR[1].cz + 4.5'), ('wall', '__cur() === 4 && __flo.P.jumps === 2'),
         ('rust', '__u("tray", 5) > 0.75'), ('gap', '__cur() === __long && __flo.P.jumps === 2 && __flo.P.vy < 3'),
         ('entry', '__flo.G.sec === 2 && __flo.P.z < __T[0].pz + 13'), ('cue', '__flo.P.reach'), ('grab', '__flo.P.hang === __T[0] && __T[0].th > 0.3'),
         ('fly', '__flo.P.lock === __T[3] && !__flo.P.hang && __flo.P.lockT < 0.25'), ('rusty', '__flo.P.hang === __T[6]'), ('chain', '__flo.P.hang === __T[15] && __T[15].th > 0.3'),
         ('crate', '__flo.G.sec === 3 && __flo.P.z < __BC[0].cz + 5'), ('basket', '__u("basket", 0) > 0.3'), ('low', '__u("basket", 1) > 0.34'), ('zap', '__u("basket", 2) > 0.22 && __SP[1].live'), ('crates', '__flo.P.z < __BC[1].cz + 4'),
         ('broken', '__u("basket", 3) > 0.5'), ('sway', '__u("basket", 6) > 0.3'), ('last', '__u("basket", 7) > 0.4'),
         ('arch5', '__flo.G.cp && __flo.G.cp.i === 2'), ('gantry', '__flo.P.z < __D.z + 6'), ('drop', '__D.state === "drop" && __D.vy < -4'), ('roll', '__D.state === "roll" && __D.v > 6'),
         ('cgap', '__cur() === __road && !__flo.P.grounded && __flo.P.vy < 2'), ('ccrate', '__flo.P.z < __CC[0].cz + 5'), ('crow', '__flo.P.z < __CC[1].cz + 6'), ('steps', '__u("road", 5) > 0.2'),
         ('pair', '__flo.P.z < __CC[4].cz + 6'), ('stuck', '__D.state === "stuck"'), ('van', '__flo.P.won > 0 && __flo.P.won < 0.9'), ('win', '__flo.G.paused')]
NEW = SHOTS[:4] + SHOTS[20:] + [('clamp', ''), ('flat', '')]   # the stage 5 shots, which also go on a sheet of their own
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
    pg.route('**/*', lambda r: r.continue_() if r.request.url.startswith(HOME) else r.abort())
    def load(again=True):
        pg.reload(wait_until='domcontentloaded') if again else pg.goto(HOME + 'index.html#test', wait_until='domcontentloaded')
        pg.wait_for_function('window.__flo', timeout=15000)
    load(False)
    pg.evaluate('try { localStorage.clear() } catch (e) {}'); load()
    shots = []
    def shot(name):
        pg.evaluate('__flo.shot()'); f = ROOT + f'/test/{name}.png'; pg.screenshot(path=f); shots.append(f)
    first = pg.evaluate('document.getElementById("playCp").hidden')
    pg.screenshot(path=ROOT + '/test/start.png'); shots.append(ROOT + '/test/start.png')
    pg.evaluate('__flo.begin()'); pg.evaluate(BOT)
    frames, drawn = 0, {}
    for name, cond in SHOTS:
        frames += pg.evaluate('__until(() => %s, 3000)' % cond); shot(name)
        if name in ('gate', 'rust', 'chain', 'last', 'roll', 'van'): drawn[name] = pg.evaluate('[__flo.info.calls, __flo.info.triangles]')   # draw calls and triangles in view at points along the course
    run = pg.evaluate('__st()'); run['by_section_nuts_washers'] = pg.evaluate('__secs'); run['drum_nearest'] = pg.evaluate('__near')
    run['missed_kind_x_y_z'] = pg.evaluate('__flo.level.pickups.filter(p => !p.got).map(p => [p.kind, +p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)])')
    info = pg.evaluate('({solids: __flo.solids.length, available: __flo.level.count})'); info['calls_triangles_at'] = drawn
    crates = [pg.evaluate('__CR.filter(b => b.gone).length'), pg.evaluate('__CR.length')]
    # the end of the run: the drum is jammed under the barrier, the best time is saved and the saved checkpoint is cleared; "Play again" puts everything back
    end = pg.evaluate('({drum: __D.state, at_barrier: Math.abs(__D.z - __D.stopZ) < 0.01, rev: __flo.G.rev, best: localStorage.getItem("flo.best"), checkpoint: localStorage.getItem("flo.checkpoint")})')
    pg.click('#pMain'); end['play_again'] = pg.evaluate('[__flo.G.rev, __D.state, +__flo.P.z.toFixed(1), __flo.G.nuts, __CR.filter(b => b.gone).length]')
    depot = pg.evaluate('__depot()')
    # checkpoint: a second run as far as the crates on the bridges; out of lives there brings him back to the bridges' checkpoint with what he had at it, and the crates he smashed after it are back
    pg.evaluate('__flo.restart()'); pg.evaluate('__until(() => __flo.G.cp && __flo.G.cp.i === 1 && __flo.P.z < __BC[2].cz - 3, 9000)')
    cp = {'saved': pg.evaluate('JSON.parse(localStorage.getItem("flo.checkpoint") || "null")'), 'bridge_crates_smashed': pg.evaluate('__BC.filter(b => b.gone).length'), 'lives': [pg.evaluate('__drop()') for _ in range(3)], 'over': pg.evaluate('__st()')['panel']}
    pg.click('#pMain'); cp['after'] = pg.evaluate('[+__flo.P.z.toFixed(1), __flo.level.checkpoints[1].spawn.z, __flo.G.lives, __flo.G.nuts, __flo.G.washers]'); cp['bridge_crates_back'] = pg.evaluate('__BC.filter(b => !b.gone).length')
    cp['saved'] = {k: (len(v) if k == 'got' else v) for k, v in (cp['saved'] or {}).items()}
    # how forgiving the trapezes are: the canopy from its checkpoint as far as the next one, in each way of pressing the buttons, letting go early, on time, and only at the top of each swing (9)
    sweep = {}
    # then a slow thumb (0.3 s off the button between bars) and a stick pushed only 60% of the way. Each must reach the bridges' checkpoint (1) with 3 lives.
    for mode, wait, stick in [(m, 9, 1) for m in ('hold', 'react', 'manual', 'tap')] + [('hold', 18, 1), ('manual', 18, 1), ('hold', 9, 0.6), ('tap', 9, 0.6)]:
        for rel in (0.3, 0.55, 9):
            pg.evaluate('window.__mode = "%s"; window.__rel = %s; window.__wait = %s; window.__stick = %s; __flo.restart({ i: 0, got: "" })' % (mode, rel, wait, stick)); pg.evaluate('__until(() => __flo.G.cp && __flo.G.cp.i >= 1, 6000)')
            st = pg.evaluate('__st()'); sweep.setdefault('%s wait %s stick %s' % (mode, wait, stick), []).append([rel, st['lives'], st['nuts'], pg.evaluate('__flo.G.cp ? __flo.G.cp.i : -1')])
    pg.evaluate('window.__mode = "hold"; window.__rel = 0.55; window.__wait = 9; window.__stick = 1')
    # the bridges from their checkpoint: full jumps and quick taps over the cables on the deck, early, on time and late. Each must reach the drum chase's checkpoint (2) with 3 lives.
    bridges = []
    for tapj, jd in [('false', 1.0), ('false', 1.7), ('false', 2.5), ('true', 1.0), ('true', 1.6), ('true', 2.2)]:
        pg.evaluate('window.__tapj = %s; window.__jd = %s; __flo.restart({ i: 1, got: "" })' % (tapj, jd)); pg.evaluate('__until(() => __flo.G.paused || (__flo.G.cp && __flo.G.cp.i >= 2), 6000)')
        st = pg.evaluate('__st()'); bridges.append([tapj, jd, st['lives'], st['nuts'], st['washers'], st['time'], pg.evaluate('__flo.G.cp ? __flo.G.cp.i : -1')])
    pg.evaluate('window.__tapj = false; window.__jd = 1.7')
    # the drum chase from its checkpoint: pulling the stick down at once, and 0.33 s, 0.67 s and 1 s after the camera turns; jumping at the edges and 1.5 m early; spinning through crates or jumping them. Each must end on the finish card with 3 lives.
    chase = []
    for late, je, nospin in [(0, 0.55, 'false'), (20, 0.55, 'false'), (40, 0.55, 'false'), (60, 0.55, 'false'), (0, 1.5, 'false'), (20, 1.5, 'true'), (40, 0.55, 'true')]:
        pg.evaluate('window.__late = %s; window.__je = %s; window.__nospin = %s; window.__near = 99; __flo.restart({ i: 2, got: "" })' % (late, je, nospin)); pg.evaluate('__until(() => __flo.G.paused, 4000)')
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
    pg.evaluate('__flo.restart({ i: 0, got: "" })'); pg.evaluate('__until(() => __flo.G.cp && __flo.G.cp.i >= 1, 6000)')
    load()
    best = [pg.evaluate('document.getElementById("best").hidden'), pg.evaluate('document.getElementById("best").textContent')]
    pg.screenshot(path=ROOT + '/test/start2.png')
    cp['start_button'] = [first, pg.evaluate('document.getElementById("playCp").hidden'), pg.evaluate('document.getElementById("playCp").textContent')]
    if not cp['start_button'][1]:
        pg.click('#playCp'); pg.evaluate('__flo.sim(2)'); cp['started_at'] = pg.evaluate('[+__flo.P.z.toFixed(1), __flo.G.nuts, __flo.G.lives]')
    # with nothing saved, the test button on the start screen goes straight to the newest section
    pg.evaluate('localStorage.clear()'); load()
    skip = [pg.evaluate('document.getElementById("playSkip").hidden'), pg.evaluate('document.getElementById("playSkip").textContent')]
    pg.click('#playSkip'); pg.evaluate('__flo.sim(2)'); skip.append(pg.evaluate('[+__flo.P.z.toFixed(1), __flo.level.checkpoints[2].spawn.z, __flo.G.lives]'))
    print(json.dumps({'frames': frames, 'run': run, 'end': end, 'info': info, 'crates_smashed': crates, 'depot': depot, 'sweep_rel_lives_nuts_checkpoint': sweep, 'bridges_tap_jd_lives_nuts_washers_time_checkpoint': bridges,
                      'chase_late_je_nospin_lives_nuts_washers_time_nearest': chase, 'squash': squash, 'chase_fall': cfall, 'clamp': clamp, 'best_hidden_text': best, 'zap_kind_live_dark': zap, 'crate': crate, 'shock': shock, 'sway_lives_deaths_paused': sway,
                      'skip_button': skip, 'hot_reach_button_glow': hot, 'checkpoint': cp, 'hang': hang, 'thumb_jumpHeld_grab_jumped': thumb, 'lives_deaths_paused': lives,
                      'over': over, 'after_try_again': again, 'logs': logs[:12]}, indent=1))
    b.close()
def sheet(files, cols, name, w=W, h=H):
    im = Image.new('RGB', (w * cols, h * -(-len(files) // cols)))
    for i, f in enumerate(files):
        im.paste(Image.open(f).convert('RGB').resize((w, h)), ((i % cols) * w, (i // cols) * h))
    im.save(ROOT + '/test/' + name, quality=80)
sheet(shots, 5, 'sheet.jpg', W // 2, H // 2)   # everything, small
sheet([ROOT + '/test/%s.png' % n for n, _ in NEW], 2, 'sheet5.jpg')   # the stage 5 shots (the depot gate and the drum chase), full size
