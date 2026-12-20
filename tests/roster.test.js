// Kader-Parser und Kaderspeicher (dev.13). Alle Namen sind erfunden.
const assert = require('node:assert/strict');
const test = require('node:test');
const R = require('../roster.js');

// Baut eine Zeile im pdftotext-Layout: Text an festen Spalten, dazwischen Leerzeichen.
function row(...cells) {
 let line = '';
 for (const [col, text] of cells) line = line.padEnd(col, ' ') + text;
 return line;
}
const L = 70, Rc = 100; // linke und rechte Mannschaftsspalte

// Synthetischer Spielberichtsbogen im Format von "pdftotext -layout": Team B links, Team A rechts,
// Spielverlauf links daneben, Libero- und Offiziellen-Abschnitte, Schiedsgericht am Ende.
const samsLayout = [
 row([10, 'Bezirksliga 9 Männer'], [60, 'B Testhausen TV II vs. Musterstadt VV III A'], [120, 'Musterhalle']),
 row([20, 'Start'], [40, 'Ende'], [60, 'Start']),
 row([20, 'S 14:25'], [32, 'A Musterstadt …'], [50, 'R'], [60, '14:43'], [75, 'B Testhausen …'], [95, 'S']),
 row([20, 'A 15I II6'], [60, 'A 19I II4']),
 row([10, 'Aufschlagfolge'], [30, 'III        IV       V    VI Punkte']),
 row([30, '16         1        7    17'], [60, '19 4  17  7  8  16']),
 row([30, '1:9 23'], [45, '12'], [55, '15']),
 row([20, '5:13'], [40, '15:18'], [60, '24']),
 row([20, 'Wechsel']),
 row([10, 'A Musterstadt …'], [30, 'R      8:7']),
 row([L + 1, 'B Testhausen …']),
 row([L, '2 Ahlers, Tim']),
 row([Rc, 'A Musterstadt …']),
 row([Rc, '1 Brenner, Ole']),
 row([30, 'III'], [36, 'IV'], [42, 'V']),
 row([L, '4 C Dorn, Erik'], [L + 28, 'X 6 C Faber, Jonas'], [Rc + 27, 'X']),
 row([L, '7 Gerdes, Hannes'], [L + 28, 'X 7 Hoff, Lars'], [Rc + 27, 'X']),
 row([20, '8 12 9'], [L, '8 Ilic, Marko'], [Rc + 10, '15']),
 row([Rc, '12 Jansen, Paul'], [Rc + 27, 'X']),
 row([20, 'Auswechsel-'], [32, 'Z'], [45, '3:3'], [L, '12 Kowalczyk, Bartosz'], [L + 28, 'X 15 Lange, Moritz'], [Rc + 27, 'X']),
 row([L, '16 Meyerhoff-Schulte, …'], [L + 24, 'X 16 Nolte, Felix'], [Rc + 27, 'X']),
 row([L, '17 Oster  Pinto,  Rafa…'], [L + 25, 'X 17 Quast,   Simon'], [Rc + 27, 'X']),
 row([20, 'Sanktionen'], [40, 'Bemerkungen'], [Rc - 25, 'Ergebnisse'], [Rc, '18 Roth, Alexander'], [Rc + 27, 'X']),
 row([L, '19 Sander, Carl'], [L + 28, 'X 22 Thiel, Ben'], [Rc + 27, 'X']),
 row([L + 1, 'B Libero'], [Rc + 1, 'A Libero']),
 row([L, '12 Kowalczyk, Bartosz'], [L + 28, 'X 18 Roth, Alexander'], [Rc + 27, 'X']),
 row([L + 1, 'B Offizielle'], [Rc + 1, 'A Offizielle']),
 row([30, 'B Testhausen … Musterstadt … A'], [L, 'T Udo, Uwe'], [Rc, 'T Vogt, Vera']),
 row([10, 'Start: 14:25 Ende: 16:10'], [40, 'Dauer: 1:45']),
 row([10, 'Schiedsgericht'], [50, 'Linienrichter']),
 row([10, '1'], [20, 'Weiß, Walter'], [50, '1'], [55, 'Xaver, Xenia']),
 row([10, '2'], [20, 'Yilmaz, Yusuf'], [50, '2'], [55, 'Zander, Zoe']),
 row([10, 'Spiel protokolliert mit SAMS Score 7.0.0 Legende: X: Eingesetzt, E: Manuell ergänzt N: Neubenennung']),
].join('\n');

test('SAMS-Layout: beide Mannschaften getrennt, Libero und Kapitän erkannt, Spielverlauf ignoriert', () => {
 const result = R.parseRosterText(samsLayout);
 assert.equal(result.format, 'sams-layout');
 const [left, right] = result.teams;
 assert.equal(left.side, 'B');
 assert.equal(left.name, 'Testhausen TV II');
 assert.equal(right.side, 'A');
 assert.equal(right.name, 'Musterstadt VV III');
 assert.deepEqual(left.players.map(p => p.number), ['2', '4', '7', '8', '12', '16', '17', '19']);
 assert.deepEqual(right.players.map(p => p.number), ['1', '6', '7', '12', '15', '16', '17', '18', '22']);
 const libero = left.players.find(p => p.number === '12');
 assert.equal(libero.libero, true);
 assert.equal(libero.role, 'L');
 assert.equal(right.players.find(p => p.number === '18').libero, true);
 assert.equal(right.players.filter(p => p.libero).length, 1);
 assert.equal(left.players.find(p => p.number === '4').captain, true);
 assert.equal(right.players.find(p => p.number === '6').name, 'Jonas');
 assert.equal(right.players.find(p => p.number === '6').fullName, 'Jonas Faber');
 assert.equal(right.players.find(p => p.number === '17').name, 'Simon');
 // Abgeschnittene Namen: Nachname statt abgeschnittenem Vornamen, Hinweis in der Vorschau.
 assert.equal(left.players.find(p => p.number === '17').name, 'Oster Pinto');
 assert.equal(left.players.find(p => p.number === '16').truncated, true);
 assert.ok(result.warnings.some(text => text.includes('abgeschnitten')));
 // Schiedsgericht und Offizielle sind keine Spieler.
 const all = result.teams.flatMap(t => t.players.map(p => p.lastName));
 for (const name of ['Weiß', 'Xaver', 'Udo', 'Vogt']) assert.ok(!all.includes(name), name);
});

test('SAMS-Layout mit Team A links und Libero-Kopf in der Ergebniszeile', () => {
 const text = [
  row([60, 'A Nordstadt SC vs. Südhafen VC B']),
  row([L + 30, 'B Südhafen …']),
  row([L + 30, '1 Albers, Kai']),
  row([L + 2, '1 Becker, Lukas'], [L + 28, 'X 3 Claßen, Tom']),
  row([L + 2, '5 Dietz, Nils'], [L + 28, 'X 8 Engel, Max'], [Rc + 27, 'X']),
  row([L + 2, '9 Fuchs, Jan'], [L + 28, 'X 11 Graf, Leon'], [Rc + 27, 'X']),
  row([L + 2, '13 Haas, Finn']),
  row([10, 'A W G P Satz Dauer P G W A A Libero'], [L + 30, '25 Iske, Ole'], [Rc + 27, 'X']),
  row([L + 2, '13 Haas, Finn'], [L + 28, 'X  B Libero']),
  row([L + 30, '8 Engel, Max'], [Rc + 27, 'X']),
  row([L + 3, 'A Offizielle']),
  row([L + 31, 'B Offizielle']),
 ].join('\n');
 const result = R.parseRosterText(text);
 assert.equal(result.format, 'sams-layout');
 const a = result.teams.find(t => t.side === 'A'), b = result.teams.find(t => t.side === 'B');
 assert.equal(a.name, 'Nordstadt SC');
 assert.equal(b.name, 'Südhafen VC');
 assert.deepEqual(a.players.map(p => p.number + (p.libero ? 'L' : '')), ['1', '5', '9', '13L']);
 assert.deepEqual(b.players.map(p => p.number + (p.libero ? 'L' : '')), ['1', '3', '8L', '11', '25']);
});

test('Kopierte Mannschaftsliste einer Spalte (Copy-Paste aus dem PDF-Betrachter)', () => {
 const text = 'A Musterstadt VV III\n1 Brenner, Ole X\n6 C Faber, Jonas X\n7 Hoff, Lars X\n12 Jansen, Paul X\n17\nQuast,\nSimon\nX\n18 Roth, Alexander X\nA Libero\n18 Roth, Alexander X\nA Offizielle\nT Vogt, Vera\n';
 const result = R.parseRosterText(text);
 assert.equal(result.format, 'sams');
 assert.equal(result.teams.length, 1);
 const [team] = result.teams;
 assert.equal(team.side, 'A');
 assert.equal(team.name, 'Musterstadt VV III');
 assert.deepEqual(team.players.map(p => `${p.number}${p.libero ? 'L' : ''}${p.captain ? 'C' : ''}:${p.name}`),
  ['1:Ole', '6C:Jonas', '7:Lars', '12:Paul', '17:Simon', '18L:Alexander']);
});

test('Ganze Seite kopiert: gemischte Mannschaften werden erkannt und nicht zusammengeführt', () => {
 const text = [
  'B Testhausen …', '2 Ahlers, Tim', '8/14 A Musterstadt …', 'X 1 Brenner, Ole', 'X', '4 C Dorn, Erik', 'X 6 C Faber, Jonas', 'X',
  '7 Gerdes, Hannes', 'X 7 Hoff, Lars', 'X', '12 Kowalczyk, Bartosz', 'X 15 Lange, Moritz', '19 Sander, Carl', 'X 18 Roth, Alexander',
  'B Libero', 'A Libero', '12 Kowalczyk, Bartosz', 'X 18 Roth, Alexander', 'X', 'B Offizielle', 'A Offizielle',
 ].join('\n');
 const result = R.parseRosterText(text);
 assert.equal(result.teams.length, 1);
 assert.ok(result.warnings.some(w => w.includes('gemischt')));
 const numbers = result.teams[0].players.map(p => p.number);
 // Beide Spieler mit Nummer 7 bleiben erhalten.
 assert.equal(numbers.filter(n => n === '7').length, 2);
 assert.equal(result.teams[0].players.length, 10);
});

test('Einfache Liste mit Rollen und Tabelle mit Kopfzeile', () => {
 const simple = R.parseRosterText('7 Müller AA\n2 Meier L\n#11 Anna Schmidt Zuspieler\n5. Lehmann, Kai MB\n9 - Peters Diagonal\n\nTrainer: Herr X');
 assert.equal(simple.format, 'liste');
 const players = simple.teams[0].players;
 assert.deepEqual(players.map(p => `${p.number}:${p.name}:${p.role}${p.libero ? ':L' : ''}`),
  ['2:Meier:L:L', '5:Kai:MB', '7:Müller:AA', '9:Peters:D', '11:Anna:Z']);
 const table = R.parseRosterText('Nr\tName\tVorname\tPosition\n3\tWolf\tTim\tMB\n14\tKrause\tJan\tAußen\n1\tBerg\tUlf\tLibero');
 assert.deepEqual(table.teams[0].players.map(p => `${p.number}:${p.fullName}:${p.role}`),
  ['1:Ulf Berg:L', '3:Tim Wolf:MB', '14:Jan Krause:AA']);
 const spaced = R.parseRosterText('4    Brandt    Z\n10   Vogel     AA\n');
 assert.deepEqual(spaced.teams[0].players.map(p => `${p.number}:${p.name}:${p.role}`), ['4:Brandt:Z', '10:Vogel:AA']);
});

test('Ohne erkennbare Spieler gibt es einen Hinweis statt einer leeren Übernahme', () => {
 const result = R.parseRosterText('Satz 1 25:23\nAuszeit 12:10\n');
 assert.equal(result.teams.length, 0);
 assert.ok(result.warnings[0].includes('Keine Spieler'));
});

test('Rollen und Vereinsschlüssel werden vereinheitlicht', () => {
 assert.equal(R.normalizeRole('MB/D'), 'MB');
 assert.equal(R.normalizeRole('AA1'), 'AA');
 assert.equal(R.normalizeRole('Libero'), 'L');
 assert.equal(R.normalizeRole('xyz'), '');
 assert.equal(R.clubKey('TuS  Schmidt'), R.clubKey('tus schmidt'));
 assert.notEqual(R.clubKey('VV Muster II'), R.clubKey('VV Muster'));
});

test('EVV-Kader: Zuordnung über Name, sonst Nummer, neue Spieler mit eigener ID', () => {
 const current = [
  { id: 'johann', number: '6', name: 'Johann', role: 'Z', active: true },
  { id: 'maksym', number: '1', name: 'Maxim', role: 'AA', active: true },
 ];
 const merged = R.mergeEvvPlayers(current, [
  { number: '9', name: 'Johann', firstName: 'Johann', fullName: 'Johann Test', role: '' },
  { number: '1', name: 'Maksim', firstName: 'Maksim', fullName: 'Maksim Test', role: '' },
  { number: '21', name: 'Neu', firstName: 'Neu', fullName: 'Neu Test', libero: true },
 ]);
 assert.equal(merged.conflict, '');
 assert.deepEqual(merged.players.map(p => `${p.id}:${p.number}:${p.role}`), ['johann:9:Z', 'maksym:1:AA', 'k-neu:21:L']);
 const conflict = R.mergeEvvPlayers(current, [{ number: '6', name: 'Anders', fullName: 'Anders' }]);
 // Nummer 6 gehört Johann: wird als derselbe Spieler erkannt, kein Duplikat.
 assert.equal(conflict.players.length, 2);
 assert.equal(R.evvNumberConflict([{ number: '3', name: 'A' }, { number: '3', name: 'B' }]).includes('Nr. 3'), true);
 assert.equal(R.evvNumberConflict([{ number: '3', name: 'A' }, { number: '3', name: 'B', active: false }]), '');
});

test('Kaderspeicher: bereinigt, geräteweit unter eigenem Schlüssel, Backup-Zusammenführung', () => {
 const store = new Map();
 const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
 assert.deepEqual(R.loadKader(storage), R.emptyKader());
 R.saveKader(storage, { evv: [{ id: 'k-neu', number: '#021', name: ' Neu ', role: 'Libero' }, { id: 'Böse ID', name: 'x' }],
  clubs: { a: { name: 'TuS Muster', players: [{ number: '7', name: 'Sieben', role: 'MB' }, { number: '7', name: 'Doppelt' }] } } });
 assert.ok(store.has(R.KADER_KEY));
 const loaded = R.loadKader(storage);
 assert.deepEqual(loaded.evv, [{ id: 'k-neu', number: '21', name: 'Neu', role: 'L', active: true }]);
 assert.deepEqual(Object.keys(loaded.clubs), ['tus muster']);
 assert.equal(loaded.clubs['tus muster'].players.length, 1);
 const merged = R.mergeKader(loaded, { evv: [{ id: 'k-zwei', number: '22', name: 'Zwei' }],
  clubs: { x: { name: 'TuS Muster', players: [{ number: '7', name: 'Sieben', role: 'D' }, { number: '8', name: 'Acht' }] } } });
 assert.deepEqual(merged.evv.map(p => p.id), ['k-neu', 'k-zwei']);
 assert.deepEqual(merged.clubs['tus muster'].players.map(p => `${p.number}:${p.role}`), ['7:D', '8:']);
 store.set(R.KADER_KEY, '{kaputt');
 assert.deepEqual(R.loadKader(storage), R.emptyKader());
});
