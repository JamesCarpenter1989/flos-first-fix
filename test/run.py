"""Headless check: a bot plays the track, and a few frames are captured into one contact sheet."""
import json, sys
from playwright.sync_api import sync_playwright
from PIL import Image
import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

BOT = r"""
(() => { const F = window.__flo, S = F.solids, P = F.P; let cur = 0; const cl = (v, a, b) => Math.max(a, Math.min(b, v));
  window.__cur = () => cur;
  window.__bot = () => {
    const on = S.findIndex(s => P.grounded && Math.abs(s.top - P.y) < 0.05 && P.x >= s.minX - .25 && P.x <= s.maxX + .25 && P.z >= s.minZ - .25 && P.z <= s.maxZ + .25);
    if (on >= 0) cur = on;
    const c = S[cur], n = S[Math.min(cur + 1, S.length - 1)], last = cur === S.length - 1, ncx = (n.minX + n.maxX) / 2;
    const tx = P.grounded ? cl(ncx, c.minX + .4, c.maxX - .4) : cl(ncx, n.minX + .4, n.maxX - .4);
    const o = { x: cl((tx - P.x) * 2.5, -1, 1), y: 1, held: true, jump: false };
    if (!last && P.grounded && P.z - c.minZ < 0.55) o.jump = true;
    else if (!last && !P.grounded && P.jumps === 1 && P.vy < 0.5 && n.top - c.top > 1.6) o.jump = true;
    return o; };
})()
"""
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
    pg.evaluate('__flo.sim(40)'); shot('idle')
    pg.evaluate('__flo.sim(70, () => ({x:0.25,y:1}))'); shot('run')
    state, took = {}, {}
    for i in range(4000):
        pg.evaluate('__flo.sim(1, __bot)')
        s = pg.evaluate('({cur: __cur(), g: __flo.P.grounded, j: __flo.P.jumps, vy: __flo.P.vy, won: __flo.P.won, deaths: __flo.P.deaths, t: __flo.P.t, z: __flo.P.z})')
        if s['cur'] == 5 and not s['g'] and 'gap' not in took: took['gap'] = 1; shot('gap')
        if s['cur'] == 7 and s['j'] == 2 and s['vy'] < 3 and 'wall' not in took: took['wall'] = 1; shot('wall')
        if s['won'] > 0 and s['won'] < 2.3 and 'win' not in took: took['win'] = 1; shot('win'); state = s; break
        state = s
    print(json.dumps({'final': state, 'logs': logs[:12]}))
    b.close()
sheet = Image.new('RGB', (W * 2, H * 3))
for i, f in enumerate(shots[:6]):
    sheet.paste(Image.open(f).convert('RGB').resize((W, H)), ((i % 2) * W, (i // 2) * H))
sheet.save(ROOT + '/test/sheet.jpg', quality=82)
