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
      const metrics = { k1: { count: 1, total: 3 }, middlePlus: { count: 1, total: 5 } };
      const editor = document.querySelector('#editor');
      const live = document.querySelector('#live');
      let config;
      const onDetails = focus => mount(editor, { match, metrics, focus, config, onChange });
      const redraw = () => mountLive(live, { match, metrics, onDetails, config });
      const onChange = next => {
        globalThis.savedMatchplan = next;
        config = JSON.parse(JSON.stringify(next));
        redraw();
      };
      redraw();
    });
    const liveScore = page.locator('[data-matchplan-detail="score"]');
    assert.match(await liveScore.innerText(), /10\/10/);
    await page.locator('[data-matchplan-detail="middlePlus"]').tap();
    const middle = page.locator('[data-matchplan-section="middlePlus"]');
    assert.equal(await middle.evaluate(element => element === document.activeElement), true);
    assert.match(await middle.innerText(), /1\/5 · Soll 1,8 Zuspiele/);
    assert.match(await middle.innerText(), /Kleine Stichprobe/);
    await page.locator('input[name="curve"]').fill('1:0, 7:12');
    await page.getByRole('button', { name: 'Trainerziele speichern' }).tap();
    assert.match(await page.getByRole('status').innerText(), /Zielkurve prüfen/);
    assert.equal(await page.evaluate(() => globalThis.savedMatchplan), undefined);
    await page.locator('input[name="curve"]').fill('0:0, 7:12');
    await page.getByRole('button', { name: 'Trainerziele speichern' }).tap();
    assert.match(await page.getByRole('status').innerText(), /Trainerziele gespeichert/);
    assert.match(await liveScore.innerText(), /10\/12 · −2/);
    assert.deepEqual(await page.evaluate(() => globalThis.savedMatchplan.curve), [[0, 0], [7, 12]]);
    await liveScore.tap();
    assert.equal(await page.locator('input[name="curve"]').inputValue(), '0:0, 7:12');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
