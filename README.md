# Flo's First Fix

Armaflo-themed 3D platform game for the browser. It plays on a phone (touch, landscape), on a laptop (keyboard) and with a gamepad.

Play it: https://jamescarpenter1989.github.io/flos-first-fix/

Build: `npm install` then `node build.mjs`, which writes `dist/index.html` (the whole game in one file) and `dist/site/` (the same page with its icons, for GitHub Pages).
Every push to `main` builds and publishes `dist/site/` to GitHub Pages (`.github/workflows/pages.yml`).

Test: `python3 test/run.py` (a bot plays the level in headless Chrome; needs Playwright and Pillow).
