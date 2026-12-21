(function (root) {
  'use strict';

  // Coaching-Tipps (dev.14): kurze, priorisierte Hinweise aus den vorhandenen Auswertungen.
  // Reine Funktionen ohne DOM. Node: require('./coaching.js'), Browser: globalThis.EVV_COACHING.
  const scouting = typeof module !== 'undefined' && typeof require === 'function'
    ? require('./scouting-analysis.js') : root.EVV_SCOUTING;
  const SMALL_SAMPLE = scouting?.SMALL_SAMPLE || 5;

  // Alle Schwellen an einer Stelle (dokumentiert in ABNAHME.md, Abschnitt dev.14).
  const THRESHOLDS = Object.freeze({
    // 1. Aufschlagziel: Datenempfehlung aus servePlan (ab zwei bewerteten Aufschlägen je Kombination),
    //    zusätzlich mindestens zwei Druckaufschläge und mindestens die Hälfte mit Druck.
    serveMinPressure: 2, serveMinShare: 0.5,
    // 2. Annahme-Rotation: mindestens drei K1-Ballwechsel und Sideout unter 50 %.
    receiveMinRallies: 3, receiveMaxShare: 0.5,
    // 3. Gegnerangriff: mindestens drei Punkte und mindestens 30 % der Versuche
    //    (Spieler mit Nummer, sonst Angriffsweg) Landezone: mindestens zwei Punkte mit Zone, häufigste Zone mit mindestens der Hälfte.
    attackMinPoints: 3, attackMinShare: 0.3, landingMinPoints: 2,
    // 4. Wer wackelt: Fenster der letzten Aktionen je Spieler (bzw. je Angriffsweg).
    //    Live und Auszeit: Das Muster muss aktuell sein, letzte Aktion des Fensters höchstens 8 Ballwechsel zurück.
    //    Satzpause: letztes Fenster je Spieler im Satz, ohne Aktualitätsgrenze.
    wobbleRecent: 8,
    receptionWindow: 5, receptionMin: 3, receptionWeak: 3,
    attackWindow: 5, attackMin: 4, attackErrors: 2,
    serveWindow: 4, serveMin: 3, serveErrors: 2,
    teamServeWindow: 6, teamServeErrors: 3,
    // Trainerzusatz: K3 (Gegenangriff nach Abwehr), Mitte, Außen gegen Block.
    transitionMin: SMALL_SAMPLE, transitionMaxShare: 0.35,
    middleMin: SMALL_SAMPLE, middleMaxShare: 0.3, middleWindow: 5, middlePoorMin: 3, middlePoorMaxShare: 0.25,
    blockMin: 3, blockMaxShare: 0.25,
  });

  const POINT = new Set(['KILL', 'BLOCK_OUT']);
  const ERROR = new Set(['ERROR', 'BLOCKED']);
  const ATTACK_RESULTS = new Set([...POINT, ...ERROR, 'CONTINUE', 'BLOCK_TOUCH']);
  const ROUTE_NAMES = { IV: 'IV', III: 'Mitte III', II: 'II', PIPE: 'Pipe', I: 'I', offen: 'Weg offen' };
  const ZONE_NAMES = { 1: 'vorne links', 2: 'vorne Mitte', 3: 'vorne rechts', 4: 'Mitte links', 5: 'Mitte', 6: 'Mitte rechts', 7: 'hinten links', 8: 'hinten Mitte', 9: 'hinten rechts' };
  const ROTATION_OK = value => Number.isInteger(value) && value >= 1 && value <= 6;
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const knownWinner = rally => ['EVV', 'Gegner'].includes(rally?.winner);
  const phaseOf = rally => typeof rally.servingBefore === 'boolean' ? (rally.servingBefore ? 'K2' : 'K1') : ['K1', 'K2'].includes(rally.phase) ? rally.phase : null;
  const small = n => n > 0 && n < SMALL_SAMPLE;

  // ---------------------------------------------------------------------------
  // EVV-Angriffe mit Rallye-Phase (K1 = Sideout-Rallye nach Gegneraufschlag, K2 = Breakpoint-Rallye nach eigenem Aufschlag),
  // Situation aus scouting-analysis.js (evvAttackSituations, dieselbe Definition wie „K3 · Gegenangriff nach Abwehr“ in der Analyse):
  // 'K3' = Angriff nach dokumentierter EVV-Abwehr eines Gegnerangriffs, 'free' = nach Freeball/Notball/Überball ohne Gegnerangriff.
  // Dazu Herkunft (Qualität vor dem Zuspiel), Ergebnis und Blocksituation.
  function normalizeBlock(value) {
    if (!value || typeof value !== 'object') return null;
    const count = [0, 1, 2].includes(value.count) ? value.count : null;
    if (count === null) return null;
    const closed = count > 0 && ['line', 'cross'].includes(value.closed) ? value.closed : null;
    return { count, closed };
  }

  function attackRows(rallies) {
    const rows = [];
    (Array.isArray(rallies) ? rallies : []).forEach((rally, rallyIndex) => {
      if (!rally || typeof rally !== 'object') return;
      const chain = rally.chain || [];
      const phase = phaseOf(rally);
      const situations = new Map((scouting?.evvAttackSituations?.(rally) || []).map(entry => [entry.index, entry.situation]));
      let source = null;
      let evvAttacks = 0;
      chain.forEach((contact, index) => {
        if (contact.side === 'EVV' && contact.type === 'Reception') source = contact.quality || null;
        else if (contact.side === 'EVV' && contact.type === 'Defense') source = contact.quality ? contact.quality : 'D?';
        else if (contact.side === 'Gegner' && ['FreeBall', 'SecondBall'].includes(contact.type)) source = 'frei';
        if (contact.side !== 'EVV' || contact.type !== 'Attack') return;
        const result = ATTACK_RESULTS.has(contact.result) ? contact.result : null;
        const situation = situations.get(index) || null;
        evvAttacks++;
        const from = source;
        source = null;
        if (!result) return;
        let easy = null;
        if (['CONTINUE', 'BLOCK_TOUCH'].includes(result)) {
          const rest = chain.slice(index + 1);
          const until = rest.findIndex(item => item.side === 'EVV' && item.type !== 'AttackResult');
          const defense = (until < 0 ? rest : rest.slice(0, until)).find(item => item.side === 'Gegner' && item.type === 'Defense');
          if (['D3', 'D2'].includes(defense?.quality)) easy = true;
          else if (['D1', 'D0'].includes(defense?.quality)) easy = false;
        }
        rows.push({
          rallyIndex, set: rally.set, phase, situation, source: from,
          player: contact.playerId || contact.player || null,
          route: ['IV', 'III', 'II', 'PIPE', 'I'].includes(contact.route) ? contact.route : 'offen',
          result, point: POINT.has(result), error: ERROR.has(result), easy, block: normalizeBlock(contact.oppBlock),
        });
      });
      if (!evvAttacks && rally.event === 'Attack' && ATTACK_RESULTS.has(rally.result) && rally.attacker) {
        rows.push({ rallyIndex, set: rally.set, phase, situation: null, source: rally.reception || null,
          player: rally.attacker, route: ['IV', 'III', 'II', 'PIPE', 'I'].includes(rally.zone) ? rally.zone : 'offen',
          result: rally.result, point: POINT.has(rally.result), error: ERROR.has(rally.result), easy: null, block: null });
      }
    });
    return rows;
  }

  const count = list => ({ attempts: list.length, points: list.filter(row => row.point).length, errors: list.filter(row => row.error).length,
    smallSample: small(list.length) });
  function groupBy(list, keyFor) {
    const groups = new Map();
    for (const item of list) {
      const key = keyFor(item);
      if (key == null) continue;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    }
    return groups;
  }

  // Übergang: K3 (Gegenangriff nach dokumentierter EVV-Abwehr eines Gegnerangriffs) getrennt nach Breakpoint-Rallye
  // (nach eigenem Aufschlag) und Sideout-Rallye, dazu Freeball-Angriffe (nach Freeball/Notball/Überball, ohne Gegnerangriff).
  // Direkter Punkt = KILL/BLOCK_OUT. Die K3-Summe stimmt mit summarize().counterAttackPoints überein.
  function transitionStats(rallies) {
    const rows = attackRows(rallies);
    const split = list => ({ ...count(list), breakpoint: count(list.filter(row => row.phase === 'K2')), sideout: count(list.filter(row => row.phase === 'K1')),
      phaseOpen: count(list.filter(row => row.phase !== 'K1' && row.phase !== 'K2')) });
    const k3 = rows.filter(row => row.situation === 'K3');
    const free = rows.filter(row => row.situation === 'free');
    return {
      K3: { ...split(k3),
        players: [...groupBy(k3, row => row.player)].map(([player, entries]) => ({ player, ...count(entries) })).sort((a, b) => b.attempts - a.attempts),
        routes: [...groupBy(k3, row => row.route)].map(([route, entries]) => ({ route, ...count(entries) })).sort((a, b) => b.attempts - a.attempts) },
      free: split(free),
    };
  }

  // Herkunft vor dem Zuspiel: A3/D3 = perfekt, A2/D2 = gut, A1/A0/D1/D0 = schlecht, sonst offen (frei, ohne Qualität).
  const sourceBucket = source => ['A3', 'D3'].includes(source) ? 'perfekt' : ['A2', 'D2'].includes(source) ? 'gut'
    : ['A1', 'A0', 'D1', 'D0'].includes(source) ? 'schlecht' : 'offen';
  const BUCKET_TEXT = { perfekt: 'nach A3/D3', gut: 'nach A2/D2', schlecht: 'nach A1/A0/D1/D0', offen: 'Herkunft offen' };

  // Mitte (III): Kill-Quote gesamt, Trend letzte N und nach Qualität vor dem Zuspiel.
  function middleStats(rallies, { window = THRESHOLDS.middleWindow } = {}) {
    const rows = attackRows(rallies).filter(row => row.route === 'III');
    const recent = rows.slice(-window);
    return {
      ...count(rows), kills: rows.filter(row => row.point).length,
      recent: { window, ...count(recent) },
      sources: ['perfekt', 'gut', 'schlecht', 'offen'].map(bucket => ({ bucket, label: BUCKET_TEXT[bucket], ...count(rows.filter(row => sourceBucket(row.source) === bucket)) }))
        .filter(row => row.attempts),
      players: [...groupBy(rows, row => row.player)].map(([player, entries]) => ({ player, ...count(entries) })).sort((a, b) => b.attempts - a.attempts),
    };
  }

  // Außenangriff (IV/II) nach erfasster Blocksituation. Ohne Angabe: „ohne Angabe“ (alte Daten).
  const BLOCK_LABELS = { 0: 'ohne Block', 1: 'Einerblock', 2: 'Doppelblock' };
  const CLOSED_LABELS = { line: 'Linie zu', cross: 'Diagonal zu' };
  const blockLabel = block => block ? `${BLOCK_LABELS[block.count]}${block.closed ? ` ${CLOSED_LABELS[block.closed]}` : ''}` : 'ohne Angabe';
  function blockSituationStats(rallies) {
    const rows = attackRows(rallies).filter(row => ['IV', 'II'].includes(row.route));
    const outcome = list => ({
      attempts: list.length, kill: list.filter(row => row.result === 'KILL').length, blockOut: list.filter(row => row.result === 'BLOCK_OUT').length,
      blocked: list.filter(row => row.result === 'BLOCKED').length, error: list.filter(row => row.result === 'ERROR').length,
      easy: list.filter(row => row.easy === true).length, held: list.filter(row => ['CONTINUE', 'BLOCK_TOUCH'].includes(row.result)).length,
      points: list.filter(row => row.point).length, smallSample: small(list.length),
    });
    const groups = [...groupBy(rows, row => `${row.route}|${row.block ? `${row.block.count}|${row.block.closed || ''}` : '-'}`)].map(([key, list]) => {
      const [route] = key.split('|');
      return { route, block: list[0].block, label: blockLabel(list[0].block), ...outcome(list) };
    }).sort((a, b) => a.route.localeCompare(b.route) || (b.block?.count ?? -1) - (a.block?.count ?? -1) || b.attempts - a.attempts);
    return { total: rows.length, recorded: rows.filter(row => row.block).length, groups };
  }

  // ---------------------------------------------------------------------------
  // Tipp 4: Wer wackelt bei uns? Fenster der letzten Aktionen je Spieler bzw. Angriffsweg.
  function evvActions(rallies) {
    const actions = [];
    (Array.isArray(rallies) ? rallies : []).forEach((rally, rallyIndex) => {
      if (!rally || typeof rally !== 'object') return;
      const chain = rally.chain || [];
      for (const contact of chain) {
        if (contact.side !== 'EVV') continue;
        const player = contact.playerId || contact.player || null;
        if (contact.type === 'Reception' && ['A3', 'A2', 'A1', 'A0'].includes(contact.quality)) actions.push({ kind: 'reception', rallyIndex, player, quality: contact.quality });
        if (contact.type === 'Serve' && ['IN', 'ACE', 'ERROR'].includes(contact.result)) actions.push({ kind: 'serve', rallyIndex, player, result: contact.result });
        if (contact.type === 'Attack' && ATTACK_RESULTS.has(contact.result)) actions.push({ kind: 'attack', rallyIndex, player,
          route: ['IV', 'III', 'II', 'PIPE', 'I'].includes(contact.route) ? contact.route : 'offen', result: contact.result });
      }
      if (!chain.length && rally.event === 'Serve' && rally.server && ['IN', 'ACE', 'ERROR'].includes(rally.serve)) actions.push({ kind: 'serve', rallyIndex, player: rally.server, result: rally.serve });
    });
    return actions;
  }

  function wobbleFindings(rallies, { thresholds = THRESHOLDS, recent = true } = {}) {
    const t = thresholds;
    const total = (rallies || []).length;
    const actions = evvActions(rallies);
    // Satzpause (recent = false): letztes Fenster je Spieler unabhängig vom Abstand zum Satzende.
    const current = list => list.length > 0 && (!recent || total - 1 - list.at(-1).rallyIndex < t.wobbleRecent);
    const findings = [];
    const byPlayer = kind => groupBy(actions.filter(action => action.kind === kind && action.player), action => action.player);
    for (const [player, list] of byPlayer('reception')) {
      const window = list.slice(-t.receptionWindow);
      const weak = window.filter(action => ['A0', 'A1'].includes(action.quality)).length;
      if (window.length >= t.receptionMin && weak >= t.receptionWeak && current(window)) {
        findings.push({ kind: 'reception', player, window: window.length, weak, a0: window.filter(action => action.quality === 'A0').length,
          severity: weak / window.length, last: window.at(-1).rallyIndex });
      }
    }
    const attackFinding = (list, extra) => {
      const window = list.slice(-t.attackWindow);
      const points = window.filter(action => POINT.has(action.result)).length;
      const errors = window.filter(action => action.result === 'ERROR').length;
      const blocked = window.filter(action => action.result === 'BLOCKED').length;
      if (window.length >= t.attackMin && errors + blocked >= t.attackErrors && errors + blocked > points && current(window)) {
        const routes = [...groupBy(window, action => action.route)].sort((a, b) => b[1].length - a[1].length);
        findings.push({ kind: 'attack', ...extra, window: window.length, points, errors, blocked, route: extra.route || routes[0]?.[0] || null,
          severity: (errors + blocked - points / 2) / window.length, last: window.at(-1).rallyIndex });
      }
    };
    for (const [player, list] of byPlayer('attack')) attackFinding(list, { player });
    // Weg-Muster nur, wenn es nicht schon als Muster eines Spielers auf diesem Weg erscheint.
    for (const [route, list] of groupBy(actions.filter(action => action.kind === 'attack' && action.route !== 'offen'), action => action.route)) {
      if (findings.some(finding => finding.kind === 'attack' && !finding.team && finding.route === route)) continue;
      attackFinding(list, { player: null, route, team: true });
    }
    for (const [player, list] of byPlayer('serve')) {
      const window = list.slice(-t.serveWindow);
      const errors = window.filter(action => action.result === 'ERROR').length;
      if (window.length >= t.serveMin && errors >= t.serveErrors && current(window)) {
        findings.push({ kind: 'serve', player, window: window.length, errors, severity: errors / window.length, last: window.at(-1).rallyIndex });
      }
    }
    const teamServes = actions.filter(action => action.kind === 'serve').slice(-t.teamServeWindow);
    const teamErrors = teamServes.filter(action => action.result === 'ERROR').length;
    if (teamServes.length >= t.teamServeWindow && teamErrors >= t.teamServeErrors && current(teamServes)) {
      findings.push({ kind: 'serve', player: null, team: true, window: teamServes.length, errors: teamErrors, severity: teamErrors / teamServes.length, last: teamServes.at(-1).rallyIndex });
    }
    return findings.sort((a, b) => b.severity - a.severity || b.last - a.last);
  }

  // ---------------------------------------------------------------------------
  const defaultName = id => String(id ?? '');
  const receiverText = receiver => {
    if (!receiver) return '';
    return [receiver.number ? `#${receiver.number}` : '', receiver.position ? `P${receiver.position}` : '', receiver.role && receiver.role !== '?' ? receiver.role : ''].filter(Boolean).join(' ');
  };
  const KIND_NAMES = { stand: 'Standfloat', jumpFloat: 'Sprungfloat', jumpSpin: 'Topspin', other: 'anderer' };
  const comboText = combo => [receiverText(combo.receiver), combo.zone ? `Zone ${combo.zone}` : '', combo.kind ? KIND_NAMES[combo.kind] || combo.kind : ''].filter(Boolean).join(', ');
  const planText = plan => [plan?.receiver ? (plan.receiver.number ? `#${plan.receiver.number}` : plan.receiver.position ? `P${plan.receiver.position}` : '') : '',
    plan?.zone ? `Zone ${plan.zone}` : '', plan?.kind ? KIND_NAMES[plan.kind] || plan.kind : ''].filter(Boolean).join(', ');
  const sameTarget = (plan, combo) => plan && combo && ((plan.receiver?.number && combo.receiver?.number === plan.receiver.number) ||
    (plan.receiver?.position && combo.receiver?.position === plan.receiver.position) || (!plan.receiver && plan.zone && combo.zone === plan.zone));

  // Priorität: höhere Zahl zuerst. Klassen (dokumentiert):
  //  300+ Wer wackelt (akutes Muster, sofort ansprechbar)
  //  200+ Lage-Tipp: Aufschlagziel, wenn EVV als Nächstes aufschlägt · Annahme, wenn EVV jetzt in der schwachen Rotation annimmt
  //  150+ Gegnerangriff · Außen gegen Block · K3 nach Abwehr · Mitte
  //  100+ Schwächste Annahme-Rotation (nicht aktuell)
  //   80+ Aufschlagziel (nicht aktuell)
  // Innerhalb einer Klasse entscheidet die Deutlichkeit (0–99).
  const severityPoints = value => Math.max(0, Math.min(99, Math.round(value * 100)));

  function serveTip(rallies, context, options, t) {
    const rotation = context.oppRot;
    if (!ROTATION_OK(rotation)) return null;
    const plan = scouting.servePlan(rallies, {});
    const row = plan.rotations[rotation - 1];
    const rec = row.recommendation;
    const dataOk = rec && rec.pressure >= t.serveMinPressure && rec.pressure / rec.rated >= t.serveMinShare ? rec : null;
    const target = options.plan || null;
    const stats = options.planStats || null;
    const relevant = context.mode !== 'setBreak' && context.serving === true;
    const base = relevant ? 200 : 80;
    const avoid = row.avoid && row.avoid.rated >= 2 ? ` · nicht auf ${receiverText(row.avoid)} (A3 ${row.avoid.perfect}/${row.avoid.rated})` : '';
    if (target && stats?.check) {
      const better = dataOk && !sameTarget(target, dataOk) ? ` → besser ${comboText(dataOk)}: Druck ${dataOk.pressure}/${dataOk.rated}` : '';
      return { type: 'serve', key: `serve:R${rotation}:check`, priority: base + 60, title: `Aufschlag Gegner R${rotation}`,
        text: `Plan ${planText(target)} prüfen: A3 ${stats.perfect}/${stats.rated}, Druck ${stats.pressure}/${stats.rated}${better}`, n: stats.rated };
    }
    if (!dataOk) return null;
    const planNote = target ? (sameTarget(target, dataOk) ? ' · Plan bestätigt' : ` · Plan ${planText(target)}`) : '';
    return { type: 'serve', key: `serve:R${rotation}:${comboText(dataOk)}`, priority: base + severityPoints(dataOk.pressure / dataOk.rated) / 2,
      title: `Aufschlag Gegner R${rotation}`, text: `auf ${comboText(dataOk)} · Druck ${dataOk.pressure}/${dataOk.rated}${planNote}${avoid}`, n: dataOk.rated };
  }

  function receiveTip(rallies, context, options, t) {
    const plan = scouting.receivePlan(rallies, {});
    const nameOf = options.nameOf || defaultName;
    const weak = plan.rotations.filter(row => row.total >= t.receiveMinRallies && row.won / row.total < t.receiveMaxShare);
    if (!weak.length) return null;
    const now = context.mode !== 'setBreak' && context.serving === false && ROTATION_OK(context.rot) ? weak.find(row => row.rotation === context.rot) : null;
    const row = now || weak.slice().sort((a, b) => a.won / a.total - b.won / b.total || b.total - a.total)[0];
    const inRotation = rallies.filter(rally => rally.rotation === row.rotation);
    const receivers = scouting.receivePlan(inRotation, {}).receivers.map(entry => ({ ...entry, weak: entry.qualities.A1 + entry.qualities.A0 }))
      .sort((a, b) => b.weak - a.weak || b.count - a.count);
    const shaky = receivers.find(entry => entry.weak > 0);
    const who = shaky ? `${nameOf(shaky.key)} A0/A1 ${shaky.weak}/${shaky.count}`
      : receivers.length ? `Annahme sauber (${receivers.map(entry => nameOf(entry.key)).slice(0, 2).join(', ')})` : '';
    const attackProblem = row.good.total >= 2 && row.good.won / row.good.total < 0.5 ? ` · nach A3/A2 nur ${row.good.won}/${row.good.total} → Erstangriff klären` : '';
    const severity = t.receiveMaxShare - row.won / row.total + 0.5;
    return { type: 'receive', key: `receive:R${row.rotation}`, priority: (now ? 200 : 100) + severityPoints(severity / 1.5),
      title: `Annahme R${row.rotation}${now ? ' (jetzt)' : ''}`, text: `Sideout ${row.won}/${row.total}${who ? ` · ${who}` : ''}${attackProblem}`, n: row.total };
  }

  const LANDING_ADVICE = zone => {
    const position = scouting.zoneToDefensePosition(zone);
    if (zone <= 3) return `kurz in Zone ${zone} (${ZONE_NAMES[zone]}) → Abwehr hinter dem Block vorziehen`;
    if (zone >= 7) return `Zone ${zone} (${ZONE_NAMES[zone]}) → Position ${position} tiefer`;
    return `Zone ${zone} (${ZONE_NAMES[zone]}) → Position ${position} besetzen`;
  };

  function opponentAttackTip(rallies, context, options, t) {
    // Ältere Spielstände speichern den Weg nur als Zuspielziel: dann gilt dieses als Angriffsweg.
    const attacks = scouting.opponentAttacks(rallies).map(attack => attack.route === 'Unbekannt' && ['IV', 'III', 'II', 'PIPE', 'I'].includes(attack.setTarget)
      ? { ...attack, route: attack.setTarget } : attack);
    if (!attacks.length) return null;
    const numberOf = options.opponentNumberOf || (() => null);
    // Spieler-ID zählt: aktuelle Nummer aus dem Kader (nachträglich geänderte Nummer), gespeichertes Label nur als Rückfall.
    const label = attack => {
      const current = attack.playerId ? numberOf(attack.playerId) : null;
      const number = (current != null && current !== '' ? String(current).replace(/^#/, '') : null) || String(attack.player ?? '').match(/^#?(\d{1,3})$/)?.[1];
      return number ? `#${number}` : null;
    };
    const known = attacks.filter(attack => label(attack));
    const rank = groups => [...groups].map(([key, list]) => ({ key, list, points: list.filter(attack => attack.point).length }))
      .sort((a, b) => b.points - a.points || b.list.length - a.list.length);
    let leader = rank(groupBy(known, label))[0];
    let byPlayer = !!leader;
    let subject = leader ? `Gegner ${leader.key}` : null;
    let route = null;
    if (leader) {
      const routes = rank(groupBy(leader.list.filter(attack => attack.route !== 'Unbekannt'), attack => attack.route));
      route = routes[0]?.points ? routes[0] : null;
    }
    if (!leader || leader.points < t.attackMinPoints) {
      leader = rank(groupBy(attacks.filter(attack => attack.route !== 'Unbekannt'), attack => attack.route))[0];
      subject = leader ? `Gegner über ${ROUTE_NAMES[leader.key] || leader.key}` : null;
      route = null;
      byPlayer = false;
    }
    if (!leader || leader.points < t.attackMinPoints || leader.points / leader.list.length < t.attackMinShare) return null;
    // Landezone nur aus Punkten, die diesem Angreifer (bzw. Angriffsweg) zugeordnet sind: Zone am Angriffskontakt,
    // beim Spieler zusätzlich Feldmarkierungen der Gegnerpunkte mit derselben Spieler-ID. Markierungen ohne Spieler-ID
    // und beim Angriffsweg (Markierungen kennen keinen Weg) zählen nicht: dann keine Landezone-Aussage.
    let zones = leader.list.filter(attack => attack.point && Number.isInteger(attack.targetZone)).map(attack => attack.targetZone);
    const ids = new Set(leader.list.map(attack => attack.playerId).filter(Boolean));
    if (zones.length < t.landingMinPoints && options.marks && ids.size && byPlayer) {
      const own = (options.marks || []).filter(mark => mark && mark.playerId && ids.has(mark.playerId));
      const landing = scouting.killZones(own, { side: 'Gegner', set: context.set ?? null });
      zones = landing.zones.flatMap(entry => Array(entry.count).fill(entry.zone));
    }
    let advice = '';
    if (zones.length >= t.landingMinPoints) {
      const top = [...groupBy(zones, zone => zone)].map(([zone, list]) => ({ zone, count: list.length })).sort((a, b) => b.count - a.count || a.zone - b.zone)[0];
      if (top.count * 2 >= zones.length && top.count >= t.landingMinPoints) advice = ` · landet ${top.count}/${zones.length} ${LANDING_ADVICE(top.zone)}`;
    }
    const routeText = route ? ` über ${ROUTE_NAMES[route.key] || route.key} ${route.points}/${route.list.length}` : '';
    const share = leader.points / leader.list.length;
    return { type: 'attack', key: `attack:${subject}`, priority: 150 + severityPoints(share / 2), title: subject,
      text: `${leader.points}/${leader.list.length} Punkte${routeText}${advice}`, n: leader.list.length };
  }

  function wobbleTips(matchRallies, options, t, recent = true) {
    const nameOf = options.nameOf || defaultName;
    return wobbleFindings(matchRallies, { thresholds: t, recent }).map(finding => {
      const who = finding.team ? null : nameOf(finding.player);
      let title, text, key;
      if (finding.kind === 'reception') {
        key = `wobble:reception:${finding.player}`;
        title = `${who} wackelt in der Annahme`;
        text = `letzte ${finding.window}: ${finding.weak}× A0/A1${finding.a0 ? ` (davon ${finding.a0}× A0)` : ''} → Annahmefeld verkleinern`;
      } else if (finding.kind === 'attack') {
        key = finding.team ? `wobble:route:${finding.route}` : `wobble:attack:${finding.player}`;
        title = finding.team ? `Angriff ${ROUTE_NAMES[finding.route] || finding.route}` : `${who} Angriff${finding.route ? ` ${ROUTE_NAMES[finding.route] || finding.route}` : ''}`;
        const errorText = [finding.errors ? plural(finding.errors, 'Fehler', 'Fehler') : '', finding.blocked ? `${finding.blocked}× geblockt` : ''].filter(Boolean).join(', ');
        text = `letzte ${finding.window}: ${plural(finding.points, 'Punkt', 'Punkte')}, ${errorText} → ${finding.team ? 'Zuspiel verteilen' : 'sicher spielen, Zuspiel verteilen'}`;
      } else {
        key = finding.team ? 'wobble:serve:team' : `wobble:serve:${finding.player}`;
        title = finding.team ? 'Aufschlag Team' : `${who} Aufschlag`;
        text = `letzte ${finding.window}: ${plural(finding.errors, 'Fehler', 'Fehler')} → sicher ins Feld`;
      }
      return { type: 'wobble', key, priority: 300 + severityPoints(finding.severity), title, text, n: finding.window, small: small(finding.window) };
    });
  }

  // Tipp nur auf K3 bezogen (ab transitionMin Angriffen und Quote < transitionMaxShare); Freeball als Zusatz mit eigenem Nenner.
  function transitionTip(rallies, options, t) {
    const stats = transitionStats(rallies);
    const k3 = stats.K3;
    if (k3.attempts < t.transitionMin || k3.points / k3.attempts >= t.transitionMaxShare) return null;
    const routes = k3.routes.filter(route => route.attempts >= 3).sort((a, b) => a.points / a.attempts - b.points / b.attempts || b.attempts - a.attempts);
    const worst = routes[0] ? ` · ${ROUTE_NAMES[routes[0].route] || routes[0].route} ${routes[0].points}/${routes[0].attempts}` : '';
    const parts = [k3.breakpoint.attempts ? `Breakpoint ${k3.breakpoint.points}/${k3.breakpoint.attempts}` : '',
      k3.sideout.attempts ? `Sideout ${k3.sideout.points}/${k3.sideout.attempts}` : ''].filter(Boolean).join(', ');
    const free = stats.free.attempts ? ` · Freeball ${stats.free.points}/${stats.free.attempts}` : '';
    return { type: 'transition', key: 'transition', priority: 150 + severityPoints((t.transitionMaxShare - k3.points / k3.attempts) * 2),
      title: 'K3 · Gegenangriff nach Abwehr', text: `${plural(k3.points, 'direkter Punkt', 'direkte Punkte')} aus ${k3.attempts}${parts ? ` (${parts})` : ''}${worst}${free} → hohe Bälle variieren, Block-out suchen`,
      n: k3.attempts };
  }

  function middleTip(rallies, options, t) {
    const stats = middleStats(rallies);
    if (stats.attempts < t.middleMin) return null;
    const poor = stats.sources.filter(row => ['gut', 'schlecht'].includes(row.bucket));
    const poorAttempts = poor.reduce((sum, row) => sum + row.attempts, 0);
    const poorPoints = poor.reduce((sum, row) => sum + row.points, 0);
    const poorBad = poorAttempts >= t.middlePoorMin && poorPoints / poorAttempts < t.middlePoorMaxShare;
    if (stats.points / stats.attempts >= t.middleMaxShare && !poorBad) return null;
    const recent = stats.recent.attempts < stats.attempts ? ` · letzte ${stats.recent.attempts}: ${plural(stats.recent.points, 'Kill', 'Kills')}` : '';
    const advice = poorBad ? ` · nach A2 oder schlechter ${poorPoints}/${poorAttempts} → dann nicht in die Mitte` : ' → Mitte variieren (Schuss, Ausweich)';
    return { type: 'middle', key: 'middle', priority: 150 + severityPoints((t.middleMaxShare - stats.points / stats.attempts) * 2 + (poorBad ? 0.2 : 0)),
      title: 'Mitte III', text: `${plural(stats.points, 'Kill', 'Kills')} aus ${stats.attempts}${recent}${advice}`, n: stats.attempts };
  }

  function blockTip(rallies, options, t) {
    const stats = blockSituationStats(rallies);
    const candidates = stats.groups.filter(group => group.block && group.block.count > 0 && group.attempts >= t.blockMin &&
      group.points / group.attempts < t.blockMaxShare).sort((a, b) => a.points / a.attempts - b.points / b.attempts || b.attempts - a.attempts);
    const group = candidates[0];
    if (!group) return null;
    const advice = group.block.closed === 'line' ? 'Diagonal oder Block-out suchen' : group.block.closed === 'cross' ? 'Linie oder Block-out suchen' : 'Block-out oder Tempo variieren';
    const lost = [group.blocked ? `${group.blocked}× geblockt` : '', group.error ? plural(group.error, 'Fehler', 'Fehler') : ''].filter(Boolean).join(', ');
    return { type: 'block', key: `block:${group.route}:${group.label}`, priority: 150 + severityPoints((t.blockMaxShare - group.points / group.attempts) * 2),
      title: `${group.route} gegen ${group.label}`, text: `${group.points}/${group.attempts} Punkte${lost ? ` (${lost})` : ''} → ${advice}`, n: group.attempts };
  }

  // Alle Tipps, wichtigster zuerst.
  // rallies = laufender Satz (bzw. ausgewerteter Satz), matchRallies = alle Ballwechsel des Spiels in zeitlicher Reihenfolge.
  // context = { mode: 'live'|'timeout'|'setBreak', serving, rot, oppRot, set }.
  // Optionen: nameOf(id) für EVV-Namen, opponentNumberOf(id), plan (aufgelöstes Plan-Ziel), planStats (serveTargetStats), marks.
  // Robust gegen fehlende Listen und null-Einträge (z. B. beschädigte Spielstände): nur Objekte auswerten.
  const cleanRallies = list => Array.isArray(list) ? list.filter(rally => rally && typeof rally === 'object') : [];
  function buildTips({ rallies: rawRallies = [], matchRallies: rawMatch = null, context: rawContext = {}, thresholds = {}, ...options } = {}) {
    if (!scouting) return [];
    const rallies = cleanRallies(rawRallies);
    const matchRallies = rawMatch == null ? null : cleanRallies(rawMatch);
    const context = rawContext && typeof rawContext === 'object' ? rawContext : {};
    const t = { ...THRESHOLDS, ...(thresholds || {}) };
    const sample = rallies.filter(knownWinner);
    const tips = [
      // Satzpause: Muster aus dem ausgewerteten Satz; live und in der Auszeit aus dem ganzen Spiel.
      ...wobbleTips(context.mode === 'setBreak' ? rallies : matchRallies || rallies, options, t, context.mode !== 'setBreak'),
      serveTip(sample, context, options, t),
      receiveTip(sample, context, options, t),
      opponentAttackTip(sample, context, options, t),
      transitionTip(sample, options, t),
      middleTip(sample, options, t),
      blockTip(sample, options, t),
    ].filter(Boolean).map(tip => ({ ...tip, small: tip.small ?? small(tip.n) }));
    return tips.sort((a, b) => b.priority - a.priority || a.key.localeCompare(b.key));
  }

  // Auszeit und Satzpause: höchstens max Zeilen, zuerst je Tippart der wichtigste, dann auffüllen.
  function topTips(tips, max = 4) {
    const first = [];
    const seen = new Set();
    for (const tip of tips) if (!seen.has(tip.type)) { seen.add(tip.type); first.push(tip); }
    const rest = tips.filter(tip => !first.includes(tip));
    return [...first, ...rest].slice(0, max).sort((a, b) => b.priority - a.priority);
  }

  // Live: höchstens ein Tipp. Er wechselt erst bei neuer Lage:
  //  - andere Lage (Aufschlagrecht, EVV- oder Gegner-Rotation, Satz) → wichtigster Tipp,
  //  - bisheriger Tipp entfällt (keine Datenbasis mehr) → wichtigster Tipp,
  //  - ein neu aufgetretener Tipp ist wichtiger als der bisherige → der neue Tipp.
  // Sonst bleibt der bisherige Tipp stehen (mit aktuellen Zahlen).
  function lageKey(context = {}) {
    return [context.set ?? '', context.serving ? 'S' : 'A', context.rot ?? '', context.oppRot ?? ''].join('|');
  }
  function pickLive(tips, previous = null, context = {}) {
    const lage = lageKey(context);
    const keys = tips.map(tip => tip.key);
    const top = tips[0] || null;
    let tip = top;
    if (previous && previous.lage === lage && previous.key) {
      const kept = tips.find(entry => entry.key === previous.key);
      const fresh = tips.find(entry => !(previous.keys || []).includes(entry.key));
      if (kept && !(fresh && fresh.priority > kept.priority)) tip = kept;
      else if (kept && fresh) tip = fresh;
    }
    return { tip, state: { lage, key: tip?.key || null, keys } };
  }

  const api = Object.freeze({ THRESHOLDS, attackRows, transitionStats, middleStats, blockSituationStats, wobbleFindings, buildTips, topTips, pickLive,
    lageKey, normalizeBlock, blockLabel, BUCKET_TEXT });
  if (typeof module !== 'undefined') module.exports = api;
  else root.EVV_COACHING = api;
})(globalThis);
