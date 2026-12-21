const assert = require('node:assert/strict');
const { mkdir, readFile, writeFile, mkdtemp } = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { after, before, test } = require('node:test');
const playwright = require('playwright');

const app = path.resolve(__dirname, '..');
const engine = process.env.QUICKSCOUT_BROWSER || 'chromium';
const evidence = process.env.QUICKSCOUT_SCREENSHOTS;
const assets = new Map([
  ['index.html', 'text/html'], ['spiel.html', 'text/html'], ['start.html', 'text/html'], ['app.js', 'text/javascript'], ['compact.js', 'text/javascript'],
  ['sw.js', 'text/javascript'], ['version.js', 'text/javascript'], ['styles.css', 'text/css'],
  ['manifest.webmanifest', 'application/manifest+json'],
  ['formationen.js', 'text/javascript'], ['court-board.js', 'text/javascript'],
  ['scouting-analysis.js', 'text/javascript'], ['coaching.js', 'text/javascript'], ['matchplan.js', 'text/javascript'],
  ['court-board.css', 'text/css'], ['matchplan.css', 'text/css'], ['quickscout-theme.css', 'text/css'], ['live-ux.css', 'text/css'],
  ['video-entry.js', 'text/javascript'], ['video-entry.css', 'text/css'],
]);
let server;
let browser;
let base;

before(async () => {
  if (evidence) await mkdir(evidence, { recursive: true });
  server = http.createServer(async (req, res) => {
    const file = new URL(req.url, 'http://localhost').pathname.slice(1) || 'index.html';
    if (!assets.has(file)) return res.writeHead(404).end();
    try {
      res.writeHead(200, { 'Content-Type': assets.get(file) }).end(await readFile(path.join(app, file)));
    } catch (error) {
      res.destroy(error);
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await playwright[engine].launch({ executablePath: process.env.QUICKSCOUT_BROWSER_PATH });
});
after(async () => {
  await browser?.close();
  server?.close();
});

async function open(t, viewport = { width: 1180, height: 820 }) {
  const context = await browser.newContext({ hasTouch: true, viewport, acceptDownloads: true });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', dialog => dialog.accept());
  await page.goto(base);
  t.after(() => assert.deepEqual(errors, []));
  const press = async selector => {
    if (['#exportData', '#importData', '#newMatch'].includes(selector) && !await page.locator('#extraActions').isVisible()) await page.locator('#moreActions').tap();
    return page.locator(selector).first().tap();
  };
  return { page, press };
}
const state = page => page.evaluate(() => window.EVV_QS_TEST.state());
const shot = async (page, name, selector) => {
  if (!evidence) return;
  await page.locator('#toast').waitFor({ state: 'hidden' }).catch(() => {});
  const file = path.join(evidence, `dev13-matchplan-${name}.png`);
  if (selector) await page.locator(selector).screenshot({ path: file });
  else await page.screenshot({ path: file });
};
// Alle sichtbaren Bedienelemente im Plan-Editor müssen mindestens 48 px hoch sein.
async function assertTouchTargets(page, selector) {
  const small = await page.locator(selector).evaluateAll(elements => elements
    .filter(element => element.getClientRects().length)
    .map(element => [element.id || element.dataset.planKey || element.textContent.trim().slice(0, 30), element.getBoundingClientRect().height])
    .filter(([, height]) => height < 47.5));
  assert.deepEqual(small, []);
}

async function createPlan(page, press, screenshot = 'editor') {
  await page.locator('#oppName').fill('TV Plan');
  await press('[data-tab="matchplan"]');
  assert.equal(await page.locator('#setup').isVisible(), false, 'Matchplan vor dem Spiel ohne Spieleinrichtung darüber');
  assert.match(await page.locator('#targetPlanEditor h2').innerText(), /vor dem Spiel/);
  for (const number of ['26', '12']) {
    await page.locator('#planNumberInput').fill(number);
    await press('#planNumberAdd');
  }
  const select = (kind, key, field) => page.locator(`[data-plan="${kind}"][data-plan-key="${key}"][data-plan-field="${field}"]`);
  await select('rot', 1, 'receiver').selectOption('#26');
  await select('rot', 1, 'zone').selectOption('6');
  await select('rot', 2, 'receiver').selectOption('P5');
  await select('srv', 'johann', 'kind').selectOption('jumpFloat');
  await select('srv', 'johann', 'zone').selectOption('1');
  await page.locator('[data-plan-route="IV"]').selectOption('1');
  assert.match(await page.locator('#targetPlanStatus').innerText(), /gespeichert/);
  await assertTouchTargets(page, '#targetPlanEditor select, #targetPlanEditor button, #targetPlanEditor input');
  await shot(page, screenshot);
  const plan = (await state(page)).targetPlan;
  assert.deepEqual(plan.rotations[1], { receiver: { number: '26' }, zone: 6, kind: null });
  assert.deepEqual(plan.rotations[2].receiver, { position: 5 });
  assert.deepEqual(plan.servers.johann, { receiver: null, zone: 1, kind: 'jumpFloat' });
  assert.deepEqual(plan.attackZones, { IV: 1 });
}

// Gegner-Annahmespieler #26 auf P5 und #12 auf P4 eintragen.
async function opponentNumbers(page, press) {
  await press('[data-tab="opponent"]');
  await press('[data-act="opponentCourt"]');
  for (const [position, number, role] of [[5, '26', 'AA'], [4, '12', 'AA']]) {
    await press(`[data-opp-player="${position}"]`);
    await page.locator('#oppPlayerNumber').fill(number);
    await page.locator('#oppPlayerRole').selectOption(role);
    await press('#saveOppPlayer');
  }
  await press('#oppClose');
  await press('[data-tab="rally"]');
}

test('Matchplan mit Soll-Vorgaben: Plan anlegen, Live-Zeile, Soll/Ist, Auszeit, Reload, Export/Import und Übernahme', async t => {
  const { page, press } = await open(t);
  await createPlan(page, press);
  await page.reload();
  assert.equal((await state(page)).targetPlan.rotations[1].zone, 6, 'Plan übersteht Reload vor dem Spiel');
  await press('[data-tab="rally"]');
  await page.locator('#oppName').fill('TV Plan');
  await press('#startServe');
  assert.equal((await state(page)).targetPlan.servers.johann.kind, 'jumpFloat', 'Plan gilt im gestarteten Spiel');
  await opponentNumbers(page, press);

  // Live K2: zuerst der Plan, keine zusätzlichen Buttons im Fokus-Modus.
  assert.equal(await page.evaluate(() => document.body.classList.contains('focusMode')), true);
  const line = page.locator('#livePlanLine');
  assert.match(await line.innerText(), /^Plan: #26 AA · Zone 6 · Sprungfloat/);
  assert.match(await line.innerText(), /Ziel aus Gegner-R1 · Art aus Aufschläger-Standard/);
  assert.equal(await line.locator('button').count(), 0);
  const order = await page.locator('#flow .servePlanHint, #flow [data-act="serve|IN"]').evaluateAll(list => list.map(element => element.id || element.dataset.act || 'hint'));
  assert.equal(order[0], 'livePlanLine', 'Planzeile steht über den Aufschlag-Buttons');
  await shot(page, 'live-k2');

  // Rallye 1: Plantreffer #26 (A3) mit EVV-Angriff in Zone 1, Gegnerfehler.
  const act = prefix => page.locator(`#flow [data-act^="${prefix}"]`).first().tap();
  await act('serve|IN');
  await act('sz|6');
  await act('sk|jumpFloat');
  await act('or|#26|A3');
  await act('ob2|SET');
  await act('os|');
  await act('of|DEFENSE');
  await act('ed|');
  await act('b2|SET');
  await act('es|');
  await act('att|');
  await act('fin|CONTINUE');
  await act('pz|1');
  await act('od|D1');
  await act('ob2|OVER|4');
  await act('ob2r|ERROR');
  // Rallyes 2–5: weitere Aufschläge auf #26, alle A3.
  for (let index = 0; index < 4; index++) {
    await act('serve|IN');
    await act('or|#26|A3');
    await act('ob2|OVER|4');
    await act('ob2r|ERROR');
  }
  assert.equal((await state(page)).rallies.length, 5);
  assert.equal(await line.getAttribute('data-plan-check'), '1', 'ab fünf bewerteten Aufschlägen deutlicher Hinweis');
  assert.match(await line.innerText(), /Plan prüfen: #26 AA 5\/5 A3, Druck 0\/5/);
  await shot(page, 'live-k2-pruefen');
  // Rallye 6: Abweichung auf #12 mit Druck.
  await act('serve|IN');
  await act('sz|9');
  await act('or|#12|A1');
  await act('ob2|OVER|4');
  await act('ob2r|ERROR');
  assert.equal((await state(page)).rallies.length, 6);

  // Auszeit: „Plan jetzt“ für Gegner-R1 und den aktuellen Aufschläger.
  await press('#timeout');
  await press('#toEVV');
  const planNow = page.locator('#timeoutQuick [data-quick="plan"]');
  assert.match(await planNow.innerText(), /Plan jetzt · Gegner R1 · Aufschlag Johann #6: #26 AA · Zone 6 · Sprungfloat · R1 aufs Ziel 5\/6/);
  assert.match(await planNow.innerText(), /Plan prüfen/);
  await shot(page, 'auszeit', '#modalBox');
  await press('#timeoutClose');

  // Analyse: Soll/Ist mit Nennern.
  await press('[data-tab="stats"]');
  const report = page.locator('#planComplianceReport');
  assert.match(await report.locator('[data-plan-card="serve"]').innerText(), /5\/6 · 6 mit Plan/);
  assert.match(await report.locator('[data-compliance-table="rotation"]').innerText(), /Gegner-R1[\s\S]*6\/6[\s\S]*5\/6/);
  assert.match(await report.locator('[data-compliance-table="server"]').innerText(), /Johann #6/);
  assert.match(await report.locator('[data-plan-card="attack"]').innerText(), /1 mit Zone/);
  assert.match(await report.locator('[data-compliance-table="attack"]').innerText(), /Zone/);
  await report.evaluate(element => window.scrollTo(0, element.getBoundingClientRect().top + window.scrollY - 90));
  await shot(page, 'soll-ist');

  // Matchplan-Ansicht im Spiel: Editor und Soll/Ist.
  await press('[data-tab="matchplan"]');
  assert.match(await page.locator('#planCompliance').innerText(), /Matchplan · Soll\/Ist · Match/);
  assert.equal(await page.locator('[data-plan="rot"][data-plan-key="1"][data-plan-field="receiver"]').inputValue(), '#26');
  assert.equal(await page.locator('#planAdopt').count(), 0, 'eigener Plan wird nicht erneut angeboten');

  // Reload im Spiel.
  await page.reload();
  await press('[data-tab="rally"]');
  assert.match(await page.locator('#livePlanLine').innerText(), /^Plan: #26/);
  assert.equal((await state(page)).rallies.length, 6);

  // Export enthält den Plan.
  const download = page.waitForEvent('download');
  await press('#exportData');
  const file = await (await download).path();
  const payload = JSON.parse(await readFile(file, 'utf8'));
  assert.deepEqual(payload.match.targetPlan.rotations[1], { receiver: { number: '26' }, zone: 6, kind: null });

  // Neues Spiel gegen denselben Gegner: Plan wird angeboten und übernommen.
  await press('#newMatch');
  await press('#nmConfirm');
  assert.equal((await state(page)).targetPlan, undefined, 'neues Spiel beginnt ohne Plan');
  await page.locator('#oppName').fill('TV Plan');
  await page.locator('#setupPlanAdopt').waitFor();
  await shot(page, 'uebernehmen', '#setupPlanOffer');
  await press('#setupPlanAdopt');
  assert.deepEqual((await state(page)).targetPlan.servers.johann, { receiver: null, zone: 1, kind: 'jumpFloat' });
  assert.equal(await page.locator('#setupPlanAdopt').count(), 0);
  await page.locator('#oppName').fill('Anderer Gegner');
  assert.equal(await page.locator('#setupPlanOffer').isVisible(), false, 'kein Angebot für einen anderen Gegner');

  // Import des exportierten Spielstands stellt Plan und Rallyes wieder her.
  const chooser = page.waitForEvent('filechooser');
  await press('#importData');
  await (await chooser).setFiles(file);
  await page.waitForFunction(() => window.EVV_QS_TEST.state().rallies.length === 6);
  const imported = await state(page);
  assert.equal(imported.targetPlan.rotations[1].receiver.number, '26');
  assert.equal(imported.targetPlan.attackZones.IV, 1);
});

test('Plan-Editor im Hochformat: Touch-Ziele und kein horizontales Scrollen', async t => {
  const { page, press } = await open(t, { width: 820, height: 1180 });
  await createPlan(page, press, 'editor-hoch');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(overflow <= 1, `horizontales Scrollen: ${overflow}px`);
});
