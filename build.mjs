// Bundles the game into one self-contained page, dist/index.html (the Claude game page),
// and makes dist/site/ for GitHub Pages: the same page, plus the FL icons and a manifest so it can be put on a phone's home screen.
import { build } from 'esbuild';
import fs from 'fs';

const logoPath = 'assets/armaflo-logo.svg';
const logo = fs.existsSync(logoPath) ? 'data:image/svg+xml;base64,' + fs.readFileSync(logoPath).toString('base64') : '';
fs.writeFileSync('src/logo.js', 'export const LOGO = ' + JSON.stringify(logo) + ';\n');

const r = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', write: false, target: 'es2019' });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
// the tab icon (the FL mark) is inside the page itself, so the single file has it wherever it is opened
const ICONS = 'assets/icons/', fav = fs.existsSync(ICONS + 'favicon.png') ? '<link rel="icon" type="image/png" href="data:image/png;base64,' + fs.readFileSync(ICONS + 'favicon.png').toString('base64') + '">' : '';
const page = head => fs.readFileSync('src/index.html', 'utf8').replace('<!--ICONS-->', () => fav + head).replace('/*BUNDLE*/', () => js);
const html = page('');
fs.mkdirSync('dist/site', { recursive: true });
fs.writeFileSync('dist/index.html', html);

// GitHub Pages: home-screen icons and a manifest (full screen, landscape) beside the page
const SITE = ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png'];
for (const f of SITE) fs.copyFileSync(ICONS + f, 'dist/site/' + f);
fs.writeFileSync('dist/site/manifest.webmanifest', JSON.stringify({
  name: "Flo's First Fix", short_name: "Flo's First Fix", description: 'Armaflo 3D platform game', start_url: './', scope: './',
  display: 'fullscreen', orientation: 'landscape', background_color: '#1f3326', theme_color: '#024892',
  icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }, { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
}, null, 1));
fs.writeFileSync('dist/site/index.html', page('\n<link rel="manifest" href="manifest.webmanifest">\n<link rel="apple-touch-icon" href="apple-touch-icon.png">\n<meta name="theme-color" content="#024892">'));
fs.writeFileSync('dist/site/.nojekyll', '');
console.log('built dist/index.html', (html.length / 1024).toFixed(0) + ' KB', logo ? 'with logo' : 'no logo file', fav ? 'with FL icon' : 'no icon files', '· dist/site for GitHub Pages');
