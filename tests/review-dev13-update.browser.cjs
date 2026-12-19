// Unabhängige Prüfung dev.13 (dev/agent-review13): Update-Mechanismus.
// Beide Tests schlagen auf dem geprüften Stand 170e69a fehl. Sie zeigen, dass Seite und App-Code
// unterschiedlicher Versionen zusammen laufen können, obwohl docs/UPDATE.md das ausschließt.
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const test = require('node:test');
const playwright = require('playwright');
require('../version.js');

const app = path.resolve(__dirname, '..');
const scope = '/evv-quickscout/';
const current = globalThis.EVV_VERSION;
const next = '7.19.1-qs2-dev.99.0';
const mime = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json' };

// release: 'candidate' = Arbeitsstand, 'next' = simulierte Folgeversion. In 'next' trägt app.js
// zusätzlich die Marke __appRelease="next", damit sichtbar wird, welcher App-Code läuft.
async function startServer(t) {
  const state = { release: 'candidate', delayApp: 0, staleVersion: false, staleAppPlain: false };
  const tag = /ASSET_TAG='([^']+)'/.exec(await readFile(path.join(app, 'sw.js'), 'utf8'))[1];
  const server = http.createServer(async (req, res) => {
    const relative = new URL(req.url, 'http://localhost').pathname.slice(scope.length) || 'index.html';
    const type = mime[path.extname(relative)];
    if (!req.url.startsWith(scope) || relative !== path.basename(relative) || !type) return res.writeHead(404).end();
    try {
      const plain = !req.url.includes('?');
      // CDN-Verzögerung: unversionierte URL liefert noch die alte Datei.
      const stale = (state.staleVersion && relative === 'version.js' && plain) || (state.staleAppPlain && relative === 'app.js' && plain);
      let body = await readFile(path.join(app, relative));
      if (!stale && state.release === 'next' && /\.(html|js|webmanifest)$/.test(relative)) {
        body = Buffer.from(body.toString('utf8').replaceAll(tag, 'qs2-dev990').replaceAll(JSON.stringify(current), JSON.stringify(next)) +
          (relative === 'app.js' ? '\n;globalThis.__appRelease="next";\n' : ''));
      }
      if (relative === 'app.js' && state.delayApp) await new Promise(resolve => setTimeout(resolve, state.delayApp));
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' }).end(body);
    } catch (error) {
      res.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  state.url = `http://127.0.0.1:${server.address().port}${scope}`;
  return state;
}

async function openBrowser(t) {
  const engine = process.env.QUICKSCOUT_BROWSER || 'chromium';
  const browser = await playwright[engine].launch({ executablePath: process.env.QUICKSCOUT_BROWSER_PATH });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 768, height: 1024 }, hasTouch: true });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  return { context, page };
}

const controllerVersion = page => page.evaluate(() => new Promise(resolve => {
  const worker = navigator.serviceWorker.controller;
  if (!worker) return resolve(null);
  const timer = setTimeout(() => resolve(null), 800);
  navigator.serviceWorker.addEventListener('message', event => {
    if (event.data?.type === 'version') { clearTimeout(timer); resolve(event.data.version); }
  }, { once: true });
  worker.postMessage({ type: 'version' });
}));
async function waitForController(page, version) {
  for (let i = 0; i < 60; i++) {
    if (await controllerVersion(page) === version) return;
    await page.waitForTimeout(250);
  }
  assert.fail(`Service Worker ${version} übernimmt nicht`);
}
const running = page => page.evaluate(() => ({ label: document.getElementById('buildLabel').textContent, app: globalThis.__appRelease || 'alt' }));

// Befund (wichtig): Langsames Hallen-WLAN. index.html der neuen Version kommt rechtzeitig aus dem Netz,
// app.js?v=<neu> braucht länger als 3 s. networkFirst fällt dann auf das gecachte app.js der ALTEN
// Version zurück. Neue Seite + alter App-Code laufen gemeinsam.
test('Langsames Netz: neue index.html darf nicht mit gecachtem alten app.js starten', async t => {
  const server = await startServer(t);
  const { page } = await openBrowser(t);
  await page.goto(server.url);
  await waitForController(page, current);

  server.release = 'next';
  server.staleVersion = true; // neuer SW installiert noch nicht (CDN-Verzögerung), alter SW bleibt aktiv
  server.delayApp = 4500;
  await page.goto(server.url, { timeout: 30000 });
  await page.waitForFunction(() => window.EVV_QS_TEST, null, { timeout: 30000 });
  const state = await running(page);
  assert.equal(state.label, `V${next}`, 'Ausgangslage: Seite und version.js der neuen Version');
  assert.equal(state.app, 'next', 'app.js muss zur geladenen index.html passen (läuft: alter App-Code)');
});

// Befund (klein): Die Installation prüft nur version.js. Liefert das CDN für die unversionierte URL
// noch das alte app.js, landet es im neuen Versions-Cache und läuft offline unter der neuen Versionsnummer.
test('Installation mit veraltetem app.js im CDN: Offline-Start mischt die Versionen', async t => {
  const server = await startServer(t);
  const { context, page } = await openBrowser(t);
  await page.goto(server.url);
  await waitForController(page, current);

  server.release = 'next';
  server.staleAppPlain = true;
  await page.evaluate(async () => { const registration = await navigator.serviceWorker.getRegistration(); await registration.update().catch(() => {}); });
  await waitForController(page, next);
  await context.setOffline(true);
  await page.goto(server.url);
  await page.waitForFunction(() => window.EVV_QS_TEST);
  const state = await running(page);
  assert.equal(state.label, `V${next}`);
  assert.equal(state.app, 'next', 'Versions-Cache enthält app.js der Vorversion');
});
