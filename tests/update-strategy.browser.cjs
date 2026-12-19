// Update-Strategie: network-first für Seiten, Versions-Cache für Assets, Update-Hinweis.
// Der Testserver kann eine alte Veröffentlichung (Git-Stand), den Arbeitsstand („candidate“)
// oder eine simulierte Folgeversion („next“) ausliefern.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { readFile } = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const test = require('node:test');
const playwright = require('playwright');
require('../version.js');

const app = path.resolve(__dirname, '..');
const dev91 = '47987fe8fc696034a2f1924beb711d2de167b684';
const dev121 = '702c807';
const scope = '/evv-quickscout/';
const current = globalThis.EVV_VERSION;
const next = '7.19.1-qs2-dev.99.0';
const mime = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json' };

async function startServer(t) {
  const state = { release: 'candidate', slow: false, requests: [] };
  const tag = /ASSET_TAG='([^']+)'/.exec(await readFile(path.join(app, 'sw.js'), 'utf8'))[1];
  const server = http.createServer(async (req, res) => {
    const relative = new URL(req.url, 'http://localhost').pathname.slice(scope.length) || 'index.html';
    const type = mime[path.extname(relative)];
    if (!req.url.startsWith(scope) || relative !== path.basename(relative) || !type) return res.writeHead(404).end();
    state.requests.push(req.url);
    if (state.slow && type === 'text/html') return; // Netz hängt: Antwort kommt nie
    try {
      let body;
      const stale = state.staleVersion && relative === 'version.js' && !req.url.includes('?');
      if (stale || state.release === 'candidate' || state.release === 'next') {
        body = await readFile(path.join(app, relative));
        if (!stale && state.release === 'next' && /\.(html|js|webmanifest)$/.test(relative)) {
          body = Buffer.from(body.toString('utf8').replaceAll(tag, 'qs2-dev990').replaceAll(JSON.stringify(current), JSON.stringify(next)));
        }
      } else {
        body = execFileSync('git', ['show', `${state.release}:${relative}`], { cwd: app, stdio: ['ignore', 'pipe', 'ignore'] });
      }
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' }).end(body);
    } catch (error) {
      res.writeHead(error.code === 'ENOENT' || error.status === 128 ? 404 : 500).end();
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
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  return { context, page, errors };
}

// Version des steuernden Service Workers (alte Fassungen antworten nicht → null).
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
const label = page => page.locator('#buildLabel').innerText();

for (const [name, legacy, oldLabel, release, newVersion] of [
  ['dev.9.1', dev91, /dev\.9\.1$/, 'candidate', current],
  ['dev.12.1', dev121, /dev\.12\.1$/, 'next', next],
]) {
  test(`Altgerät ${name} mit cache-first-SW: index.html zeigt beim nächsten Online-Aufruf die neue Version`, async t => {
    const server = await startServer(t);
    const { page, errors } = await openBrowser(t);
    server.release = legacy;
    await page.goto(server.url);
    assert.match(await label(page), oldLabel);
    await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
    await page.evaluate(() => localStorage.setItem('qsUpdateProbe', 'Spielstand bleibt'));

    // Veröffentlichung: Der Server liefert ab jetzt neue sw.js/version.js/index.html.
    server.release = release;
    // Erster Aufruf: Der alte SW antwortet noch aus seinem Cache, der Browser prüft dabei
    // aber das alte Registrierungs-URL (sw.js?v=…) und installiert den neuen SW.
    await page.goto(server.url);
    await waitForController(page, newVersion);
    // Nächster Aufruf: network-first liefert die neue index.html.
    await page.goto(server.url);
    assert.equal(await label(page), `V${newVersion}`);
    assert.equal(await page.evaluate(() => localStorage.getItem('qsUpdateProbe')), 'Spielstand bleibt');
    assert.deepEqual(errors, []);
  });
}

test('Neuer SW: Update-Suche, Hinweis ohne Reload in offener Rallye, sofortige neue Version, offline und langsames Netz', async t => {
  const server = await startServer(t);
  const { context, page, errors } = await openBrowser(t);
  await page.goto(server.url);
  assert.equal(await label(page), `V${current}`);
  await waitForController(page, current);
  // Erstinstallation ist kein Update.
  assert.equal(await page.locator('#updateNotice').isVisible(), false);

  // (c) „Nach Update suchen“ unter Mehr zeigt die installierte Version und „aktuell“.
  await page.locator('#moreActions').tap();
  await page.locator('#updateCheck').tap();
  await page.locator('#updateNoticeText', { hasText: 'aktuell' }).waitFor();
  assert.equal(await page.locator('#updateNoticeText').innerText(), `Installiert: V${current} · aktuell`);
  assert.equal(await page.locator('#updateReload').isVisible(), false);
  await page.locator('#updateNoticeClose').tap();

  // Spiel beginnen und eine Rallye öffnen.
  await page.locator('#oppName').fill('SG Aachen');
  await page.locator('#ssStart').tap();
  await page.locator('[data-act="quick|EVV"]').tap();
  await page.locator('[data-act="serve|IN"]').tap();
  assert.equal(await page.evaluate(() => QSUpdate.rallyOpen()), true);
  const saved = await page.evaluate(() => localStorage.getItem('evvQuickScoutV2'));
  await page.evaluate(() => { window.__ohneReload = true; });

  // (a/d) Neue Version veröffentlicht. Rückkehr in den Vordergrund löst die Prüfung aus.
  server.release = 'next';
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.locator('#updateNoticeText', { hasText: 'Neue Version verfügbar' }).waitFor();
  assert.equal(await page.locator('#updateNoticeText').innerText(), `Neue Version verfügbar (V${next}) – jetzt laden`);
  // Der neue SW übernimmt im Hintergrund, die Seite lädt aber nicht von selbst neu.
  await waitForController(page, next);
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => window.__ohneReload), true);
  await page.locator('#updateReload').tap();
  await page.locator('#updateNoticeText', { hasText: 'Erst die Rallye abschließen' }).waitFor();
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => window.__ohneReload), true, 'kein Neuladen während offener Rallye');
  assert.equal(await label(page), `V${current}`);

  // Rallye schließen, dann lädt der Button die neue Version; der Spielstand bleibt.
  await page.locator('[data-act="back"]').tap();
  await Promise.all([page.waitForEvent('load'), page.locator('#updateReload').tap()]);
  assert.equal(await label(page), `V${next}`);
  assert.equal(await page.evaluate(() => localStorage.getItem('evvQuickScoutV2')), saved);
  assert.equal(await page.locator('#homeScore').innerText(), '1');

  // (b) Offline liefert der Cache die installierte Version; die Update-Suche meldet das.
  await context.setOffline(true);
  await page.goto(server.url);
  assert.equal(await label(page), `V${next}`);
  assert.equal(await page.locator('#oppNameHead').innerText(), 'SG Aachen');
  await page.locator('#moreActions').tap();
  await page.locator('#updateCheck').tap();
  await page.locator('#updateNoticeText', { hasText: 'keine Verbindung' }).waitFor();
  await context.setOffline(false);

  // Hängendes Netz: Nach dem Zeitlimit kommt die App aus dem Cache.
  server.slow = true;
  const started = Date.now();
  await page.goto(server.url, { timeout: 12000 });
  assert.equal(await label(page), `V${next}`);
  assert.ok(Date.now() - started < 9000, `Cache-Fallback nach ${Date.now() - started} ms`);
  assert.deepEqual(errors, []);
});

test('Ein unvollständig veröffentlichter Stand (version.js passt nicht zu sw.js) ersetzt den aktiven SW nicht', async t => {
  const server = await startServer(t);
  const { page } = await openBrowser(t);
  await page.goto(server.url);
  await waitForController(page, current);
  // CDN liefert neue sw.js, für den Cache-Abruf von version.js aber noch die alte Datei.
  server.release = 'next';
  server.staleVersion = true;
  await page.evaluate(async () => { const registration = await navigator.serviceWorker.getRegistration(); await registration.update().catch(() => {}); });
  await page.waitForTimeout(1500);
  assert.equal(await controllerVersion(page), current);
  // Sobald der Stand vollständig ist, klappt die nächste Prüfung.
  server.staleVersion = false;
  await page.evaluate(async () => { const registration = await navigator.serviceWorker.getRegistration(); await registration.update().catch(() => {}); });
  await waitForController(page, next);
});
