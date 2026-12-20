// Unabhängige Prüfung dev.13 (dev/agent-review13). Jeder Test hält einen bestätigten Befund fest
// und schlägt auf dem geprüften Stand 170e69a fehl. Alle Namen sind erfunden.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const roster = require('../roster.js');
const plan = require('../matchplan.js');
const scouting = require('../scouting-analysis.js');
const { boot, storeKey } = require('./team-vm.cjs');

const root = join(__dirname, '..');
const script = ['roster.js', 'matchplan.js', 'app.js'].map(file => readFileSync(join(root, file), 'utf8')).join('\n');

// Gestarteter Satz mit der Standard-Startsechs (johann, michael, janik, jens, arthur, dirk).
async function startedGame() {
  const device = boot(new Map(), script);
  const st = device.api.fresh();
  st.started = true;
  st.setStart = { rot: 1, oppRot: 1, serving: true, lineup: [...st.lineup], roles: { ...st.roles } };
  await device.importBackup({ st, opponent: { name: 'TV Probe' } });
  assert.equal(device.api.state().started, true, 'Ausgangslage: Spielstand ist gestartet');
  assert.ok(device.stored(), 'Ausgangslage: Spielstand liegt im Gerätespeicher');
  return device;
}

// Befund 1 (kritisch): Ein Spielbericht, in dem ein fester Feldspieler als Libero gemeldet ist,
// setzt dessen Kaderrolle auf „L“. Danach lädt jeder Spielstand mit ihm in der Sechs nicht mehr.
test('Kader: Spielbericht mit Feldspieler als Libero macht laufende und alte Spielstände unlesbar', async () => {
  const device = await startedGame();
  const sams = [
    'A Erkelenzer VV II',
    '6 Prüf, Johann',
    '16 Test, Michael',
    'A Libero',
    '7 Probe, Jens',
    'A Offizielle',
  ].join('\n');
  const team = roster.parseRosterText(sams).teams[0];
  assert.equal(team.players.find(player => player.number === '7').libero, true);
  const base = [{ id: 'jens', number: '7', name: 'Jens', role: 'MB', active: true }];
  const merged = roster.mergeEvvPlayers(base, team.players);
  assert.equal(merged.players.find(player => player.id === 'jens').role, 'L', 'Import überschreibt die Rolle des festen Spielers');
  device.storage.set(roster.KADER_KEY, JSON.stringify({ version: 1, evv: merged.players, clubs: {} }));

  const reloaded = boot(device.storage, script);
  assert.equal(reloaded.api.state().started, true, 'Spielstand mit jens in der Startsechs muss nach dem Kaderimport weiter laden');
});

// Gleicher Befund über den Kader-Dialog: Rolle eines festen Spielers auf „L“ ändern.
test('Kader: Rolle „L“ für einen Spieler der Startsechs blockiert den Spielstand', async () => {
  const device = await startedGame();
  device.storage.set(roster.KADER_KEY, JSON.stringify({ version: 1, evv: [{ id: 'dirk', number: '4', name: 'Dirk', role: 'L', active: true }], clubs: {} }));
  const reloaded = boot(device.storage, script);
  assert.equal(reloaded.api.state().started, true, 'Kaderrolle darf die Gültigkeit eines gespeicherten Spiels nicht ändern');
});

// Befund 2 (wichtig): Zwei Spieler desselben Vornamens im Spielbericht landen beide beim festen Spieler.
// Der zweite überschreibt Nummer und Rolle, ein Spieler fehlt danach im Kader.
test('Kader: gleiche Vornamen im Spielbericht werden auf einen festen Spieler zusammengelegt', () => {
  const incoming = [
    { number: '12', name: 'Jonas A.', firstName: 'Jonas', fullName: 'Jonas Alpha', role: '', libero: false },
    { number: '3', name: 'Jonas B.', firstName: 'Jonas', fullName: 'Jonas Beta', role: '', libero: false },
  ];
  const base = [{ id: 'jonas', number: '12', name: 'Jonas', role: 'D', active: true }];
  const merged = roster.mergeEvvPlayers(base, incoming);
  assert.equal(merged.players.length, 2, 'beide Spieler des Spielberichts müssen im Kader stehen');
  assert.equal(merged.players.find(player => player.id === 'jonas').number, '12', 'Nummer des festen Spielers bleibt');
});

// Befund 3 (wichtig): Ein Ass auf den geplanten Annahmespieler (A0-Annahme mit Spieler erfasst)
// zählt im Soll/Ist nicht als Treffer, sondern als „ohne Angabe“.
function evvServe({ result = 'IN', receiver = '#26', quality = null, zone = null, winner = 'EVV' } = {}) {
  const chain = [{ side: 'EVV', type: 'Serve', player: 'johann', playerId: 'johann', result, serveTargetZone: zone }];
  if (receiver) chain.push({ side: 'Gegner', type: 'Reception', player: receiver, playerId: `opp-${receiver.slice(1)}`, quality: result === 'ACE' ? 'A0' : quality });
  return { set: 1, servingBefore: true, rotation: 1, opponentRotation: 1, winner, chain };
}
const PLAN = { rotations: { 1: { receiver: '#26' } } };
const resolve = target => plan.resolveServePlan(PLAN, target);

test('Soll/Ist: Ass auf den geplanten Annahmespieler zählt als Treffer mit Druck', () => {
  const result = scouting.servePlanCompliance([evvServe({ result: 'ACE' }), evvServe({ quality: 'A2', winner: 'Gegner' })], { resolve });
  assert.equal(result.unknown, 0, 'Ass mit erfasstem Empfänger ist feststellbar');
  assert.equal(result.hit, 2);
  assert.equal(result.hitResult.aces, 1);
  assert.equal(result.hitResult.pressure, 1);
});

test('„Plan prüfen“: Asse auf den geplanten Annahmespieler zählen als Druck', () => {
  const target = { receiver: { number: '26' }, zone: null };
  const rallies = [...Array.from({ length: 5 }, () => evvServe({ quality: 'A3', winner: 'Gegner' })),
    ...Array.from({ length: 3 }, () => evvServe({ result: 'ACE' }))];
  const stats = scouting.serveTargetStats(rallies, target);
  assert.equal(stats.rated, 8, 'drei Asse gehören in den Nenner');
  assert.equal(stats.check, false, 'drei Asse bei acht Aufschlägen: Plan funktioniert, kein „Plan prüfen“');
});

test('Gleiche Ass-Situation mit Zonenziel wird bereits korrekt gezählt (Vergleich)', () => {
  const stats = scouting.serveTargetStats([evvServe({ result: 'ACE', zone: 6 })], { zone: 6 });
  assert.deepEqual([stats.rated, stats.pressure], [1, 1]);
  assert.equal(storeKey, 'evvQuickScoutV2');
});

