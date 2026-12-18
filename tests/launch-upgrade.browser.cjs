const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { readFile } = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const test = require('node:test');
const playwright = require('playwright');
require('../version.js');

const app = path.resolve(__dirname, '..');
const previous = '47987fe8fc696034a2f1924beb711d2de167b684';
const scope = '/evv-quickscout/';
const schmidt = 'spiel=tus-schmidt&gegner=TUS%20Schmidt&satz=2';
const mime = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.webmanifest': 'application/manifest+json',
};

test('Startlink aktualisiert einen installierten dev.9.1 und behält den alten Spielstand', async t => {
  let release = previous;
  const server = http.createServer(async (req, res) => {
    const relative = new URL(req.url, 'http://localhost').pathname.slice(scope.length) || 'index.html';
    const type = mime[path.extname(relative)];
    if (!req.url.startsWith(scope) || relative !== path.basename(relative) || !type) return res.writeHead(404).end();
    try {
      const body = release === previous
        ? execFileSync('git', ['show', `${previous}:${relative}`], { cwd: app, stdio: ['ignore', 'pipe', 'ignore'] })
        : await readFile(path.join(app, relative));
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' }).end(body);
    } catch (error) {
      res.writeHead(error.code === 'ENOENT' || error.status === 128 ? 404 : 500).end();
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}${scope}`;
  const engine = process.env.QUICKSCOUT_BROWSER || 'chromium';
  const browser = await playwright[engine].launch({ executablePath: process.env.QUICKSCOUT_BROWSER_PATH });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 768, height: 1024 }, hasTouch: true });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));

  await page.goto(url);
  assert.match(await page.locator('#buildLabel').innerText(), /dev\.9\.1$/);
  await page.locator('#oppName').fill('SG Aachen');
  await page.locator('#ssStart').tap();
  await page.locator('[data-act="quick|EVV"]').tap();
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
  const aachen = await page.evaluate(() => localStorage.getItem('evvQuickScoutV2'));
  assert.ok(aachen);

  release = 'candidate';
  await page.goto(url + 'start.html?' + schmidt);
  await page.waitForURL(address => address.pathname === scope && address.searchParams.get('spiel') === 'tus-schmidt');
  await page.locator('#setup').waitFor();
  assert.equal(await page.locator('#buildLabel').innerText(), `V${globalThis.EVV_VERSION}`);
  assert.equal(await page.locator('#oppName').inputValue(), 'TUS Schmidt');
  assert.equal(await page.locator('#ssFirstSet').inputValue(), '2');
  assert.equal(await page.evaluate(() => localStorage.getItem('evvQuickScoutV2')), aachen);

  await context.setOffline(true);
  await page.goto(url + 'start.html?' + schmidt);
  await page.waitForURL(address => address.pathname === scope && address.searchParams.get('spiel') === 'tus-schmidt');
  assert.equal(await page.locator('#oppName').inputValue(), 'TUS Schmidt');
  await page.goto(url);
  assert.equal(await page.locator('#oppNameHead').innerText(), 'SG Aachen');
  assert.equal(await page.locator('#homeScore').innerText(), '1');
  assert.deepEqual(errors, []);
});
