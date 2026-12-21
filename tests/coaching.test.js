const { test } = require('node:test');
const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const coaching = require('../coaching.js');
const { SMALL_SAMPLE } = require('../scouting-analysis.js');

const { buildTips, topTips, pickLive, wobbleFindings, transitionStats, middleStats, blockSituationStats, THRESHOLDS } = coaching;

// ---------- Synthetische Ballwechsel ----------
// K1: Gegneraufschlag, EVV-Annahme, optional Erstangriff.
function k1({ rotation = 1, receiver = 'amar', quality = 'A3', attacker = 'felix', route = 'IV', result = null, winner = 'EVV', set = 1, oppRot = 1 } = {}) {
  const chain = [{ side: 'Gegner', type: 'Serve', player: '#9', result: 'IN' }, { side: 'EVV', type: 'Reception', player: receiver, quality }];
  if (result) chain.push({ side: 'EVV', type: 'Set', target: route, player: 'johann' }, { side: 'EVV', type: 'Attack', player: attacker, route, result });
  return { chain, winner, servingBefore: false, phase: 'K1', rotation, opponentRotation: oppRot, set };
}
// K2: EVV-Aufschlag, Gegnerannahme, optional Gegnerangriff und EVV-Übergangsangriff.
function k2({ server = 'jonas', serve = 'IN', receiver = '#7', quality = 'A2', zone = null, kind = null, oppAttack = null, oppPlayer = null, oppRoute = 'IV',
  targetZone = null, defense = 'D2', attacker = null, route = 'IV', result = null, oppBlock = null, winner = 'EVV', rotation = 1, oppRot = 2, set = 1 } = {}) {
  const chain = [{ side: 'EVV', type: 'Serve', player: server, result: serve, ...(zone ? { serveTargetZone: zone } : {}), ...(kind ? { serveKind: kind } : {}) }];
  if (serve === 'IN' && quality) chain.push({ side: 'Gegner', type: 'Reception', player: receiver, quality });
  if (oppAttack) {
    chain.push({ side: 'Gegner', type: 'Set', target: oppRoute }, { side: 'Gegner', type: 'Attack', player: oppPlayer, setTarget: oppRoute, route: oppRoute, result: oppAttack, ...(targetZone ? { targetZone } : {}) });
  }
  if (oppAttack === 'DEFENDED' && attacker) {
    chain.push({ side: 'EVV', type: 'Defense', player: 'amar', quality: defense }, { side: 'EVV', type: 'Set', target: route, player: 'johann' },
      { side: 'EVV', type: 'Attack', player: attacker, route, result, ...(oppBlock ? { oppBlock } : {}) });
  }
  return { chain, winner, servingBefore: true, phase: 'K2', rotation, opponentRotation: oppRot, set };
}
const names = { felix: 'Felix', lion: 'Lion', amar: 'Amar', michael: 'Michael', jonas: 'Jonas', niklas: 'Niklas' };
const nameOf = id => names[id] || id;
const filler = (n, options = {}) => Array.from({ length: n }, () => k1({ quality: 'A3', result: 'KILL', ...options }));

test('keine Tipps ohne Datenbasis', () => {
  assert.deepEqual(buildTips({ rallies: [], context: { mode: 'live' } }), []);
  const few = [k1({ result: 'KILL' }), k2({ quality: 'A1', winner: 'EVV' }), k1({ receiver: 'lion', quality: 'A1', winner: 'Gegner' })];
  assert.deepEqual(buildTips({ rallies: few, nameOf, context: { mode: 'live', serving: true, rot: 1, oppRot: 2 } }), []);
});

test('Tipp 1 · Aufschlagziel aus Daten, Plan bestätigt oder Plan prüfen', () => {
  const rallies = [
    k2({ receiver: '#7', quality: 'A1', zone: 1, winner: 'EVV' }), k2({ receiver: '#7', quality: 'A0', zone: 1, winner: 'EVV' }),
    k2({ receiver: '#7', quality: 'A2', zone: 1, winner: 'Gegner' }), k2({ receiver: '#4', quality: 'A3', zone: 5, winner: 'Gegner' }),
    k2({ receiver: '#4', quality: 'A3', zone: 5, winner: 'Gegner' }),
  ];
  const context = { mode: 'live', serving: true, rot: 1, oppRot: 2 };
  const [tip] = buildTips({ rallies, nameOf, context });
  assert.equal(tip.type, 'serve');
  assert.match(tip.title, /Gegner R2/);
  assert.match(tip.text, /auf #7, Zone 1 · Druck 2\/3/);
  assert.match(tip.text, /nicht auf #4 \(A3 2\/2\)/);
  assert.ok(tip.priority >= 200, 'Lage-Tipp beim eigenen Aufschlag');
  // Plan auf #7: bestätigt.
  const confirmed = buildTips({ rallies, nameOf, context, plan: { receiver: { number: '7' } }, planStats: { check: false, rated: 3, perfect: 0, pressure: 2 } })[0];
  assert.match(confirmed.text, /Plan bestätigt/);
  // Plan auf #4: Daten widersprechen → Plan prüfen mit Alternative.
  const check = buildTips({ rallies, nameOf, context, plan: { receiver: { number: '4' } }, planStats: { check: true, rated: 5, perfect: 5, pressure: 0 } })[0];
  assert.match(check.text, /Plan #4 prüfen: A3 5\/5, Druck 0\/5 → besser #7, Zone 1: Druck 2\/3/);
  // Bei Annahme (nicht Aufschlag) ist das Aufschlagziel nachrangig.
  const receiving = buildTips({ rallies, nameOf, context: { ...context, serving: false } }).find(entry => entry.type === 'serve');
  assert.ok(receiving.priority < 200);
});

test('Tipp 2 · Schwächste Annahme-Rotation mit Annehmer und Schwelle', () => {
  const weak = [
    k1({ rotation: 3, receiver: 'lion', quality: 'A1', winner: 'Gegner' }), k1({ rotation: 3, receiver: 'lion', quality: 'A0', winner: 'Gegner' }),
    k1({ rotation: 3, receiver: 'amar', quality: 'A3', result: 'KILL' }),
  ];
  const tips = buildTips({ rallies: [...filler(4, { rotation: 1 }), ...weak], nameOf, context: { mode: 'timeout', serving: false, rot: 3, oppRot: 1 } });
  const tip = tips.find(entry => entry.type === 'receive');
  assert.equal(tip.title, 'Annahme R3 (jetzt)');
  assert.equal(tip.text, 'Sideout 1/3 · Lion A0/A1 2/2');
  assert.equal(tip.small, true, 'unter SMALL_SAMPLE als kleine Stichprobe markiert');
  // Zwei Ballwechsel reichen nicht (receiveMinRallies = 3).
  assert.equal(buildTips({ rallies: weak.slice(0, 2), nameOf, context: { mode: 'timeout' } }).find(entry => entry.type === 'receive'), undefined);
  // Gute Annahme, aber Erstangriff verliert → Hinweis auf Erstangriff.
  const attackProblem = [1, 2, 3].map(() => k1({ rotation: 5, quality: 'A3', result: 'ERROR', winner: 'Gegner' }));
  const tip5 = buildTips({ rallies: attackProblem, nameOf, context: { mode: 'setBreak' } }).find(entry => entry.type === 'receive');
  assert.match(tip5.text, /Annahme sauber \(Amar\) · nach A3\/A2 nur 0\/3 → Erstangriff klären/);
});

test('Tipp 3 · Gegner-Topangreifer mit Landezone und Abwehrvorschlag', () => {
  const rallies = [
    ...[7, 7, 7].map(zone => k2({ oppAttack: 'KILL', oppPlayer: '#12', oppRoute: 'IV', targetZone: zone, winner: 'Gegner' })),
    k2({ oppAttack: 'KILL', oppPlayer: '#12', oppRoute: 'IV', targetZone: 8, winner: 'Gegner' }),
    k2({ oppAttack: 'ERROR', oppPlayer: '#12', oppRoute: 'IV', winner: 'EVV' }),
    k2({ oppAttack: 'KILL', oppPlayer: '#3', oppRoute: 'III', winner: 'Gegner' }),
  ];
  const tip = buildTips({ rallies, nameOf, context: { mode: 'timeout', serving: false } }).find(entry => entry.type === 'attack');
  assert.equal(tip.title, 'Gegner #12');
  assert.equal(tip.text, '4/5 Punkte über IV 4/5 · landet 3/4 Zone 7 (hinten links) → Position V tiefer');
  // Zu wenige Punkte (attackMinPoints = 3) → kein Tipp.
  assert.equal(buildTips({ rallies: rallies.slice(3), nameOf, context: { mode: 'timeout' } }).find(entry => entry.type === 'attack'), undefined);
  // Ohne Nummer: Angriffsweg. Feldmarkierungen kennen keinen Weg → keine Landezone-Aussage (Prüfbefund M2).
  const anonymous = [1, 2, 3].map(() => k2({ oppAttack: 'KILL', oppRoute: 'II', winner: 'Gegner' }));
  const marks = [2, 2, 5].map(zone => ({ side: 'Gegner', kind: 'OPP_KILL', zone, set: 1 }));
  const routeTip = buildTips({ rallies: anonymous, marks, nameOf, context: { mode: 'timeout', set: 1 } }).find(entry => entry.type === 'attack');
  assert.equal(routeTip.title, 'Gegner über II');
  assert.equal(routeTip.text, '3/3 Punkte');
});

test('Prüfbefund M2 · Landezone nur aus Punkten des genannten Angreifers', () => {
  const mk = (id, label, result, route) => ({ winner: result === 'KILL' ? 'Gegner' : 'EVV', servingBefore: true, rotation: 1, set: 1,
    chain: [{ side: 'Gegner', type: 'Attack', playerId: id, player: label, route, setTarget: route, result }] });
  const rallies = [mk('opp-1', '#9', 'KILL', 'II'), mk('opp-1', '#9', 'KILL', 'II'), mk('opp-1', '#9', 'KILL', 'II'), mk('opp-1', '#9', 'ERROR', 'II'),
    mk('opp-2', '#4', 'KILL', 'IV'), mk('opp-2', '#4', 'KILL', 'IV')];
  const context = { mode: 'timeout', set: 1, oppRot: 1 };
  // Markierungen gehören zu #4 bzw. haben keine Spieler-ID: für #9 keine Landezone.
  const foreign = [{ side: 'Gegner', kind: 'OPP_KILL', set: 1, zone: 7, playerId: 'opp-2' }, { side: 'Gegner', kind: 'OPP_KILL', set: 1, zone: 7, playerId: 'opp-2' },
    { side: 'Gegner', kind: 'OPP_KILL', set: 1, zone: 9 }];
  let tip = buildTips({ rallies, marks: foreign, context }).find(entry => entry.type === 'attack');
  assert.equal(`${tip.title} | ${tip.text}`, 'Gegner #9 | 3/4 Punkte über II 3/4');
  // Markierungen mit der Spieler-ID von #9: Landezone mit eigenem Nenner.
  const own = [...foreign, { side: 'Gegner', kind: 'OPP_KILL', set: 1, zone: 1, playerId: 'opp-1' }, { side: 'Gegner', kind: 'OPP_KILL', set: 1, zone: 1, playerId: 'opp-1' },
    { side: 'Gegner', kind: 'OPP_KILL', set: 1, zone: 4, playerId: 'opp-1' }];
  tip = buildTips({ rallies, marks: own, context }).find(entry => entry.type === 'attack');
  assert.equal(tip.text, '3/4 Punkte über II 3/4 · landet 2/3 kurz in Zone 1 (vorne links) → Abwehr hinter dem Block vorziehen');
});

test('Prüfbefund M1 · Gegnerangreifer mit aktueller Nummer der Spieler-ID, Label nur als Rückfall', () => {
  const mk = (label, result) => ({ winner: result === 'KILL' ? 'Gegner' : 'EVV', servingBefore: true, rotation: 1, set: 1,
    chain: [{ side: 'EVV', type: 'Serve', result: 'IN' }, { side: 'Gegner', type: 'Attack', playerId: 'opp-3', player: label, route: 'IV', setTarget: 'IV', result }] });
  // Nummer im Satz von #7 auf #17 korrigiert: ältere Kontakte tragen noch das Label #7.
  const rallies = [mk('#7', 'KILL'), mk('#7', 'KILL'), mk('#7', 'ERROR'), mk('#17', 'KILL'), mk('#17', 'KILL'), mk('#17', 'DEFENDED')];
  const context = { mode: 'timeout', serving: true, rot: 1, oppRot: 1, set: 1 };
  const tips = buildTips({ rallies, opponentNumberOf: id => (id === 'opp-3' ? '17' : null), context }).filter(entry => entry.type === 'attack');
  assert.deepEqual(tips.map(tip => `${tip.title} | ${tip.text}`), ['Gegner #17 | 4/6 Punkte über IV 4/6']);
  // Ohne Kadernummer: gespeichertes Label als Rückfall.
  const fallback = buildTips({ rallies: rallies.slice(0, 3), opponentNumberOf: () => null, context }).find(entry => entry.type === 'attack');
  assert.equal(fallback, undefined, 'nur 2 Punkte unter #7');
  const labelOnly = buildTips({ rallies: [...rallies.slice(0, 2), mk('#7', 'KILL')], opponentNumberOf: () => null, context }).find(entry => entry.type === 'attack');
  assert.equal(labelOnly.title, 'Gegner #7');
});

test('Tipp 4 · Wer wackelt: Annahme, Angriff und Aufschlag in den letzten N Aktionen', () => {
  // Annahme: 3 von 4 A0/A1.
  const reception = [k1({ receiver: 'lion', quality: 'A3', result: 'KILL' }), k1({ receiver: 'lion', quality: 'A1', winner: 'Gegner' }),
    k1({ receiver: 'lion', quality: 'A0', winner: 'Gegner' }), k1({ receiver: 'lion', quality: 'A1', result: 'KILL' })];
  const [lion] = buildTips({ rallies: reception, nameOf, context: { mode: 'live', serving: false, rot: 1 } });
  assert.equal(lion.type, 'wobble');
  assert.equal(lion.title, 'Lion wackelt in der Annahme');
  assert.equal(lion.text, 'letzte 4: 3× A0/A1 (davon 1× A0) → Annahmefeld verkleinern');
  // Angriff IV: letzte 5 → 1 Punkt, 2 Fehler (Beispiel des Trainers).
  const attack = ['KILL', 'KILL', 'KILL', 'CONTINUE', 'ERROR', 'KILL', 'ERROR', 'CONTINUE'].map(result =>
    k1({ attacker: 'michael', route: 'IV', result, winner: result === 'ERROR' ? 'Gegner' : 'EVV' }));
  const michael = buildTips({ rallies: attack, nameOf, context: { mode: 'live' } }).find(entry => entry.type === 'wobble');
  assert.equal(michael.title, 'Michael Angriff IV');
  assert.equal(michael.text, 'letzte 5: 1 Punkt, 2 Fehler → sicher spielen, Zuspiel verteilen');
  assert.ok(!buildTips({ rallies: attack, nameOf }).some(entry => entry.key === 'wobble:route:IV'), 'Weg-Muster nicht doppelt zum Spieler-Muster');
  // Weg-Muster über mehrere Spieler (Mitte).
  const middle = [['niklas', 'BLOCKED'], ['janik', 'CONTINUE'], ['niklas', 'ERROR'], ['janik', 'CONTINUE']].map(([attacker, result]) =>
    k1({ attacker, route: 'III', result, winner: result === 'CONTINUE' ? 'EVV' : 'Gegner' }));
  assert.ok(buildTips({ rallies: middle, nameOf }).some(entry => entry.key === 'wobble:route:III'));
  // Aufschlag: 2 Fehler in den letzten 3.
  const serve = [k2({ server: 'jonas', serve: 'ERROR', winner: 'Gegner' }), k2({ server: 'jonas' }), k2({ server: 'jonas', serve: 'ERROR', winner: 'Gegner' })];
  assert.equal(wobbleFindings(serve).find(entry => entry.kind === 'serve').errors, 2);
  // Schwellen: 2 schwache Annahmen in 4 sind kein Muster; altes Muster verfällt nach wobbleRecent Ballwechseln.
  assert.deepEqual(wobbleFindings(reception.slice(0, 3)), []);
  const stale = [...reception, ...filler(THRESHOLDS.wobbleRecent, { receiver: 'amar' })];
  assert.ok(!wobbleFindings(stale).some(entry => entry.player === 'lion'));
  // Satzpause: das letzte Fenster im Satz zählt ohne Aktualitätsgrenze.
  assert.ok(buildTips({ rallies: stale, nameOf, context: { mode: 'setBreak' } }).some(entry => entry.key === 'wobble:reception:lion'));
});

test('Priorisierung: Wer wackelt vor Lage-Tipp vor Gegnerangriff; Auszeit max. 4, je Art zuerst', () => {
  const rallies = [
    ...[1, 2, 3].map(() => k2({ receiver: '#4', oppAttack: 'KILL', oppPlayer: '#12', oppRoute: 'IV', winner: 'Gegner' })),
    k2({ receiver: '#7', quality: 'A1', winner: 'EVV' }), k2({ receiver: '#7', quality: 'A0', winner: 'EVV' }),
    k1({ rotation: 2, receiver: 'lion', quality: 'A1', winner: 'Gegner' }), k1({ rotation: 2, receiver: 'lion', quality: 'A0', winner: 'Gegner' }),
    k1({ rotation: 2, receiver: 'lion', quality: 'A1', winner: 'Gegner' }),
  ];
  const tips = buildTips({ rallies, nameOf, context: { mode: 'timeout', serving: true, rot: 2, oppRot: 2 } });
  assert.deepEqual(tips.map(tip => tip.type), ['wobble', 'serve', 'attack', 'receive']);
  const many = [...tips, { ...tips[0], key: 'wobble:x', priority: 301 }, { ...tips[0], key: 'wobble:y', priority: 302 }];
  const top = topTips(many.sort((a, b) => b.priority - a.priority), 4);
  assert.equal(top.length, 4);
  assert.deepEqual(new Set(top.map(tip => tip.type)), new Set(['wobble', 'serve', 'attack', 'receive']));
});

test('Live: genau ein Tipp, wechselt erst bei neuer Lage', () => {
  const tip = (key, priority, type = 'receive') => ({ key, priority, type, title: key, text: '', n: 5 });
  const context = { set: 1, serving: false, rot: 2, oppRot: 3 };
  let picked = pickLive([tip('a', 200), tip('b', 150)], null, context);
  assert.equal(picked.tip.key, 'a');
  // Gleiche Lage, b wird wichtiger: a bleibt stehen.
  picked = pickLive([tip('b', 250), tip('a', 200)], picked.state, context);
  assert.equal(picked.tip.key, 'a');
  // Neuer Tipp mit höherer Priorität: wechselt.
  picked = pickLive([tip('w', 320, 'wobble'), tip('b', 250), tip('a', 200)], picked.state, context);
  assert.equal(picked.tip.key, 'w');
  // Neue Lage (Rotation): wichtigster Tipp.
  picked = pickLive([tip('b', 330), tip('w', 320, 'wobble')], picked.state, { ...context, rot: 3 });
  assert.equal(picked.tip.key, 'b');
  // Bisheriger Tipp entfällt: wichtigster verbleibender.
  picked = pickLive([tip('w', 320, 'wobble')], picked.state, { ...context, rot: 3 });
  assert.equal(picked.tip.key, 'w');
  assert.equal(pickLive([], picked.state, context).tip, null);
});

// Gegner-Freeball (bzw. Überball) und EVV-Angriff danach.
function freeball({ servingBefore = true, kind = 'FREE', attacker = 'felix', route = 'IV', result = 'KILL', winner = 'EVV' } = {}) {
  const chain = servingBefore
    ? [{ side: 'EVV', type: 'Serve', player: 'jonas', result: 'IN' }, { side: 'Gegner', type: 'Reception', quality: 'A1' }]
    : [{ side: 'Gegner', type: 'Serve', result: 'IN' }, { side: 'EVV', type: 'Reception', player: 'amar', quality: 'A2' },
      { side: 'EVV', type: 'Set', target: 'IV', player: 'johann' }, { side: 'EVV', type: 'Attack', player: 'felix', route: 'IV', result: 'CONTINUE' },
      { side: 'Gegner', type: 'Defense', quality: 'D1' }];
  chain.push(kind === 'OVER' ? { side: 'Gegner', type: 'SecondBall', position: 2 } : { side: 'Gegner', type: 'FreeBall', kind, position: 1 });
  if (kind === 'OVER') chain.push({ side: 'Gegner', type: 'SecondBallResult', result: 'CONTINUE' });
  chain.push({ side: 'EVV', type: 'Defense', player: 'amar', quality: 'D3' }, { side: 'EVV', type: 'Set', target: route, player: 'johann' },
    { side: 'EVV', type: 'Attack', player: attacker, route, result });
  return { chain, winner, servingBefore, phase: servingBefore ? 'K2' : 'K1', rotation: 1, opponentRotation: 1, set: 1 };
}

test('Übergang (Prüfbefund H1): K3 = Angriff nach EVV-Abwehr eines Gegnerangriffs, Breakpoint/Sideout getrennt, Freeball eigener Nenner', () => {
  const sideoutK3 = result => ({ ...k1({ result: 'CONTINUE' }), winner: result === 'KILL' ? 'EVV' : 'Gegner', chain: [...k1({ result: 'CONTINUE' }).chain,
    { side: 'Gegner', type: 'Defense', quality: 'D3' }, { side: 'Gegner', type: 'Set', target: 'IV' }, { side: 'Gegner', type: 'Attack', route: 'IV', result: 'DEFENDED' },
    { side: 'EVV', type: 'Defense', player: 'amar', quality: 'D1' }, { side: 'EVV', type: 'Set', target: 'IV', player: 'johann' },
    { side: 'EVV', type: 'Attack', player: 'felix', route: 'IV', result }] });
  const rallies = [
    k2({ oppAttack: 'DEFENDED', attacker: 'felix', route: 'IV', result: 'KILL' }),
    k2({ oppAttack: 'DEFENDED', attacker: 'felix', route: 'IV', result: 'CONTINUE', winner: 'Gegner' }),
    k2({ oppAttack: 'DEFENDED', attacker: 'felix', route: 'IV', result: 'ERROR', winner: 'Gegner' }),
    k2({ oppAttack: 'DEFENDED', attacker: 'michael', route: 'IV', result: 'CONTINUE', winner: 'Gegner' }),
    sideoutK3('BLOCKED'), sideoutK3('KILL'),
    // Freeball und Überball: kein K3, eigene Zeile.
    freeball({ result: 'KILL' }), freeball({ kind: 'OVER', result: 'CONTINUE', winner: 'Gegner' }), freeball({ servingBefore: false, kind: 'CUT', result: 'KILL' }),
    // Erstangriff nach Annahme (K1) und erster Angriff nach eigenem Aufschlag ohne Gegnerangriff zählen nicht.
    k1({ result: 'KILL' }),
  ];
  const stats = transitionStats(rallies);
  assert.deepEqual([stats.K3.points, stats.K3.attempts], [2, 6]);
  assert.deepEqual([stats.K3.breakpoint.points, stats.K3.breakpoint.attempts, stats.K3.sideout.points, stats.K3.sideout.attempts], [1, 4, 1, 2]);
  assert.deepEqual([stats.free.points, stats.free.attempts, stats.free.breakpoint.attempts, stats.free.sideout.attempts], [2, 3, 2, 1]);
  assert.deepEqual(stats.K3.players.find(row => row.player === 'felix'), { player: 'felix', attempts: 5, points: 2, errors: 2, smallSample: false });
  // Eine Definition: K3-Summe = „K3 · Gegenangriff nach Abwehr“ der Analyse (summarize).
  const { summarize } = require('../scouting-analysis.js');
  assert.deepEqual(summarize(rallies).counterAttackPoints, { count: stats.K3.points, total: stats.K3.attempts });
  // Tipp ab 5 K3-Angriffen und < 35 %: 2/6 = 33 %.
  const tip = buildTips({ rallies, nameOf, context: { mode: 'setBreak' } }).find(entry => entry.type === 'transition');
  assert.equal(tip.title, 'K3 · Gegenangriff nach Abwehr');
  assert.equal(tip.text, '2 direkte Punkte aus 6 (Breakpoint 1/4, Sideout 1/2) · IV 2/6 · Freeball 2/3 → hohe Bälle variieren, Block-out suchen');
  assert.equal(tip.n, 6);
  // Freeball-Angriffe allein lösen keinen K3-Tipp aus.
  const onlyFree = Array.from({ length: 6 }, () => freeball({ result: 'CONTINUE', winner: 'Gegner' }));
  assert.equal(buildTips({ rallies: onlyFree, context: { mode: 'setBreak' } }).find(entry => entry.type === 'transition'), undefined);
  assert.equal(SMALL_SAMPLE, THRESHOLDS.transitionMin);
  // Unter 5 K3-Angriffen kein Tipp.
  assert.equal(buildTips({ rallies: rallies.slice(1, 5), context: { mode: 'setBreak' } }).find(entry => entry.type === 'transition'), undefined);
});

test('Mitte III: Kill-Quote, Trend letzte N und Qualität vor dem Zuspiel', () => {
  const rallies = [
    k1({ quality: 'A3', attacker: 'niklas', route: 'III', result: 'KILL' }),
    k1({ quality: 'A2', attacker: 'niklas', route: 'III', result: 'CONTINUE' }),
    k1({ quality: 'A2', attacker: 'niklas', route: 'III', result: 'ERROR', winner: 'Gegner' }),
    k1({ quality: 'A1', attacker: 'janik', route: 'III', result: 'BLOCKED', winner: 'Gegner' }),
    k1({ quality: 'A2', attacker: 'janik', route: 'III', result: 'CONTINUE' }),
    k1({ quality: 'A3', attacker: 'janik', route: 'III', result: 'CONTINUE' }),
  ];
  const stats = middleStats(rallies);
  assert.deepEqual([stats.points, stats.attempts, stats.recent.points, stats.recent.attempts], [1, 6, 0, 5]);
  assert.deepEqual(stats.sources.map(row => [row.bucket, row.points, row.attempts]), [['perfekt', 1, 2], ['gut', 0, 3], ['schlecht', 0, 1]]);
  const tip = buildTips({ rallies, nameOf, context: { mode: 'timeout' } }).find(entry => entry.type === 'middle');
  assert.equal(tip.text, '1 Kill aus 6 · letzte 5: 0 Kills · nach A2 oder schlechter 0/4 → dann nicht in die Mitte');
  assert.equal(buildTips({ rallies: rallies.slice(0, 4), nameOf }).find(entry => entry.type === 'middle'), undefined, 'unter SMALL_SAMPLE kein Mitte-Tipp');
});

test('Außen gegen Block: Auswertung nach Blocksituation und Tipp; alte Daten ohne oppBlock', () => {
  const line = { count: 2, closed: 'line' };
  const rallies = [
    k2({ oppAttack: 'DEFENDED', attacker: 'felix', route: 'IV', result: 'BLOCKED', oppBlock: line, winner: 'Gegner' }),
    k2({ oppAttack: 'DEFENDED', attacker: 'felix', route: 'IV', result: 'ERROR', oppBlock: line, winner: 'Gegner' }),
    k2({ oppAttack: 'DEFENDED', attacker: 'michael', route: 'IV', result: 'CONTINUE', oppBlock: line }),
    k2({ oppAttack: 'DEFENDED', attacker: 'michael', route: 'IV', result: 'KILL', oppBlock: { count: 1, closed: null } }),
    k2({ oppAttack: 'DEFENDED', attacker: 'michael', route: 'IV', result: 'KILL' }),
    k2({ oppAttack: 'DEFENDED', attacker: 'lion', route: 'II', result: 'KILL', oppBlock: { count: 0, closed: 'line' } }),
  ];
  const stats = blockSituationStats(rallies);
  assert.deepEqual([stats.total, stats.recorded], [6, 5]);
  const double = stats.groups.find(row => row.route === 'IV' && row.label === 'Doppelblock Linie zu');
  assert.deepEqual([double.attempts, double.blocked, double.error, double.points], [3, 1, 1, 0]);
  assert.ok(stats.groups.some(row => row.route === 'IV' && row.label === 'ohne Angabe' && row.kill === 1));
  assert.ok(stats.groups.some(row => row.route === 'II' && row.label === 'ohne Block'), 'ohne Block ignoriert „Linie zu“');
  const tip = buildTips({ rallies, nameOf, context: { mode: 'timeout' } }).find(entry => entry.type === 'block');
  assert.equal(tip.title, 'IV gegen Doppelblock Linie zu');
  assert.equal(tip.text, '0/3 Punkte (1× geblockt, 1 Fehler) → Diagonal oder Block-out suchen');
  assert.equal(coaching.normalizeBlock({ count: 3 }), null);
  assert.equal(coaching.normalizeBlock(undefined), null);
});

// Echter Satz 1 gegen TuS Schmidt (nur lesen, nicht im Repository).
const exportPath = '/home/claude/satz1-schmidt.json';
test('Satz-1-Export Schmidt: plausible Tipps', { skip: !existsSync(exportPath) && 'Export nicht vorhanden' }, () => {
  const { match } = JSON.parse(readFileSync(exportPath, 'utf8'));
  const playerNames = Object.fromEntries(Object.values(match.teams.EVV.players).map(player => [player.id, player.name]));
  const tips = buildTips({ rallies: match.rallies, matchRallies: match.rallies, marks: match.marks, nameOf: id => playerNames[id] || id,
    context: { mode: 'setBreak', set: 1 } });
  const text = tips.map(tip => `${tip.title} · ${tip.text}`);
  assert.ok(text.some(line => /Mitte III/.test(line)), text.join('\n'));
  assert.ok(text.some(line => /Michael Angriff IV · letzte 5: 1 Punkt, 2 Fehler/.test(line)), text.join('\n'));
  assert.ok(text.some(line => /Gegner über IV · 6\/19 Punkte/.test(line)), text.join('\n'));
  // K3 wie in der Analyse (summarize), roh ohne Importmigration; nach dem Import zeigt die App 5/10 (Browsertest).
  const { summarize } = require('../scouting-analysis.js');
  const k3 = transitionStats(match.rallies).K3;
  assert.deepEqual(summarize(match.rallies).counterAttackPoints, { count: k3.points, total: k3.attempts });
  assert.deepEqual([k3.breakpoint.attempts, k3.sideout.attempts, k3.attempts], [8, 2, 10]);
  // Lion: in der Satzmitte als Annahme-Muster (nach Ballwechsel 23).
  const mid = buildTips({ rallies: match.rallies.slice(0, 23), nameOf: id => playerNames[id] || id, context: { mode: 'live', serving: false, rot: 6, oppRot: 6, set: 1 } });
  assert.equal(`${mid[0].title} · ${mid[0].text}`, 'Lion wackelt in der Annahme · letzte 3: 3× A0/A1 (davon 2× A0) → Annahmefeld verkleinern');
});

test('Prüfbefund N3/N7 · „Wer wackelt“ markiert kleine Fenster, buildTips robust gegen null', () => {
  const rallies = [1, 2, 3].map(() => k1({ receiver: 'lion', quality: 'A1', winner: 'Gegner' }));
  const wobble = buildTips({ rallies, nameOf, context: { mode: 'live' } }).find(entry => entry.type === 'wobble');
  assert.equal(wobble.n, 3);
  assert.equal(wobble.small, true, `·n bei n < ${SMALL_SAMPLE}`);
  const five = [1, 2, 3, 4, 5].map(() => k1({ receiver: 'lion', quality: 'A1', winner: 'Gegner' }));
  assert.equal(buildTips({ rallies: five, nameOf, context: { mode: 'live' } }).find(entry => entry.type === 'wobble').small, false);
  assert.deepEqual(buildTips({ rallies: null }), []);
  assert.deepEqual(buildTips({ rallies: [null, undefined, 3], matchRallies: [null] }), []);
  assert.doesNotThrow(() => buildTips({ rallies: [null, ...rallies], matchRallies: [...rallies, null], context: null, thresholds: null }));
  assert.equal(buildTips({ rallies: [null, ...rallies], matchRallies: [null, ...rallies], context: { mode: 'live' } }).find(entry => entry.type === 'wobble').n, 3);
  assert.doesNotThrow(() => { transitionStats([null]); middleStats(null); blockSituationStats([undefined]); wobbleFindings([null]); });
});
