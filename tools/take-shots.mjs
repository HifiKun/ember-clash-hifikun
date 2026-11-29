// tools/take-shots.mjs — serves game/ locally, drives it in headless Chromium
// and takes the 4 screenshots listed in shots.json. Run from the repo root:
//   node tools/take-shots.mjs
// Each shot is a real render of the game's own code (never edited), saved as
// JPEG (quality 85) at the game's native 1280x720, then checked against the
// gate's 256 KiB cap.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('/home/hatch/workspace/deer-flow/frontend/node_modules/.pnpm/playwright-core@1.62.1/node_modules/playwright-core');

const root = fileURLToPath(new URL('..', import.meta.url));
const gameDir = join(root, 'game');
const shotsDir = join(root, 'screenshots');
const CHROME = process.env.CHROME_PATH ?? '/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';

const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png' };

const server = createServer((req, res) => {
  const path = join(gameDir, decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html');
  try {
    const data = readFileSync(path);
    res.writeHead(200, { 'content-type': MIME[extname(path)] ?? 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
});

const SHOTS = [
  { file: '1-title.jpg', url: 'index.html', wait: async (page) => page.waitForTimeout(1800) },
  { file: '2-fight.jpg', url: 'index.html?shot=play&seed=7', wait: async (page) => { await page.waitForFunction(() => window.__EMBER && window.__EMBER.phase === 'fight'); await page.waitForTimeout(2600); } },
  { file: '3-special.jpg', url: 'index.html?shot=special&seed=7', wait: async (page) => { await page.waitForFunction(() => window.__EMBER_GAME && window.__EMBER_GAME.match.projectiles.some((p) => p.kind === 'bolt'), { timeout: 15000 }); await page.waitForTimeout(100); } },
  { file: '4-ko.jpg', url: 'index.html?shot=end&seed=7', wait: async (page) => { await page.waitForFunction(() => window.__EMBER && (window.__EMBER.banner === 'K.O.!' || window.__EMBER.phase === 'roundEnd'), { timeout: 30000 }); await page.waitForTimeout(450); } },
];

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
try {
  for (const shot of SHOTS) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(`http://127.0.0.1:${port}/${shot.url}`);
    await shot.wait(page);
    const out = join(shotsDir, shot.file);
    await page.screenshot({ path: out, type: 'jpeg', quality: 85 });
    const size = statSync(out).size;
    console.log(`${shot.file}: ${size} bytes${size > 262144 ? ' OVER 256 KiB' : ''}${errors.length ? ` ERRORS: ${errors.join(' | ')}` : ''}`);
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
console.log('done');
