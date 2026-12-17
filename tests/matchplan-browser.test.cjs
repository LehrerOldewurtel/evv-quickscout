const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const playwright = require('playwright');

const source = path.resolve(__dirname, '..', 'matchplan.js');

test('Matchplan-Live-Leiste öffnet Quoten, der Editor validiert und speichert Trainerziele', async () => {
  const engine = process.env.QUICKSCOUT_BROWSER || 'chromium';
  const browser = await playwright[engine].launch({ executablePath: process.env.QUICKSCOUT_BROWSER_PATH });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.setContent('<div id="live"></div><main id="editor"></main>');
    await page.addScriptTag({ path: source });
    await page.evaluate(() => {
      const { mount, mountLive } = globalThis.EVV_MATCHPLAN;
      const match = { started: true, set: 1, e: 10, o: 7, rot: 1, rallies: [] };
      const liveMetrics = { k1: { count: 1, total: 3 }, k2: { count: 2, total: 5 }, middlePlus: { count: 1, total: 5 } };
      const metrics = { ...liveMetrics, k1: { count: 9, total: 10 }, k2: { count: 9, total: 10 } };
      const editor = document.querySelector('#editor');
      const live = document.querySelector('#live');
      let config;
      const onDetails = focus => mount(editor, { match, metrics, liveMetrics, focus, config, onChange });
      const redraw = () => mountLive(live, { match, metrics, liveMetrics, onDetails, config });
      const onChange = next => {
        globalThis.savedMatchplan = next;
        config = JSON.parse(JSON.stringify(next));
        redraw();
      };
      redraw();
    });
    const liveScore = page.locator('[data-matchplan-detail="score"]');
    assert.match(await liveScore.innerText(), /10\/10/);
    const earlyHint = page.locator('[data-matchplan-hint="k1"]');
    assert.match(await earlyHint.innerText(), /früher Hinweis/);
    assert.match(await earlyHint.innerText(), /1\/3.*Soll 60 %.*kleine Stichprobe \(3\/8\)/);
    assert.equal(await earlyHint.getAttribute('class'), 'matchplan-neutral');
    const liveK2 = page.locator('[data-matchplan-current="k2"]');
    assert.equal(await liveK2.isVisible(), true);
    assert.match(await liveK2.innerText(), /Satz 1 · Ist 40 % · 2\/5 · Soll 35 % · n=5\/8/);
    await liveK2.tap();
    assert.equal(await page.locator('[data-matchplan-section="k2"]').evaluate(element => element === document.activeElement), true);
    await earlyHint.tap();
    const k1 = page.locator('[data-matchplan-section="k1"]');
    assert.equal(await k1.evaluate(element => element === document.activeElement), true);
    assert.deepEqual((await k1.getByRole('cell').allTextContents()).slice(0, 2), ['33,3 % · 1/3', '90 % · 9/10']);
    const middleButton = page.locator('[data-matchplan-detail="middlePlus"]');
    assert.equal(await middleButton.isVisible(), false);
    await page.getByText('Quoten und Rotation').tap();
    await middleButton.tap();
    const middle = page.locator('[data-matchplan-section="middlePlus"]');
    assert.equal(await middle.evaluate(element => element === document.activeElement), true);
    assert.match(await middle.innerText(), /1\/5 · Soll 1,8 Zuspiele/);
    assert.match(await middle.innerText(), /Kleine Stichprobe/);
    await page.locator('input[name="curve"]').fill('1:0, 7:12');
    await page.getByRole('button', { name: 'Trainerziele speichern' }).tap();
    assert.match(await page.getByRole('status').innerText(), /Zielkurve prüfen/);
    assert.equal(await page.evaluate(() => globalThis.savedMatchplan), undefined);
    await page.locator('input[name="curve"]').fill('0:0, 7:12');
    await page.locator('input[name="k2"]').fill('45');
    await page.getByRole('button', { name: 'Trainerziele speichern' }).tap();
    assert.match(await page.getByRole('status').innerText(), /Trainerziele gespeichert/);
    assert.match(await liveScore.innerText(), /10\/12 · −2/);
    assert.match(await liveK2.innerText(), /Ist 40 % · 2\/5 · Soll 45 %/);
    assert.deepEqual(await page.evaluate(() => globalThis.savedMatchplan.curve), [[0, 0], [7, 12]]);
    await liveScore.tap();
    assert.equal(await page.locator('input[name="curve"]').inputValue(), '0:0, 7:12');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
