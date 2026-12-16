"""Headless check: a bot plays the level, frames are captured into one contact sheet, then lives and game over are checked."""
import json, os
from playwright.sync_api import sync_playwright
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# The bot follows the solids in order. It jumps only where there is a gap or a step, and double jumps for long gaps and high steps.
BOT = r"""
(() => { const F = window.__flo, S = F.solids, P = F.P, G = F.G; let cur = 0; const cl = (v, a, b) => Math.max(a, Math.min(b, v));
  window.__cur = () => cur;
  window.__bot = () => {
    const on = P.grounded ? S.indexOf(P.ground) : -1;
    if (on >= 0) cur = on;
    const c = S[cur], last = cur === S.length - 1, n = S[Math.min(cur + 1, S.length - 1)];
    const cc = c.cxAt(P.z - 1), nx = n.cxAt(n.maxZ - 0.6), gap = c.minZ - n.maxZ;
    const rise = n.topAt(nx, n.maxZ) - c.topAt(c.cxAt(c.minZ), c.minZ), hop = !last && (gap > 0.3 || Math.abs(rise) > 0.3);
    const tx = !P.grounded ? nx : hop ? cl(nx, cc - c.hw + .5, cc + c.hw - .5) : cc;
    const o = { x: cl((tx - P.x) * 2.5, -1, 1), y: 1, held: true, jump: false };
    if (hop && P.grounded && P.z - c.minZ < 0.55) o.jump = true;
    else if (hop && !P.grounded && P.jumps === 1 && P.vy < 0.5 && (rise > 1.6 || gap > 5)) o.jump = true;
    return o; };
  const T0 = S.findIndex(s => s.oneWay);   // first tray piece
  window.__T0 = T0;
  window.__u = k => { const s = S[T0 + k]; return P.grounded && P.ground === s ? (s.maxZ - P.z) / s.len : -1; };
  window.__until = (cond, max) => { let i = 0; for (; i < max && !cond() && !G.paused; i++) F.sim(1, window.__bot); return i; };
  window.__st = () => ({ cur, z: +P.z.toFixed(1), deaths: P.deaths, won: P.won, nuts: G.nuts, washers: G.washers, lives: G.lives, time: +G.time.toFixed(1), sec: G.sec, paused: G.paused,
    panel: document.getElementById('panel').hidden ? '' : document.getElementById('pTitle').textContent + ' | ' + document.getElementById('pText').textContent });
  // stand Flo on tray piece k, part-way along, and leave him alone for n frames
  window.__stand = (k, u, n) => { const s = S[T0 + k], z = s.maxZ - u * s.len, x = s.cxAt(z); P.x = x; P.z = z; P.y = s.topAt(x, z) + 0.05; P.vx = P.vy = P.vz = 0; F.sim(n); return [G.lives, P.deaths, G.paused]; };
})()
"""
SHOTS = [('hud', '__flo.P.z < -9'), ('bank', '__u(2) > 0.55'), ('rust', '__u(6) > 0.3'), ('rock', '__u(10) > 0.45'),
         ('gap', '__cur() === __T0 + 17 && __flo.P.jumps === 2 && __flo.P.vy < 3'), ('narrow', '__u(22) > 0.4'), ('win', '__flo.G.paused')]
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
    # lives: standing still on a banked tray, a rusty tray and a see-saw should each cost a life, and the third ends the game
    pg.evaluate('__flo.restart()')
    lives = [pg.evaluate('__stand(2, 0.8, 300)'), pg.evaluate('__stand(6, 0.5, 300)'), pg.evaluate('__stand(10, 0.5, 600)')]
    over = pg.evaluate('__st()'); shot('over')
    pg.click('#pMain')
    again = pg.evaluate('__st()')
    print(json.dumps({'frames': frames, 'run': run, 'info': info, 'lives_deaths_paused': lives, 'over': over, 'after_try_again': again, 'logs': logs[:12]}, indent=1))
    b.close()
sheet = Image.new('RGB', (W * 3, H * 3))
for i, f in enumerate(shots[:9]):
    sheet.paste(Image.open(f).convert('RGB').resize((W, H)), ((i % 3) * W, (i // 3) * H))
sheet.save(ROOT + '/test/sheet.jpg', quality=80)
