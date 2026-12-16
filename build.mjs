// Bundles the game into one self-contained page: dist/index.html
import { build } from 'esbuild';
import fs from 'fs';

const logoPath = 'assets/armaflo-logo.svg';
const logo = fs.existsSync(logoPath) ? 'data:image/svg+xml;base64,' + fs.readFileSync(logoPath).toString('base64') : '';
fs.writeFileSync('src/logo.js', 'export const LOGO = ' + JSON.stringify(logo) + ';\n');

const r = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', write: false, target: 'es2019' });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const html = fs.readFileSync('src/index.html', 'utf8').replace('/*BUNDLE*/', () => js);
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/index.html', html);
console.log('built dist/index.html', (html.length / 1024).toFixed(0) + ' KB', logo ? 'with logo' : 'no logo file');
