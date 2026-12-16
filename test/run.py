"""Headless check: a bot plays the level, frames are captured into one contact sheet, then lives and game over are checked."""
import json, os
from playwright.sync_api import sync_playwright
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# The bot follows the solids in order. It jumps only where there is a gap or a step, and double jumps for long gaps and high steps.
# Where trapezes hang between two solids it holds Grab, and lets go of each one on the forward swing at the angle __rel (or at the top of the swing if it never gets that far).
BOT = r"""
(() => { const F = window.__flo, S = F.solids, TR = F.level.traps, P = F.P, G = F.G; let cur = 0; window.__T = TR; window.__rel = 0.55; const cl = (v, a, b) => Math.max(a, Math.min(b, v));
  window.__cur = () => cur;
  window.__bot = () => {
    const on = P.grounded ? S.indexOf(P.ground) : -1;
    if (on >= 0) cur = on;
    const c = S[cur], last = cur === S.length - 1, n = S[Math.min(cur + 1, S.length - 1)];
    const cc = c.cxAt(P.z - 1), nx = n.cxAt(n.maxZ - 0.6), gap = c.minZ - n.maxZ;
    const rise = n.topAt(nx, n.maxZ) - c.topAt(c.cxAt(c.minZ), c.minZ), hop = !last && (gap > 0.3 || Math.abs(rise) > 0.3);
    const tr = TR.filter(t => t.pz < c.minZ && t.pz > n.maxZ), ahead = tr.find(t => t !== P.hang && !t.snapped && t.pz < P.z - 0.5);
    const tx = !P.grounded ? (ahead ? ahead.px : nx) : hop ? cl(tr[0] ? tr[0].px : nx, cc - c.hw + .5, cc + c.hw - .5) : cc;
    const o = { x: cl((tx - P.x) * 2.5, -1, 1), y: 1, held: true, jump: false, grab: tr.length > 0 };
    if (P.hang) { const t = P.hang; if ((t.om > 0 && t.th >= window.__rel) || (t.th > 0.2 && t.om <= 0.05)) o.grab = false; return o; }
    if (hop && P.grounded && P.z - c.minZ < 0.55) o.jump = true;
    else if (!tr.length && hop && !P.grounded && P.jumps === 1 && P.vy < 0.5 && (rise > 1.6 || gap > 5)) o.jump = true;
    return o; };
  // tray pieces by kind, so the checks below survive changes to the course
  const T = S.filter(s => s.oneWay), SET = { tray: T, rust: T.filter(s => s.rust), rock: T.filter(s => s.rock) };
  window.__long = S.findIndex((s, i) => S[i + 1] && s.minZ - S[i + 1].maxZ > 6);   // the piece before the double-jump gap
  window.__u = (set, k) => { const s = SET[set][k]; return P.grounded && P.ground === s ? (s.maxZ - P.z) / s.len : -1; };
  window.__until = (cond, max) => { let i = 0; for (; i < max && !cond() && !G.paused; i++) F.sim(1, window.__bot); return i; };
  window.__st = () => ({ cur, z: +P.z.toFixed(1), deaths: P.deaths, won: P.won, nuts: G.nuts, washers: G.washers, lives: G.lives, time: +G.time.toFixed(1), sec: G.sec, paused: G.paused,
    panel: document.getElementById('panel').hidden ? '' : document.getElementById('pTitle').textContent + ' | ' + document.getElementById('pText').textContent });
  // stand Flo on tray piece k, part-way along, and leave him alone for n frames
  // put Flo's hands on trapeze k of the rusty or the plain ones and hold Grab for n frames, pushing the stick by y
  window.__hang = (rust, k, n, y) => { const t = TR.filter(t => t.rust === rust)[k]; if (!P.hang) { P.x = t.px; P.z = t.pz + 0.3; P.y = t.by - 2.05; P.vx = P.vy = P.vz = 0; P.grounded = false; }
    F.sim(n, () => ({ grab: true, y: y || 0 })); return { hanging: !!P.hang, snapped: t.snapped, lives: G.lives, th: +t.th.toFixed(2) }; };
  window.__stand = (set, k, u, n) => { const s = SET[set][k], z = s.maxZ - u * s.len, x = s.cxAt(z); P.x = x; P.z = z; P.y = s.topAt(x, z) + 0.05; P.vx = P.vy = P.vz = 0; F.sim(n); return [G.lives, P.deaths, G.paused]; };
})()
"""
SHOTS = [('hud', '__flo.P.z < -9'), ('rust', '__u("tray", 5) > 0.75'), ('fall', '__u("rust", 2) > 0.6'), ('gap', '__cur() === __long && __flo.P.jumps === 2 && __flo.P.vy < 3'),
         ('grab', '__flo.P.hang === __T[0] && __T[0].th > 0.3'), ('fly', '__flo.P.lock === __T[3] && !__flo.P.hang && __flo.P.lockT < 0.25'), ('rusty', '__flo.P.hang === __T[6]'),
         ('chain', '__flo.P.hang === __T[15] && __T[15].th > 0.3'), ('win', '__flo.G.paused')]
W, H = 844, 390
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': W, 'height': H}, has_touch=True, is_mobile=True)
    pg = ctx.new_page()
    logs = []
    pg.on('console', lambda m: logs.append(m.text) if m.type in ('error', 'warning') else None)
    pg.on('pageerror', lambda e: logs.append('PAGEERROR ' + str(e)))
    pg.route('**/*', lambda r: r.abort() if r.request.url.startswith('http') else r.continue_())
    pg.goto('file://' + ROOT + '/dist/index.html#test', wait_until='domcontentloaded')
    pg.wait_for_function('window.__flo', timeout=15000)
    shots = []
    def shot(name):
        pg.evaluate('__flo.shot()'); f = ROOT + f'/test/{name}.png'; pg.screenshot(path=f); shots.append(f)
    pg.screenshot(path=ROOT + '/test/start.png'); shots.append(ROOT + '/test/start.png')
    pg.evaluate('__flo.begin()'); pg.evaluate(BOT)
    frames = 0
    for name, cond in SHOTS:
        frames += pg.evaluate('__until(() => %s, 3000)' % cond); shot(name)
    run = pg.evaluate('__st()')
    info = pg.evaluate('({solids: __flo.solids.length, available: __flo.level.count, calls: __flo.info.calls, triangles: __flo.info.triangles})')
    # how forgiving the trapezes are: the whole level again, letting go early, late, and only at the top of each swing (9)
    sweep = {}
    for rel in (0.3, 0.42, 0.7, 9):
        pg.evaluate('__flo.restart(); window.__rel = %s' % rel); pg.evaluate('__until(() => __flo.G.paused, 12000)')
        st = pg.evaluate('__st()'); sweep[str(rel)] = {k: st[k] for k in ('deaths', 'nuts', 'washers', 'time', 'z')}
    pg.evaluate('window.__rel = 0.55')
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
    print(json.dumps({'frames': frames, 'run': run, 'info': info, 'sweep': sweep, 'hang': hang, 'thumb_jumpHeld_grab_jumped': thumb, 'lives_deaths_paused': lives, 'over': over, 'after_try_again': again, 'logs': logs[:12]}, indent=1))
    b.close()
sheet = Image.new('RGB', (W * 3, H * 4))
for i, f in enumerate(shots[:12]):
    sheet.paste(Image.open(f).convert('RGB').resize((W, H)), ((i % 3) * W, (i // 3) * H))
sheet.save(ROOT + '/test/sheet.jpg', quality=80)
