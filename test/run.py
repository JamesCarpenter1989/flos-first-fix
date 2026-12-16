"""Headless check: a bot plays the level, frames are captured into one contact sheet, then trapezes, checkpoint, lives and game over are checked."""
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
# and stops for hanging cables until they have gone dark, as a person would. Crates are left out of the list of solids it follows.
BOT = r"""
(() => { const F = window.__flo, S = F.solids.filter(s => !s.crate), TR = F.level.traps, CR = F.level.crates, SP = F.level.sparks, P = F.P, G = F.G; let cur = 0, wait = 0, seen = 0, down = false, jt = -1, tap = 0, tapped = false, over = false;
  window.__jd = 1.7; window.__tapj = false; window.__CR = CR; window.__SP = SP; const cl = (v, a, b) => Math.max(a, Math.min(b, v));
  window.__T = TR; window.__rel = 0.55; window.__mode = 'hold'; window.__wait = 9; window.__stick = 1; window.__cur = () => cur;
  window.__bot = () => {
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
    if (CR.some(b => !b.gone && Math.abs(b.cx - P.x) < 1.3 && P.z - b.cz > 0 && P.z - b.cz < 2)) o.spin = true;
    if (hop && P.grounded && P.z - c.minZ < 0.55) o.jump = true;
    else if (hop && !P.grounded && P.jumps === 1 && P.vy < 0.5 && (rise > 1.6 || gap > 5)) o.jump = true;
    return o; };
  // tray pieces by kind, so the checks below survive changes to the course
  const T = S.filter(s => s.oneWay), SET = { tray: T, rust: T.filter(s => s.rust), rock: T.filter(s => s.rock), basket: T.filter(s => s.basket) };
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
  window.__crate = () => { F.restart({ i: 1, got: '' }); const b = CR[0]; F.sim(150, () => ({ y: 1 })); const stuck = [+(P.z - b.cz).toFixed(2), b.gone, G.nuts];
    F.sim(1, () => ({ y: 1, spin: true })); F.sim(60, () => ({ y: 1 })); return { stopped_at: stuck, after_spin: [b.gone, G.nuts, +(P.z - b.cz).toFixed(1)] }; };
  // put Flo's hands on trapeze k of the rusty or the plain ones and hold Grab for n frames, pushing the stick by y
  window.__hang = (rust, k, n, y) => { const t = TR.filter(t => t.rust === rust)[k]; if (!P.hang) { P.x = t.px; P.z = t.pz + 0.3; P.y = t.by - 2.05; P.vx = P.vy = P.vz = 0; P.grounded = false; }
    F.sim(n, () => ({ grab: true, y: y || 0 })); return { hanging: !!P.hang, snapped: t.snapped, lives: G.lives, th: +t.th.toFixed(2) }; };
  // throw Flo off the side and wait for the fall to cost a life
  window.__drop = () => { const d = P.deaths; P.x += 30; P.grounded = false; for (let i = 0; i < 600 && P.deaths === d; i++) F.sim(1); F.sim(40); return G.lives; };
  // stand Flo on tray piece k, part-way along, and leave him alone for n frames
  window.__stand = (set, k, u, n) => { const s = SET[set][k], z = s.maxZ - u * s.len, x = s.cxAt(z); P.x = x; P.z = z; P.y = s.topAt(x, z) + 0.05; P.vx = P.vy = P.vz = 0; F.sim(n); return [G.lives, P.deaths, G.paused]; };
})()
"""
SHOTS = [('hud', '__flo.P.z < -9'), ('rust', '__u("tray", 5) > 0.75'), ('gap', '__cur() === __long && __flo.P.jumps === 2 && __flo.P.vy < 3'),
         ('entry', '__flo.G.sec === 2 && __flo.P.z < __T[0].pz + 13'), ('cue', '__flo.P.reach'), ('grab', '__flo.P.hang === __T[0] && __T[0].th > 0.3'),
         ('fly', '__flo.P.lock === __T[3] && !__flo.P.hang && __flo.P.lockT < 0.25'), ('rusty', '__flo.P.hang === __T[6]'), ('chain', '__flo.P.hang === __T[15] && __T[15].th > 0.3'),
         ('crate', '__flo.G.sec === 3 && __flo.P.z < __CR[0].cz + 5'), ('basket', '__u("basket", 0) > 0.3'), ('low', '__u("basket", 1) > 0.34'), ('zap', '__u("basket", 2) > 0.22 && __SP[1].live'), ('crates', '__flo.P.z < __CR[1].cz + 4'),
         ('broken', '__u("basket", 3) > 0.5'), ('sway', '__u("basket", 6) > 0.3'), ('last', '__u("basket", 7) > 0.4'), ('win', '__flo.G.paused')]
NEW = SHOTS[9:17]   # the stage 4 shots, which also go on a sheet of their own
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
    frames = 0
    for name, cond in SHOTS:
        frames += pg.evaluate('__until(() => %s, 3000)' % cond); shot(name)
    run = pg.evaluate('__st()')
    info = pg.evaluate('({solids: __flo.solids.length, available: __flo.level.count, calls: __flo.info.calls, triangles: __flo.info.triangles})')
    crates = [pg.evaluate('__CR.filter(b => b.gone).length'), pg.evaluate('__CR.length')]
    # checkpoint: out of lives on the bridges brings him back to their checkpoint with what he had there, and the crates he smashed after it are back
    pg.evaluate('__flo.restart(__flo.G.cp)')
    cp = {'saved': pg.evaluate('JSON.parse(localStorage.getItem("flo.checkpoint") || "null")'), 'crates_back': pg.evaluate('__CR.filter(b => b.gone).length'), 'lives': [pg.evaluate('__drop()') for _ in range(3)], 'over': pg.evaluate('__st()')['panel']}
    pg.click('#pMain'); cp['after'] = pg.evaluate('[+__flo.P.z.toFixed(1), __flo.level.checkpoints[1].spawn.z, __flo.G.lives, __flo.G.nuts, __flo.G.washers]')
    cp['saved'] = {k: (len(v) if k == 'got' else v) for k, v in (cp['saved'] or {}).items()}
    # how forgiving the trapezes are: the canopy from its checkpoint as far as the next one, in each way of pressing the buttons, letting go early, on time, and only at the top of each swing (9)
    sweep = {}
    # then a slow thumb (0.3 s off the button between bars) and a stick pushed only 60% of the way. Each must reach the bridges' checkpoint (1) with 3 lives.
    for mode, wait, stick in [(m, 9, 1) for m in ('hold', 'react', 'manual', 'tap')] + [('hold', 18, 1), ('manual', 18, 1), ('hold', 9, 0.6), ('tap', 9, 0.6)]:
        for rel in (0.3, 0.55, 9):
            pg.evaluate('window.__mode = "%s"; window.__rel = %s; window.__wait = %s; window.__stick = %s; __flo.restart({ i: 0, got: "" })' % (mode, rel, wait, stick)); pg.evaluate('__until(() => __flo.G.cp && __flo.G.cp.i >= 1, 6000)')
            st = pg.evaluate('__st()'); sweep.setdefault('%s wait %s stick %s' % (mode, wait, stick), []).append([rel, st['lives'], st['nuts'], pg.evaluate('__flo.G.cp ? __flo.G.cp.i : -1')])
    pg.evaluate('window.__mode = "hold"; window.__rel = 0.55; window.__wait = 9; window.__stick = 1')
    # the bridges from their checkpoint: full jumps and quick taps over the cables on the deck, early, on time and late. Each must end on the finish card with 3 lives.
    bridges = []
    for tapj, jd in [('false', 1.0), ('false', 1.7), ('false', 2.5), ('true', 1.0), ('true', 1.6), ('true', 2.2)]:
        pg.evaluate('window.__tapj = %s; window.__jd = %s; __flo.restart({ i: 1, got: "" })' % (tapj, jd)); pg.evaluate('__until(() => __flo.G.paused, 6000)')
        st = pg.evaluate('__st()'); bridges.append([tapj, jd, st['lives'], st['nuts'], st['washers'], st['time'], st['panel'][:6]])
    pg.evaluate('window.__tapj = false; window.__jd = 1.7')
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
    # a fresh visit offers the saved checkpoint on the start screen, and starts there
    load()
    pg.screenshot(path=ROOT + '/test/start2.png')
    cp['start_button'] = [first, pg.evaluate('document.getElementById("playCp").hidden'), pg.evaluate('document.getElementById("playCp").textContent')]
    if not cp['start_button'][1]:
        pg.click('#playCp'); pg.evaluate('__flo.sim(2)'); cp['started_at'] = pg.evaluate('[+__flo.P.z.toFixed(1), __flo.G.nuts, __flo.G.lives]')
    # with nothing saved, the test button on the start screen goes straight to the newest section
    pg.evaluate('localStorage.clear()'); load()
    skip = [pg.evaluate('document.getElementById("playSkip").hidden'), pg.evaluate('document.getElementById("playSkip").textContent')]
    pg.click('#playSkip'); pg.evaluate('__flo.sim(2)'); skip.append(pg.evaluate('[+__flo.P.z.toFixed(1), __flo.level.checkpoints[1].spawn.z, __flo.G.lives]'))
    print(json.dumps({'frames': frames, 'run': run, 'info': info, 'crates_smashed': crates, 'sweep_rel_lives_nuts_checkpoint': sweep, 'bridges_tap_jd_lives_nuts_washers_time': bridges, 'zap_kind_live_dark': zap, 'crate': crate, 'shock': shock, 'sway_lives_deaths_paused': sway,
                      'skip_button': skip, 'hot_reach_button_glow': hot, 'checkpoint': cp, 'hang': hang, 'thumb_jumpHeld_grab_jumped': thumb, 'lives_deaths_paused': lives,
                      'over': over, 'after_try_again': again, 'logs': logs[:12]}, indent=1))
    b.close()
def sheet(files, cols, name, w=W, h=H):
    im = Image.new('RGB', (w * cols, h * -(-len(files) // cols)))
    for i, f in enumerate(files):
        im.paste(Image.open(f).convert('RGB').resize((w, h)), ((i % cols) * w, (i // cols) * h))
    im.save(ROOT + '/test/' + name, quality=80)
sheet(shots, 4, 'sheet.jpg', W // 2, H // 2)   # everything, small
sheet([ROOT + '/test/%s.png' % n for n, _ in NEW], 2, 'sheet4.jpg')   # the newest section, full size
