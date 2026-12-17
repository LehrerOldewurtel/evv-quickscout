const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const pw = require("playwright");
const engine = process.env.QUICKSCOUT_BROWSER || "chromium";

async function screenPoint(page, x, y) {
  return page.locator(".evv-court-board svg").evaluate((svg, point) => {
    const p = svg.createSVGPoint();
    p.x = point.x * 450;
    p.y = point.y * 900;
    const screen = p.matrixTransform(svg.getScreenCTM());
    return { x: screen.x, y: screen.y };
  }, { x, y });
}

async function setup(t, touch) {
  const browser = await pw[engine].launch({ executablePath: process.env.QUICKSCOUT_BROWSER_PATH });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 900, height: 1100 }, hasTouch: touch });
  const page = await context.newPage();
  await page.setContent('<main id="court"></main>');
  const root = path.join(__dirname, "..");
  await page.addStyleTag({ path: path.join(root, "court-board.css") });
  await page.addScriptTag({ path: path.join(root, "court-board.js") });
  await page.evaluate(() => {
    window.players = [
      { id: "start-er", team: "EVV", number: "12", position: 4, x: .5, y: .86 },
      { id: "lib", team: "Gegner", number: "17", position: 5, libero: true, x: .42, y: .8 },
    ];
    window.selection = null;
    window.saved = "";
    window.board = EVVCourtBoard.mount(document.getElementById("court"), {
      mode: "editor", players,
      onPlayerSelect: player => { window.selection = player.position; },
      onChange: drawing => { window.saved = JSON.stringify(drawing); },
    });
  });
  const touchSession = touch && engine === "chromium" ? await context.newCDPSession(page) : null;
  const tap = async selector => {
    if (!touchSession) return page.locator(selector).tap();
    const box = await page.locator(selector).boundingBox();
    const p = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await touchSession.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [p] });
    await touchSession.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  const drag = async (x1, y1, x2, y2) => {
    const a = await screenPoint(page, x1, y1);
    const b = await screenPoint(page, x2, y2);
    if (touchSession) {
      await touchSession.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [a] });
      await touchSession.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [b] });
      await touchSession.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } else if (touch) {
      // Playwright exposes native WebKit taps, but no touch drag API. Drive the
      // board's touch pointer handlers and emulate browser pointer capture.
      await page.evaluate(({ a, b }) => {
        const svg = document.querySelector(".evv-court-board svg");
        const original = svg.setPointerCapture;
        svg.setPointerCapture = () => {};
        try {
          const send = (target, type, point, buttons) => target.dispatchEvent(new PointerEvent(type, {
            bubbles: true, cancelable: true, pointerType: "touch", pointerId: 7,
            isPrimary: true, buttons, clientX: point.x, clientY: point.y,
          }));
          send(document.elementFromPoint(a.x, a.y) || svg, "pointerdown", a, 1);
          send(svg, "pointermove", b, 1);
          send(svg, "pointerup", b, 0);
        } finally {
          svg.setPointerCapture = original;
        }
      }, { a, b });
    } else {
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      await page.mouse.move(b.x, b.y, { steps: 4 });
      await page.mouse.up();
    }
  };
  return { page, drag, tap };
}

test("Feldeditor: fünf Pfeile, Auswahl, Ganzpfeil, Griffe, Undo/Redo, Reload und Live-Sperre", async t => {
  const { page, drag } = await setup(t, false);
  const state = () => page.evaluate(() => window.board.getDrawing());
  for (const [index, type] of ["ball", "set", "attack", "run", "defense"].entries()) {
    await page.locator(`[data-tool="${type}"]`).click();
    const y = .2 + index * .12;
    await drag(.18, y, .65, y);
  }
  assert.equal((await state()).arrows.length, 5);
  await page.locator('[data-tool=""]').click();
  await drag(.38, .2, .43, .23);
  let current = (await state()).arrows[0];
  assert.ok(current.from.y > .22);
  assert.ok(current.to.y > .22);
  await drag(current.to.x, current.to.y, .78, .29);
  current = (await state()).arrows[0];
  assert.ok(current.to.y > .27);
  assert.ok(current.from.y < .25);
  await drag(current.from.x, current.from.y, .14, .3);
  assert.ok((await state()).arrows[0].from.y > .28);
  await page.locator('[data-command="delete"]').click();
  assert.equal((await state()).arrows.length, 4);
  await page.locator('[data-command="undo"]').click();
  assert.equal((await state()).arrows.length, 5);
  await page.locator('[data-command="redo"]').click();
  assert.equal((await state()).arrows.length, 4);
  await page.evaluate(() => {
    const saved = JSON.parse(window.saved);
    window.board = EVVCourtBoard.mount(document.getElementById("court"), {
      mode: "live", players: window.players, drawing: saved,
      onPlayerSelect: player => { window.selection = player.position; },
    });
  });
  assert.equal((await state()).arrows.length, 4);
  await drag(.5, .93, .85, .85);
  assert.deepEqual((await state()).positions, {});
  await page.locator('[data-player="Gegner:lib"]').click();
  assert.equal(await page.evaluate(() => window.selection), 5);
});

test("Feldeditor: Touch erzeugt einen Pfeil und verschiebt einen Spieler nach Bestätigung", async t => {
  const { page, drag, tap } = await setup(t, true);
  await tap('[data-tool="set"]');
  await page.waitForFunction(() => document.querySelector('[data-tool="set"]').getAttribute("aria-pressed") === "true", null, { timeout: 5000 });
  await drag(.2, .26, .8, .37);
  await page.waitForFunction(() => window.saved && JSON.parse(window.saved).arrows.length === 1, null, { timeout: 5000 });
  await tap('[data-tool=""]');
  await page.waitForFunction(() => document.querySelector('[data-tool=""]').getAttribute("aria-pressed") === "true", null, { timeout: 5000 });
  await drag(.5, .93, .66, .84);
  const saved = await page.evaluate(() => JSON.parse(window.saved));
  assert.equal(saved.arrows.length, 1);
  assert.ok(saved.positions["EVV:start-er"].x > .6);
  assert.ok(saved.positions["EVV:start-er"].y < .8);
});
