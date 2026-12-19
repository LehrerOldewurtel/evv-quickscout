// Behebung Prüfbefund 1 (dev.13): Die Kaderrolle „L“ darf gespeicherte Spiele nicht unlesbar machen.
// Libero ist, wer im Spielstand als Libero gemeldet ist. Alle Namen sind erfunden.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const roster = require('../roster.js');
const { boot, storeKey } = require('./team-vm.cjs');

const root = join(__dirname, '..');
const script = ['roster.js', 'matchplan.js', 'app.js'].map(file => readFileSync(join(root, file), 'utf8')).join('\n');

async function startedGame() {
  const device = boot(new Map(), script);
  const st = device.api.fresh();
  st.started = true;
  st.setStart = { rot: 1, oppRot: 1, serving: true, lineup: [...st.lineup], roles: { ...st.roles } };
  await device.importBackup({ st, opponent: { name: 'TV Probe' } });
  assert.equal(device.api.state().started, true);
  return device;
}
const kader = evv => JSON.stringify({ version: 1, evv, clubs: {} });

test('Rettungsweg: dev.13-Spielstand mit Feldspieler als „L“ im Spielstand und im Kader lädt wieder', async () => {
  const device = await startedGame();
  // So sah ein dev.13-Spielstand nach einer Kaderänderung im laufenden Spiel aus: die Rolle „L“
  // steht auch in teams.EVV.players. dev.13 meldete „Spielstand nicht lesbar“.
  const saved = JSON.parse(device.stored());
  assert.ok(saved.st.teams.EVV.lineup.includes('jens'));
  saved.st.teams.EVV.players.jens.role = 'L';
  device.storage.set(storeKey, JSON.stringify(saved));
  device.storage.set(roster.KADER_KEY, kader([{ id: 'jens', number: '7', name: 'Jens', role: 'L', active: true }]));

  const reloaded = boot(device.storage, script);
  const state = reloaded.api.state();
  assert.equal(state.started, true, 'Spielstand wird repariert geladen statt verworfen');
  assert.equal(JSON.stringify(state.lineup), JSON.stringify(saved.st.teams.EVV.lineup));
  assert.equal(JSON.stringify(state.liberoIds), JSON.stringify(saved.st.teams.EVV.liberos), 'Libero-Meldung des Spiels bleibt unverändert');
  // Im Spiel bleibt jens Feldspieler: Er ist als Angreifer wählbar, sobald er vorne steht.
  const attackers = new Set();
  for (let i = 0; i < 6; i++) {
    for (const option of reloaded.api.attackOptions()) attackers.add(option.id);
    reloaded.api.setLineup(state.lineup.slice(1).concat(state.lineup[0]), state.roles, 1);
  }
  assert.ok(attackers.has('jens'), 'Kaderrolle „L“ macht den Feldspieler im laufenden Spiel nicht zum Libero');
});

test('Laufendes Spiel: Reload nach Kaderänderung (Rolle L, neue Nummer) und weiteres Speichern', async () => {
  const device = await startedGame();
  const before = JSON.parse(device.stored()).st;
  device.storage.set(roster.KADER_KEY, kader([
    { id: 'dirk', number: '4', name: 'Dirk', role: 'L', active: true },
    { id: 'michael', number: '16', name: 'Michael', role: 'L', active: true },
  ]));
  const reloaded = boot(device.storage, script);
  assert.equal(reloaded.api.state().started, true);
  assert.equal(reloaded.api.state().rallies.length, before.rallies.length);
  // Nach dem Laden darf der Spielstand wieder geschrieben und erneut gelesen werden.
  reloaded.api.undoLast?.();
  const again = boot(device.storage, script);
  assert.equal(again.api.state().started, true, 'auch der zweite Reload liest den Spielstand');
});

test('Libero je Spiel: Ein Kader-Libero kann in einem Spiel Feldspieler sein, alte Spiele bleiben lesbar', async () => {
  const device = await startedGame();
  const saved = JSON.parse(device.stored());
  // In diesem Spiel spielt amar (Kaderrolle L) im Feld, kein Libero gemeldet.
  const lineup = saved.st.teams.EVV.lineup;
  const out = lineup[5];
  for (const key of ['lineup', 'start']) saved.st.teams.EVV[key] = saved.st.teams.EVV[key].map(id => id === out ? 'amar' : id);
  saved.st.teams.EVV.roles = Object.fromEntries(Object.entries(saved.st.teams.EVV.roles).map(([id, role]) => [id === out ? 'amar' : id, role]));
  saved.st.setStart.roles = saved.st.teams.EVV.roles;
  saved.st.teams.EVV.liberos = [];
  saved.st.teams.EVV.replacement = null;
  device.storage.set(storeKey, JSON.stringify(saved));
  const reloaded = boot(device.storage, script);
  assert.equal(reloaded.api.state().started, true);
  assert.ok(reloaded.api.state().lineup.includes('amar'));
});

// Prüfbefund 6: Ein Spielstand einer neueren Version mit unbekannten Feldern wird beim Laden und
// erneuten Speichern unverändert durchgereicht (Spielstand-Kern, EVV- und Gegner-Teil, Rallyes, Rahmen).
test('Unbekannte Felder einer neueren Version bleiben beim Speichern erhalten', async () => {
  const device = await startedGame();
  const saved = JSON.parse(device.stored());
  saved.zukunft = { a: 1 };
  saved.st.zukunftKern = { b: 2 };
  saved.st.teams.EVV.zukunftTeam = [3];
  saved.st.teams.Gegner.zukunftGegner = 4;
  saved.opponent.zukunftGegnerdaten = 5;
  saved.st.rallies = [{ set: 1, winner: 'EVV', servingBefore: true, rotation: 1, chain: [{ side: 'EVV', type: 'Serve', zukunftKontakt: 7 }], zukunftRally: 6 }];
  saved.st.rallyUndo = 'alt'; // wird beim Laden zu [] normalisiert: beweist, dass neu gespeichert wurde
  device.storage.set(storeKey, JSON.stringify(saved));
  const reloaded = boot(device.storage, script);
  assert.equal(reloaded.api.state().started, true);
  reloaded.api.undoLast();
  const out = JSON.parse(device.stored());
  assert.ok(Array.isArray(out.st.rallyUndo), 'Spielstand wurde von dieser Version neu geschrieben');
  assert.deepEqual(JSON.parse(JSON.stringify([out.zukunft, out.st.zukunftKern, out.st.teams.EVV.zukunftTeam, out.st.teams.Gegner.zukunftGegner,
    out.opponent.zukunftGegnerdaten, out.st.rallies[0].zukunftRally, out.st.rallies[0].chain[0].zukunftKontakt])),
    [{ a: 1 }, { b: 2 }, [3], 4, 5, 6, 7]);
});

// Nebenbefund: Backup-Import überschreibt einen neueren gespeicherten Plan desselben Gegners nicht.
test('Backup-Import: neuerer gespeicherter Plan desselben Gegners bleibt, älterer wird ersetzt', async () => {
  const PLAN_STORE = 'qs.targetPlans.v1';
  const planWith = (receiver, updatedAt) => ({ version: 1, rotations: { 1: { receiver: { number: receiver } } }, servers: {}, attackZones: {}, numbers: [], updatedAt });
  const library = plan => JSON.stringify({ 'tv probe': { name: 'TV Probe', plan, savedAt: '2026-12-01T10:00:00.000Z' } });
  const importWith = async (stored, imported) => {
    const device = boot(new Map(), script);
    device.storage.set(PLAN_STORE, library(stored));
    const st = device.api.fresh();
    st.targetPlan = imported;
    await device.importBackup({ st, opponent: { name: 'TV Probe' } });
    return JSON.parse(device.storage.get(PLAN_STORE))['tv probe'].plan.rotations[1].receiver.number;
  };
  assert.equal(await importWith(planWith('9', '2026-12-10T10:00:00.000Z'), planWith('5', '2026-12-05T10:00:00.000Z')), '9', 'neuerer Gerätespeicher-Plan bleibt');
  assert.equal(await importWith(planWith('9', '2026-12-01T10:00:00.000Z'), planWith('5', '2026-12-05T10:00:00.000Z')), '5', 'älterer Plan wird nach Rückfrage ersetzt');
});
