// Capture the 4 screenshots with headless Chromium (playwright-core against
// the cached chromium-1148 build) and play-test the game with real input.
// Usage: node tools/shots.mjs [--serve-only]
import { createServer } from 'node:http';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('/home/hatch/workspace/makefun-sponsor/token-radar-build/node_modules/playwright-core');

const HERE = fileURLToPath(new URL('..', import.meta.url));
const GAME_DIR = join(HERE, 'game');
const SHOTS_DIR = join(HERE, 'screenshots');
const CHROME = '/home/hatch/.cache/ms-playwright/chromium-1148/chrome-linux/chrome';

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg' };

const server = createServer(async (req, res) => {
  try {
    const path = req.url.split('?')[0] === '/' ? '/index.html' : req.url.split('?')[0];
    const data = await readFile(join(GAME_DIR, path));
    res.writeHead(200, { 'content-type': MIME[extname(path)] ?? 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404); res.end('not found');
  }
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const base = `http://127.0.0.1:${port}`;

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--disable-gpu'] });
const errors = [];
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));

// --- play test: load the title screen, start leg 1, fly with real keys ---
await page.goto(`${base}/index.html`, { waitUntil: 'load' });
await page.waitForTimeout(800);
const titlePixels = await page.evaluate(() => {
  const c = document.querySelector('canvas');
  const ctx = c.getContext('2d');
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  let varied = 0;
  for (let i = 0; i < d.length; i += 4013) if (d[i] + d[i + 1] + d[i + 2] > 40) varied++;
  return { w: c.width, h: c.height, varied };
});
console.log('title canvas:', JSON.stringify(titlePixels));
await page.keyboard.press('Enter'); // title -> briefing
await page.waitForTimeout(300);
await page.keyboard.press('Enter'); // briefing -> play
await page.waitForTimeout(300);
await page.keyboard.down('Shift'); // throttle up
await page.waitForTimeout(1500);
await page.keyboard.up('Shift');
await page.keyboard.down('KeyW');
await page.waitForTimeout(2500);
await page.keyboard.up('KeyW');
await page.keyboard.down('KeyA');
await page.waitForTimeout(800);
await page.keyboard.up('KeyA');
const playPixels = await page.evaluate(() => {
  const c = document.querySelector('canvas');
  const ctx = c.getContext('2d');
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  let varied = 0;
  for (let i = 0; i < d.length; i += 4013) if (d[i] + d[i + 1] + d[i + 2] > 40) varied++;
  return { varied };
});
console.log('play canvas after input:', JSON.stringify(playPixels));

// --- screenshots ---
const shots = [
  { name: '1-start.jpg', query: '?shot=start&seed=1' },
  { name: '2-play.jpg', query: '?shot=play&seed=1' },
  { name: '3-approach.jpg', query: '?shot=approach&seed=1' },
  { name: '4-end.jpg', query: '?shot=end&seed=1' },
];
for (const s of shots) {
  await page.goto(`${base}/index.html${s.query}`, { waitUntil: 'load' });
  await page.waitForTimeout(600);
  const path = join(SHOTS_DIR, s.name);
  await page.screenshot({ path, type: 'jpeg', quality: 82 });
  const st = await stat(path);
  console.log(`${s.name}: ${st.size} bytes (limit 262144) ${st.size <= 262144 ? 'OK' : 'TOO BIG'}`);
}

console.log('console/page errors:', errors.length === 0 ? 'none' : errors);
await browser.close();
server.close();
if (errors.length > 0) process.exitCode = 1;
