const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const test = require('node:test');
const playwright = require('playwright');

const app = path.resolve(__dirname, '..');
const mimeTypes = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript',
  '.webmanifest': 'application/manifest+json',
};

test('iPad landscape keeps live buttons and opponent board touch targets reachable', async t => {
  const server = http.createServer(async (req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    const file = pathname === '/' ? 'index.html' : pathname.slice(1);
    const mimeType = mimeTypes[path.extname(file)];
    if (!mimeType || file !== path.basename(file)) return res.writeHead(404).end();
    try {
      const content = await readFile(path.join(app, file));
      res.writeHead(200, { 'Content-Type': mimeType }).end(content);
    } catch (error) {
      res.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());

  const engine = process.env.QUICKSCOUT_BROWSER || 'chromium';
  const browser = await playwright[engine].launch({ executablePath: process.env.QUICKSCOUT_BROWSER_PATH });
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 1280, height: 740 }, hasTouch: true, reducedMotion: 'reduce',
  });
  // Dieser Test prüft die vollständige klassische Live-Ansicht; der Fokus-Modus hat einen eigenen Test.
  await page.addInitScript(() => localStorage.setItem('qs.focusMode', '0'));
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  const press = selector => page.locator(selector).tap();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await press('#startServe');

  async function checkLiveLayout(phase) {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.waitForFunction(() => window.scrollY === 0);
    assert.equal(await page.locator('#phase').innerText(), phase);
    const unobstructed = await page.evaluate(() => {
      const tabs = document.querySelector('.tabs').getBoundingClientRect();
      const bottom = document.querySelector('.bottom').getBoundingClientRect();
      const field = document.getElementById('flow').getBoundingClientRect();
      const opponent = document.getElementById('liveOpponentSix').getBoundingClientRect();
      const rails = tabs.right <= field.left && bottom.left >= opponent.right;
      const target = (selector, limit) => {
        const element = document.querySelector(selector);
        if (!element) return { selector, available: false };
        const { top, bottom, left, right, width, height } = element.getBoundingClientRect();
        const hit = document.elementFromPoint(left + width / 2, top + height / 2);
        return {
          selector, top, bottom, width, height, limit,
          available: height >= 44 && width >= 44 && top >= 0 && bottom <= limit && element.contains(hit),
        };
      };
      const fieldActions = ['[data-act="quick|EVV"]', '[data-act="quick|Gegner"]'];
      const reception = [...document.querySelectorAll('.receptionGrid button')];
      const receptionActions = reception.map(button => `[data-act="${button.dataset.act}"]`);
      const dockActions = ['[data-tab="rally"]', '[data-tab="opponent"]', '#undo', '#substitute', '#timeout', '#moreActions'];
      return {
        width: innerWidth, contentWidth: document.documentElement.scrollWidth, rails,
        actions: [
          ...[...fieldActions, ...receptionActions].map(selector => target(selector, innerHeight)),
          ...dockActions.map(selector => target(selector, innerHeight)),
        ],
      };
    });
    assert.equal(unobstructed.contentWidth, unobstructed.width, phase + ' scrolls horizontally');
    assert.ok(unobstructed.rails, phase + ' game controls cover the field');
    assert.equal(await page.locator('#liveOpponentSix .liveCourtSlot').count(), 6);
    for (const { available, ...geometry } of unobstructed.actions) {
      assert.ok(available, `${phase} ${geometry.selector} is obscured or undersized: ${JSON.stringify(geometry)}`);
    }
  }

  await checkLiveLayout('K2');
  await press('[data-act="quick|Gegner"]');
  await page.waitForFunction(() => document.getElementById('oppScore').textContent === '1', null, { timeout: 5000 });
  await page.evaluate(() => {
    const stored = JSON.parse(localStorage.getItem('evvQuickScoutV2'));
    const opponent = stored.st.teams.Gegner;
    const playerId = opponent.lineup[3];
    opponent.players[playerId].number = '42';
    stored.st.rallies.at(-1).chain = [{ side: 'Gegner', type: 'Attack', result: 'KILL', setTarget: 'III', route: 'IV', playerId, player: '#42' }];
    localStorage.setItem('evvQuickScoutV2', JSON.stringify(stored));
  });
  await page.reload();
  const attackHint = page.locator('[data-matchplan-opponent]');
  assert.match(await attackHint.innerText(), /#42 · P[1-6] · meiste Angriffspunkte\s+Match · 1\/1 Punkte · IV 1\/1 · kleines n/);
  assert.equal(await page.locator('[data-matchplan-current="k2"]').isVisible(), true);
  assert.equal(await page.locator('.receptionGrid .row').count(), 5);
  await checkLiveLayout('K1');
  await attackHint.tap();
  assert.match(await page.locator('[data-matchplan-section="opponent"]').innerText(), /Gegnerangriff · aktuelle Sechs/);

  await press('[data-tab="opponent"]');
  await press('[data-act="opponentCourt"]');
  const opponentMarker = page.locator('#opponentLineupCourt [data-opp-player="2"]');
  await opponentMarker.scrollIntoViewIfNeeded();
  await opponentMarker.tap();
  await page.locator('#oppPlayerNumber').waitFor({ state: 'visible', timeout: 5000 });
  assert.equal(await page.locator('#modalBox h2').innerText(), 'Gegner · P2');
});
