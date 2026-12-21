(function (root) {
  'use strict';

  // Einheitliche Schwelle für „kleine Stichprobe“ in Analyse und Live-Hinweisen.
  const SMALL_SAMPLE = 5;
  const targets = ['IV', 'III', 'II', 'Hinterfeld'];
  const qualities = { A3: 'A+', A2: 'A~', A1: 'A−' };
  const receptionQualities = ['A0', ...Object.keys(qualities)];
  const defenseQualities = ['D0', 'D1', 'D2', 'D3'];
  const playableDefense = contact => defenseQualities.includes(contact?.quality) && contact.result !== 'DIRECT_ERROR' &&
    (contact.quality !== 'D0' || ['SAVED', 'CONTINUE'].includes(contact.result));
  const pointResults = new Set(['KILL', 'BLOCK_OUT']);
  const errorResults = new Set(['ERROR', 'BLOCKED']);
  const attackResults = new Set([...pointResults, ...errorResults, 'CONTINUE', 'BLOCK_TOUCH']);
  const targetFor = target => ['I', 'PIPE', 'HF', 'Hinterfeld'].includes(target) ? 'Hinterfeld' : targets.includes(target) ? target : null;
  const ratio = (count, total) => ({ count, total });

  function rallyPhase(rally) {
    if (typeof rally.servingBefore === 'boolean') return rally.servingBefore ? 'K2' : 'K1';
    return ['K1', 'K2'].includes(rally.phase) ? rally.phase : null;
  }

  function readRally(rally) {
    const phase = rallyPhase(rally);
    const sets = [];
    const chances = [];
    const attacks = [];
    const counterAttacks = [];
    // Jeder EVV-Angriffskontakt mit Kettenindex und Situation: 'K3' = nach dokumentierter EVV-Abwehr eines Gegnerangriffs,
    // 'free' = nach Freeball, Notball oder Überball des Gegners (ohne Gegnerangriff), sonst null (Erstangriff nach Annahme o. ä.).
    const evvAttacks = [];
    const chain = rally.chain || [];
    let reception = null;
    let afterDefense = false;
    let opponentAttack = false;
    let opponentFree = false;
    let afterFree = false;
    let setFree = false;
    let currentSet = null;
    let currentChance = null;
    for (const [index, contact] of chain.entries()) {
      if (contact.side === 'Gegner') {
        reception = null;
        afterDefense = false;
        afterFree = false;
        opponentAttack = contact.type === 'Attack' || (contact.type === 'AttackResult' && contact.result === 'DEFENDED');
        opponentFree = ['FreeBall', 'SecondBall', 'SecondBallResult'].includes(contact.type);
        currentSet = null;
        currentChance = null;
        if (contact.type === 'FreeBall' && contact.kind === 'FREE') {
          currentChance = { organized: false, direct: false, won: rally.winner === 'EVV' };
          chances.push(currentChance);
        }
        continue;
      }
      if (contact.side !== 'EVV') continue;
      if (contact.type === 'Reception') {
        reception = qualities[contact.quality] || null;
        afterDefense = false;
        afterFree = false;
        continue;
      }
      if (contact.type === 'Defense') {
        reception = null;
        afterDefense = opponentAttack;
        afterFree = !opponentAttack && opponentFree;
        opponentAttack = false;
        opponentFree = false;
        currentSet = null;
        continue;
      }
      if (contact.type === 'Set') {
        const target = targetFor(contact.target);
        currentSet = target ? { setter: contact.player || null, target, phase, afterDefense, quality: reception, result: null } : null;
        if (currentSet) sets.push(currentSet);
        setFree = !!currentSet && afterFree;
        reception = null;
        afterDefense = false;
        afterFree = false;
        continue;
      }
      if (contact.type === 'Attack') {
        const result = attackResults.has(contact.result) ? contact.result : null;
        if (result) attacks.push(result);
        const counter = afterDefense || !!currentSet?.afterDefense;
        if (result && counter) counterAttacks.push(result);
        evvAttacks.push({ index, result, situation: counter ? 'K3' : afterFree || (currentSet && setFree) ? 'free' : null });
        const route = targetFor(contact.route);
        const linkedSet = currentSet && (!route || route === currentSet.target);
        if (linkedSet) currentSet.result = result;
        if (currentChance && linkedSet) {
          currentChance.organized = true;
          currentChance.direct = currentChance.won && pointResults.has(result);
        }
      } else if (contact.type !== 'FreeBall' && contact.type !== 'SecondBall' && contact.type !== 'Serve' && contact.type !== 'Block') {
        continue;
      }
      // The next attack needs a new, recorded possession and set.
      reception = null;
      afterDefense = false;
      afterFree = false;
      currentSet = null;
      currentChance = null;
    }
    if (!chain.some(contact => contact.side === 'EVV' && contact.type === 'Attack') &&
        rally.event === 'Attack' && rally.attacker && attackResults.has(rally.result)) attacks.push(rally.result);
    const winner = ['EVV', 'Gegner'].includes(rally.winner) ? rally.winner : null;
    return { phase, sets, attacks, counterAttacks, evvAttacks, chances, winner };
  }

  // EVV-Angriffe je Rallye mit Situation aus readRally (eine Definition für Analyse „K3 · Gegenangriff nach Abwehr“ und Coaching).
  // Rückgabe je Rallye: Liste { index, result, situation } in Kettenreihenfolge.
  function evvAttackSituations(rally) {
    return rally && typeof rally === 'object' ? readRally(rally).evvAttacks : [];
  }

  function summarize(rallies) {
    const observations = rallies.map(readRally);
    const sets = observations.flatMap(row => row.sets);
    const attacks = observations.flatMap(row => row.attacks);
    const counterAttacks = observations.flatMap(row => row.counterAttacks);
    const chances = observations.flatMap(row => row.chances);
    const phaseRatio = phase => {
      const sample = observations.filter(row => row.phase === phase && row.winner);
      return ratio(sample.filter(row => row.winner === 'EVV').length, sample.length);
    };
    const plus = sets.filter(set => set.quality === 'A+');
    return {
      k1: phaseRatio('K1'), k2: phaseRatio('K2'),
      middlePlus: ratio(plus.filter(set => set.target === 'III').length, plus.length),
      attackKill: ratio(attacks.filter(result => pointResults.has(result)).length, attacks.length),
      counterAttackPoints: ratio(counterAttacks.filter(result => pointResults.has(result)).length, counterAttacks.length),
      counterAttackErrors: ratio(counterAttacks.filter(result => errorResults.has(result)).length, counterAttacks.length),
      freeBallOrganized: ratio(chances.filter(chance => chance.organized).length, chances.length),
      freeBallKill: ratio(chances.filter(chance => chance.direct).length, chances.length),
      freeBallLater: ratio(chances.filter(chance => chance.won && !chance.direct).length, chances.length),
      freeBallPoint: ratio(chances.filter(chance => chance.won).length, chances.length),
      sets,
    };
  }

  function setterStats(sets, { setter, phase } = {}) {
    const filtered = sets.filter(set => (!phase || (phase === 'K3' ? set.afterDefense : set.phase === phase)) &&
      (setter === undefined || set.setter === setter));
    return {
      targets: targets.map(target => {
        const positions = filtered.filter(set => set.target === target);
        const results = positions.map(set => set.result).filter(Boolean);
        return {
          target,
          share: ratio(positions.length, filtered.length),
          points: ratio(results.filter(result => pointResults.has(result)).length, results.length),
          errors: ratio(results.filter(result => errorResults.has(result)).length, results.length),
        };
      }),
      middle: Object.values(qualities).map(quality => {
        const sample = filtered.filter(set => set.quality === quality);
        return { quality, ...ratio(sample.filter(set => set.target === 'III').length, sample.length) };
      }),
    };
  }

  function opponentAttacks(rallies) {
    const recorded = result => attackResults.has(result) || ['BLOCK', 'DEFENDED'].includes(result);
    return rallies.flatMap(rally => {
      const chain = rally.chain || [];
      const opponent = chain.filter(contact => contact.side === 'Gegner');
      const attempts = opponent.filter(contact => contact.type === 'Attack' && recorded(contact.result));
      if (!attempts.length) {
        attempts.push(...opponent.filter(contact => contact.type === 'AttackResult' && contact.result === 'DEFENDED'));
        if (rally.event === 'OpponentAttack' && recorded(rally.result)) {
          attempts.push({ result: rally.result, setTarget: opponent.findLast(contact => contact.type === 'Set')?.target, targetZone: rally.targetZone });
        }
      }
      return attempts.map(contact => {
        const index = chain.indexOf(contact);
        const next = index < 0 ? null : chain[index + 1];
        const block = next?.side === 'EVV' && next.type === 'Block' ? next : null;
        const following = block?.result === 'TOUCH' ? chain[index + 2] : next;
        const defense = following?.side === 'EVV' && following.type === 'Defense' ? following : null;
        return {
          playerId: contact.playerId || null,
          player: contact.player || contact.attacker || null,
          route: Object.hasOwn(contact, 'setTarget') && ['IV', 'III', 'II', 'PIPE', 'I'].includes(contact.route) ? contact.route : 'Unbekannt',
          setTarget: contact.setTarget || (!Object.hasOwn(contact, 'setTarget') && contact.route) || null,
          targetZone: contact.targetZone || null,
          position: contact.position || null,
          defenseObservation: contact.defenseObservation || null,
          set: rally.set,
          rotation: contact.rotation ?? rally.opponentRotation,
          point: pointResults.has(contact.result),
          error: contact.result === 'ERROR',
          blocked: ['BLOCK', 'BLOCKED'].includes(contact.result),
          block, defense,
        };
      });
    });
  }

  function serveAttempts(rallies) {
    return rallies.flatMap(rally => {
      const chain = rally.chain || [];
      const phase = rallyPhase(rally);
      const expectedSide = phase === 'K2' ? 'EVV' : phase === 'K1' ? 'Gegner' : null;
      const serveIndex = chain.findIndex(contact => contact.type === 'Serve' &&
        ['EVV', 'Gegner'].includes(contact.side) && (!expectedSide || contact.side === expectedSide));
      const serve = serveIndex >= 0 ? chain[serveIndex] : rally.event === 'Serve' && rally.server && expectedSide !== 'Gegner'
        ? { side: 'EVV', player: rally.server, result: rally.serve } : null;
      if (!serve) return [];
      const receiveSide = serve.side === 'EVV' ? 'Gegner' : 'EVV';
      const reception = serve.result === 'ERROR' ? null : chain.slice(serveIndex + 1)
        .find(contact => contact.type === 'Reception' && contact.side === receiveSide);
      const zone = serve.serveTargetZone ?? (serve.result === 'ACE' ? rally.targetZone : null);
      return [{
        side: serve.side, player: serve.player || null, playerId: serve.playerId || (serve.side === 'EVV' ? serve.player : null),
        result: ['IN', 'ACE', 'ERROR'].includes(serve.result) ? serve.result : null,
        serveError: serve.result === 'ERROR' && ['OUT', 'NET'].includes(serve.serveError) ? serve.serveError : null,
        serveKind: serve.serveKind || null, serveTargetZone: Number.isInteger(zone) && zone >= 1 && zone <= 9 ? zone : null,
        quality: receptionQualities.includes(reception?.quality) ? reception.quality : null,
        receiverId: reception?.playerId || (receiveSide === 'EVV' ? reception?.player : null) || null,
        receiver: reception?.player || null,
        set: rally.set, rotation: serve.rotation ?? (serve.side === 'EVV' ? rally.rotation : rally.opponentRotation), rally,
      }];
    });
  }

  function receptionAttempts(rallies) {
    const serves = new Map(serveAttempts(rallies).map(serve => [serve.rally, serve]));
    return rallies.flatMap(rally => {
      const phase = rallyPhase(rally);
      const expectedSide = phase === 'K1' ? 'EVV' : phase === 'K2' ? 'Gegner' : null;
      const chain = rally.chain || [];
      const serve = serves.get(rally) || null;
      if (serve?.result === 'ERROR') return [];
      const legacySide = rally.event === 'Reception' ? 'EVV' : rally.event === 'OpponentReception' ? 'Gegner' : expectedSide;
      const contact = chain.find(item => item.type === 'Reception' && ['EVV', 'Gegner'].includes(item.side) &&
        (!expectedSide || item.side === expectedSide)) ||
        (legacySide && (!expectedSide || legacySide === expectedSide) && receptionQualities.includes(rally.reception)
          ? { side: legacySide, player: rally.receiver, quality: rally.reception } : null);
      if (!contact || !receptionQualities.includes(contact.quality)) return [];
      const { side, position, rotation, quality } = contact;
      const inRange = (value, limit) => Number.isInteger(value) && value >= 1 && value <= limit;
      const observedZone=contact.receptionZone??contact.contactZone;
      const receptionZone=inRange(observedZone,9)?observedZone:null;
      const seam=contact.seam===true;
      return [{
        side, quality, player: contact.player || null,
        playerId: contact.playerId || (side === 'EVV' ? contact.player : null) || null,
        position: inRange(position, 6) ? position : null, rotation: inRange(rotation, 6) ? rotation : null,
        role: typeof contact.role === 'string' && contact.role && contact.role !== '?' ? contact.role : null,
        receptionZone, contactZone: receptionZone, seam,
        seamPartnerId: seam ? contact.seamPartnerId || null : null,
        seamPartner: seam ? contact.seamPartner || null : null, set: rally.set,
        sideout: expectedSide && ['EVV', 'Gegner'].includes(rally.winner) ? rally.winner === side : null,
        serve: serve && serve.side !== side ? serve : null, rally,
      }];
    });
  }

  function opponentAttackLeader(attacks, active, rotation, set) {
    const players = new Map(active.filter(player => player.id && /^\d+$/.test(player.number || '')).map(player => [player.id, player]));
    const eligible = attacks.filter(attack => players.has(attack.playerId));
    const inRotation = eligible.filter(attack => attack.set === set && attack.rotation === rotation);
    const sameRotation = Number.isInteger(set) && Number.isInteger(rotation) && inRotation.length >= 3 && inRotation.some(attack => attack.point);
    const observed = sameRotation ? inRotation : eligible;
    const groups = new Map();
    for (const attack of observed) {
      if (!groups.has(attack.playerId)) groups.set(attack.playerId, []);
      groups.get(attack.playerId).push(attack);
    }
    const rank = groups => [...groups].map(([key, attempts]) => ({
      key, attempts, points: attempts.filter(attack => attack.point).length,
    })).sort((a, b) => b.points - a.points || b.attempts.length - a.attempts.length);
    const ranked = rank(groups);
    const leader = ranked[0];
    if (!leader?.points) return null;
    const routes = new Map();
    for (const attack of leader.attempts) {
      if (attack.route === 'Unbekannt') continue;
      if (!routes.has(attack.route)) routes.set(attack.route, []);
      routes.get(attack.route).push(attack);
    }
    const bestRoute = rank(routes)[0];
    return {
      number: players.get(leader.key).number,
      points: leader.points, attempts: leader.attempts.length,
      rotation: sameRotation ? rotation : null,
      tied: ranked.filter(player => player.points === leader.points).length,
      route: bestRoute?.points ? { name: bestRoute.key, points: bestRoute.points, attempts: bestRoute.attempts.length } : null,
    };
  }

  function blockStats(rallies) {
    const empty = () => ({ points: 0, touches: 0, tooled: 0, playable: 0 });
    const own = new Map(), awayPlayers = new Map(), away = empty();
    const count = (rows, block, next) => {
      const field = { BLOCK: 'points', TOUCH: 'touches', TOOLED: 'tooled' }[block.result];
      if (!field) return;
      const key = block.playerId || block.player || '';
      if (!rows.has(key)) rows.set(key, { player: block.player || '', playerId: key, ...empty() });
      const row = rows.get(key);
      row[field]++;
      if (block.side === 'Gegner') away[field]++;
      if (block.result === 'TOUCH' && next?.type === 'Defense' && next.side === block.side && playableDefense(next)) {
        row.playable++;
        if (block.side === 'Gegner') away.playable++;
      }
    };
    for (const rally of rallies) {
      const chain = rally.chain || [];
      let explicitOwnPoint = false, explicitEvvAttack = false;
      for (let i = 0; i < chain.length; i++) {
        const contact = chain[i], next = chain[i + 1];
        if (contact.type === 'Block' && contact.side === 'EVV') {
          count(own, contact, next);
          explicitOwnPoint ||= contact.result === 'BLOCK';
        } else if (contact.type === 'Block' && contact.side === 'Gegner') {
          count(awayPlayers, contact, next);
        } else if (contact.type === 'Attack' && contact.side === 'EVV') {
          explicitEvvAttack = true;
          const legacy = { BLOCKED: 'BLOCK', BLOCK_TOUCH: 'TOUCH', BLOCK_OUT: 'TOOLED' }[contact.result];
          if (legacy && !(next?.type === 'Block' && next.side === 'Gegner')) {
            count(awayPlayers, { side: 'Gegner', result: legacy }, next?.type === 'BlockTouch' ? chain[i + 2] : next);
          }
        }
      }
      if (!explicitOwnPoint && rally.blocker && rally.result === 'BLOCK') count(own, { side: 'EVV', player: rally.blocker, result: 'BLOCK' });
      if (!explicitEvvAttack && rally.event === 'Attack') count(awayPlayers, { side: 'Gegner', result: { BLOCKED: 'BLOCK', BLOCK_TOUCH: 'TOUCH', BLOCK_OUT: 'TOOLED' }[rally.result] });
    }
    return { own: [...own.values()], away, awayPlayers: [...awayPlayers.values()] };
  }

  function trainingSummary(rallies, { set = null, minSample = 5, lossGroups, unforcedErrors } = {}) {
    const sample = set == null ? rallies : rallies.filter(rally => rally.set === set);
    const minimum = Number.isInteger(minSample) && minSample > 0 ? minSample : 5;
    const small = total => total > 0 && total < minimum;
    const knownWinner = rally => ['EVV', 'Gegner'].includes(rally.winner);
    const isPosition = value => Number.isInteger(value) && value >= 1 && value <= 6;
    const weakQuality = quality => ['A0', 'A1'].includes(quality);
    const weakStats = contacts => {
      const weak = contacts.filter(contact => weakQuality(contact.quality));
      const withOutcome = weak.filter(contact => typeof contact.sideout === 'boolean');
      return { count: weak.length, total: contacts.length, losses: withOutcome.filter(contact => !contact.sideout).length,
        withOutcome: withOutcome.length, smallSample: small(contacts.length), outcomeSmallSample: small(withOutcome.length) };
    };
    const defenseStats = contacts => {
      const rated = contacts.filter(contact => defenseQualities.includes(contact?.quality));
      return { rated: rated.length, playable: rated.filter(playableDefense).length, smallSample: small(rated.length) };
    };
    const groupBy = (values, keyFor) => {
      const groups = new Map();
      for (const value of values) {
        const key = keyFor(value);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(value);
      }
      return groups;
    };

    const k1Scope = sample.filter(rally => rallyPhase(rally) === 'K1');
    const k1Rallies = k1Scope.filter(knownWinner);
    const receptions = receptionAttempts(k1Scope);
    const receiveByRally = new Map(receptions.map(contact => [contact.rally, contact]));
    const reasonByRally = new Map((lossGroups?.(sample) || []).flatMap(group => group.losses.map(item => [item.rally, item.label])));
    const k1Groups = [...groupBy(k1Rallies, rally => {
      const rotation = isPosition(rally.rotation) ? rally.rotation : null;
      const position = isPosition(rally.evvSetterPosition) ? rally.evvSetterPosition : null;
      return JSON.stringify([rotation, position]);
    })].map(([key, games]) => {
      const [rotation, position] = JSON.parse(key);
      const observed = games.map(rally => receiveByRally.get(rally)).filter(Boolean);
      const lost = games.filter(rally => rally.winner === 'Gegner');
      const reasons = groupBy(lost, rally => reasonByRally.get(rally) || 'Abschluss offen');
      return { rotation, position, wins: games.length - lost.length, losses: lost.length, total: games.length,
        receptions: observed.length, unrated: games.length - observed.length, weak: weakStats(observed),
        lossReasons: [...reasons].map(([label, entries]) => ({ label, count: entries.length })), smallSample: small(games.length) };
    });

    const serves = serveAttempts(sample).filter(serve => serve.side === 'EVV');
    const servesByTarget = groupBy(serves.filter(serve => serve.receiverId || /^#?\d+$/.test(serve.receiver || '')),
      serve => serve.receiverId ? `id:${serve.receiverId}` : `number:${serve.receiver}`);
    const servesByZone = groupBy(serves.filter(serve => serve.serveTargetZone), serve => serve.serveTargetZone);
    const serveGroup = contacts => {
      const rated = contacts.filter(contact => contact.quality).length;
      return { total: contacts.length, rated, weak: contacts.filter(contact => weakQuality(contact.quality)).length,
        smallSample: small(contacts.length), ratedSmallSample: small(rated) };
    };
    const attacks = opponentAttacks(sample);
    const playerNumber = attack => String(attack.player ?? '').match(/^#?([1-9]\d{0,4})$/)?.[1];
    const routes = [...groupBy(attacks, attack => attack.route)].map(([route, attempts]) => {
      const points = attempts.filter(attack => attack.point).length;
      const errors = attempts.filter(attack => attack.error).length;
      const blocked = attempts.filter(attack => attack.blocked).length;
      const blocks = { points: 0, touches: 0, tooled: 0 };
      for (const attempt of attempts) {
        const field = { BLOCK: 'points', TOUCH: 'touches', TOOLED: 'tooled' }[attempt.block?.result];
        if (field) blocks[field]++;
      }
      const byPlayer = groupBy(attempts.filter(attempt => attempt.playerId || playerNumber(attempt)),
        attempt => attempt.playerId ? `id:${attempt.playerId}` : `number:${playerNumber(attempt)}`);
      const ranked = [...byPlayer.values()].map(contacts => {
        const number = contacts.map(playerNumber).findLast(Boolean);
        return { playerId: contacts[0].playerId, player: number ? `#${number}` : null,
          points: contacts.filter(contact => contact.point).length, total: contacts.length };
      }).sort((a, b) => b.points - a.points || b.total - a.total);
      const first = ranked[0];
      const leader = first?.points ? { ...first, tied: ranked.filter(player => player.points === first.points).length } : null;
      const observations = route === 'Unbekannt' ? [] : attempts
        .filter(attempt => Number.isInteger(attempt.targetZone) && attempt.targetZone >= 1 && attempt.targetZone <= 9)
        .map(attempt => ({ zone: attempt.targetZone, playerId: attempt.playerId, set: attempt.set }));
      return { route, total: attempts.length, points, errors, blocked, efficiency: (points - errors - blocked) / attempts.length,
        blocks, defenses: defenseStats(attempts.map(attempt => attempt.defense)), smallSample: small(attempts.length), observations, leader };
    }).sort((a, b) => b.total - a.total);

    const k1Losses = k1Groups.reduce((count, group) => count + group.losses, 0);
    return {
      set, minSample: minimum,
      k1: { wins: k1Rallies.length - k1Losses, losses: k1Losses, total: k1Rallies.length,
        unrated: k1Rallies.filter(rally => !receiveByRally.has(rally)).length, weak: weakStats(receptions), groups: k1Groups },
      serve: { attempts: serves.length, aces: serves.filter(serve => serve.result === 'ACE').length,
        errors: serves.filter(serve => serve.result === 'ERROR').length,
        out: serves.filter(serve => serve.serveError === 'OUT').length, net: serves.filter(serve => serve.serveError === 'NET').length,
        unknownReceiver: serves.filter(serve => !serve.receiverId && !/^#?\d+$/.test(serve.receiver || '')).length,
        unknownZone: serves.filter(serve => !serve.serveTargetZone).length,
        targets: [...servesByTarget.values()].map(contacts => ({ playerId: contacts.at(-1).receiverId, player: contacts.at(-1).receiver, ...serveGroup(contacts) })),
        zones: [...servesByZone].map(([zone, contacts]) => ({ zone, ...serveGroup(contacts) })),
        unforced: unforcedErrors?.(sample) || null, smallSample: small(serves.length) },
      opponent: { total: attacks.length, routes, blocks: blockStats(sample),
        defenses: defenseStats(sample.flatMap(rally => (rally.chain || []).filter(contact => contact.side === 'EVV' && contact.type === 'Defense'))),
        smallSample: small(attacks.length) },
    };
  }

  // Aufschlag-Matchplan: Wer nimmt beim Gegner in welcher Rotation mit welchem EVV-Aufschlag schlecht an?
  // Druck = Ass oder gegnerische Annahme A0/A1. Breakpoint = EVV gewinnt die Rallye nach eigenem Aufschlag.
  const isRotation = value => Number.isInteger(value) && value >= 1 && value <= 6;
  // EVV-Aufschläge mit Empfänger, Gegner-Rotation, Druck und Breakpoint (gemeinsam für servePlan und Soll/Ist).
  function evvServeRows(sample) {
    return serveAttempts(sample).filter(serve => serve.side === 'EVV').map(serve => {
      const chain = serve.rally.chain || [];
      // Ein Ass kann mit der A0-Annahme des getroffenen Spielers erfasst sein: dieser ist dann der Empfänger.
      const reception = ['IN', 'ACE'].includes(serve.result)
        ? chain.find(contact => contact.type === 'Reception' && contact.side === 'Gegner') || null : null;
      const position = Number.isInteger(reception?.position) && reception.position >= 1 && reception.position <= 6 ? reception.position : null;
      const number = String(reception?.player ?? '').match(/^#?([1-9]\d{0,4})$/)?.[1] || null;
      // Nummer vor ID: so fallen Annahmen vor und nach dem Nachtragen einer Nummer zusammen.
      const receiverKey = number ? `number:${number}` : reception?.playerId ? `id:${reception.playerId}` : position ? `pos:${position}` : null;
      const opponentRotation = isRotation(serve.rally.opponentRotation) ? serve.rally.opponentRotation : null;
      return {
        ...serve, opponentRotation, receiverKey, receiverPosition: position,
        receiverNumber: number, receiverRole: typeof reception?.role === 'string' && reception.role !== '?' ? reception.role : null,
        pressure: serve.result === 'ACE' || ['A0', 'A1'].includes(serve.quality),
        perfect: serve.quality === 'A3',
        breakpoint: ['EVV', 'Gegner'].includes(serve.rally.winner) ? serve.rally.winner === 'EVV' : null,
      };
    });
  }

  function servePlan(rallies, { set = null, minSample = SMALL_SAMPLE, minCombo = 2 } = {}) {
    const sample = set == null ? rallies : rallies.filter(rally => rally.set === set);
    const minimum = Number.isInteger(minSample) && minSample > 0 ? minSample : SMALL_SAMPLE;
    const rows = evvServeRows(sample);
    const metrics = list => {
      const inPlay = list.filter(row => row.result !== 'ERROR');
      const rated = inPlay.filter(row => row.quality || row.result === 'ACE');
      const decided = list.filter(row => typeof row.breakpoint === 'boolean');
      return {
        attempts: list.length, aces: list.filter(row => row.result === 'ACE').length,
        errors: list.filter(row => row.result === 'ERROR').length,
        rated: rated.length, pressure: rated.filter(row => row.pressure).length,
        perfect: rated.filter(row => row.perfect).length,
        breakpoints: decided.filter(row => row.breakpoint).length, decided: decided.length,
        smallSample: list.length > 0 && list.length < minimum,
      };
    };
    const group = (list, keyFor) => {
      const groups = new Map();
      for (const row of list) {
        const key = keyFor(row);
        if (key == null) continue;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
      }
      return groups;
    };
    const receiverInfo = list => {
      const last = list.at(-1);
      return { key: last.receiverKey, playerId: last.receiverId || null, number: list.map(row => row.receiverNumber).findLast(Boolean) || null,
        position: last.receiverPosition, role: list.map(row => row.receiverRole).findLast(Boolean) || null };
    };
    // Rang: höchster Druckanteil, dann mehr Beobachtungen.
    const byPressure = (a, b) => (b.pressure / Math.max(1, b.rated)) - (a.pressure / Math.max(1, a.rated)) || b.rated - a.rated;
    const rotations = [1, 2, 3, 4, 5, 6].map(rotation => {
      const list = rows.filter(row => row.opponentRotation === rotation);
      const receivers = [...group(list.filter(row => row.receiverKey), row => row.receiverKey)]
        .map(([, entries]) => ({ ...receiverInfo(entries), ...metrics(entries) })).sort(byPressure);
      const zones = [...group(list.filter(row => row.serveTargetZone && row.result !== 'ERROR'), row => row.serveTargetZone)]
        .map(([zone, entries]) => ({ zone, ...metrics(entries) })).sort(byPressure);
      const kinds = [...group(list.filter(row => row.serveKind), row => row.serveKind)]
        .map(([kind, entries]) => ({ kind, ...metrics(entries) })).sort(byPressure);
      const combos = [...group(list.filter(row => row.receiverKey || row.serveTargetZone),
        row => JSON.stringify([row.receiverKey, row.serveKind, row.serveTargetZone]))]
        .map(([, entries]) => ({ receiver: entries[0].receiverKey ? receiverInfo(entries) : null,
          kind: entries[0].serveKind, zone: entries[0].serveTargetZone, ...metrics(entries) }))
        .filter(combo => combo.rated >= minCombo).sort(byPressure);
      const best = combos.find(combo => combo.pressure > 0) || null;
      const strong = receivers.filter(receiver => receiver.rated >= minCombo && receiver.perfect > 0)
        .sort((a, b) => b.perfect / b.rated - a.perfect / a.rated || b.rated - a.rated)[0] || null;
      return { rotation, ...metrics(list), receivers, zones, kinds, combos, recommendation: best, avoid: strong && strong.key !== best?.receiver?.key ? strong : null };
    });
    const total = metrics(rows);
    return {
      set, minSample: minimum, ...total,
      unknownRotation: rows.filter(row => !row.opponentRotation).length,
      unknownReceiver: rows.filter(row => row.result === 'IN' && !row.receiverKey).length,
      unknownZone: rows.filter(row => row.result !== 'ERROR' && !row.serveTargetZone).length,
      unknownKind: rows.filter(row => !row.serveKind).length,
      rotations,
    };
  }

  // Welche Seite hat den Punkt durch einen eigenen Fehler abgegeben? Gibt 'EVV', 'Gegner' oder null zurück.
  function errorPointSide(rally) {
    const lost = rally.winner === 'EVV' ? 'Gegner' : rally.winner === 'Gegner' ? 'EVV' : null;
    if (!lost) return null;
    if (rally.unforcedErrorSide === lost) return lost;
    const chain = rally.chain || [];
    const last = chain.at(-1);
    if (last?.side === lost) {
      if (['Serve', 'Attack', 'SecondBall'].includes(last.type) && last.result === 'ERROR') return lost;
      // A0-Annahmefehler zählt als Ass des Aufschlägers, nicht als Eigenfehler.
      if (last.type === 'Reception') return null;
      if (last.type === 'Defense' && rally.result === 'DIRECT_ERROR') {
        // Hat der Gewinner den vorangehenden Angriff als Punkt gutgeschrieben (Migration D0 + DIRECT_ERROR),
        // ist es ein Angriffspunkt und kein Eigenfehler der Abwehr.
        const attack = chain.findLast(contact => contact.side === rally.winner && contact.type === 'Attack');
        return pointResults.has(attack?.result) ? null : lost;
      }
      return null;
    }
    if (!last) {
      if (lost === 'EVV' && ((rally.event === 'Serve' && rally.serve === 'ERROR') || (rally.event === 'Attack' && rally.result === 'ERROR'))) return 'EVV';
      if (lost === 'Gegner' && rally.event === 'OpponentServe' && rally.result === 'ERROR') return 'Gegner';
    }
    return null;
  }

  // Erster EVV-Angriff nach der Annahme und Ausgang der Rallye.
  // firstPoint = Punkt direkt im Erstangriff, firstError = Fehler/geblockt im Erstangriff,
  // counterLost = Erstangriff gehalten, Rallye im Gegenangriff verloren, counterWon = später gewonnen.
  function firstAttack(rally) {
    const chain = rally.chain || [];
    const start = chain.findIndex(contact => contact.side === 'EVV' && contact.type === 'Reception');
    const rest = chain.slice(start + 1);
    // Beim ersten Gegnerkontakt endet der Erstangriff: ein späterer EVV-Angriff ist ein Gegenangriff.
    const opponentIndex = rest.findIndex(contact => contact.side === 'Gegner');
    const index = rest.findIndex(contact => contact.side === 'EVV' && contact.type === 'Attack');
    if (index >= 0 && opponentIndex >= 0 && opponentIndex < index) return null;
    if (index < 0) return start < 0 && rally.event === 'Attack' && attackResults.has(rally.result)
      ? { result: rally.result, route: targetFor(rally.zone) } : null;
    const attack = rest[index];
    const set = rest.slice(0, index).findLast(contact => contact.side === 'EVV' && contact.type === 'Set');
    return { result: attack.result, route: targetFor(attack.route) || targetFor(set?.target) };
  }

  function receiveOutcome(rally) {
    const result = firstAttack(rally)?.result || null;
    const won = rally.winner === 'EVV';
    if (!['EVV', 'Gegner'].includes(rally.winner)) return null;
    if (pointResults.has(result) && won) return 'firstPoint';
    if (errorResults.has(result) && !won) return 'firstError';
    if (result && attackResults.has(result)) return won ? 'counterWon' : 'counterLost';
    return won ? 'otherWon' : 'otherLost';
  }

  // Annahmematrix (Spiegel zu servePlan): Wie gut kommen wir nach Gegneraufschlag zum Sideout?
  function receivePlan(rallies, { set = null, minSample = SMALL_SAMPLE } = {}) {
    const sample = set == null ? rallies : rallies.filter(rally => rally.set === set);
    const minimum = Number.isInteger(minSample) && minSample > 0 ? minSample : SMALL_SAMPLE;
    const small = total => total > 0 && total < minimum;
    const isRotation = value => Number.isInteger(value) && value >= 1 && value <= 6;
    const k1 = sample.filter(rally => rallyPhase(rally) === 'K1' && ['EVV', 'Gegner'].includes(rally.winner));
    const receptions = new Map(receptionAttempts(k1).filter(contact => contact.side === 'EVV').map(contact => [contact.rally, contact]));
    const serves = new Map(serveAttempts(k1).filter(serve => serve.side === 'Gegner').map(serve => [serve.rally, serve]));
    const rows = k1.map(rally => {
      const reception = receptions.get(rally) || null;
      const serve = serves.get(rally) || null;
      const quality = reception?.quality || null;
      return {
        rally, rotation: isRotation(rally.rotation) ? rally.rotation : null, won: rally.winner === 'EVV', quality,
        receiverId: reception?.playerId || null, receiver: reception?.player || null, serve,
        ace: serve?.result === 'ACE', serveError: serve?.result === 'ERROR',
        good: ['A3', 'A2'].includes(quality), outcome: quality ? receiveOutcome(rally) : null,
        attack: quality ? firstAttack(rally) : null,
      };
    });
    const qualityCounts = list => Object.fromEntries(['A3', 'A2', 'A1', 'A0'].map(q => [q, list.filter(row => row.quality === q).length]));
    const goodStats = list => {
      const good = list.filter(row => row.good);
      const count = name => good.filter(row => row.outcome === name).length;
      return { total: good.length, won: good.filter(row => row.won).length, firstPoint: count('firstPoint'),
        firstError: count('firstError'), counterWon: count('counterWon'), counterLost: count('counterLost'),
        otherWon: count('otherWon'), otherLost: count('otherLost'), smallSample: small(good.length),
        // Erstangriff nach guter Annahme je Angriffsweg (IV, III, II, Hinterfeld)
        routes: targets.map(route => {
          const list = good.filter(row => row.attack?.route === route && attackResults.has(row.attack.result));
          return { route, attempts: list.length, points: list.filter(row => pointResults.has(row.attack.result)).length,
            errors: list.filter(row => errorResults.has(row.attack.result)).length, smallSample: small(list.length) };
        }).filter(route => route.attempts) };
    };
    const metrics = list => {
      const rated = list.filter(row => row.quality || row.ace);
      return {
        total: list.length, won: list.filter(row => row.won).length, rated: rated.length,
        qualities: qualityCounts(list), aces: list.filter(row => row.ace).length,
        serveErrors: list.filter(row => row.serveError).length,
        pressure: rated.filter(row => row.ace || ['A0', 'A1'].includes(row.quality)).length,
        good: goodStats(list), smallSample: small(list.length),
      };
    };
    const group = (list, keyFor) => {
      const groups = new Map();
      for (const row of list) {
        const key = keyFor(row);
        if (key == null) continue;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
      }
      return groups;
    };
    const received = rows.filter(row => row.quality);
    const receivers = [...group(received, row => row.receiverId || row.receiver || null)].map(([key, list]) => ({
      key, playerId: list.at(-1).receiverId, player: list.at(-1).receiver, count: list.length, share: ratio(list.length, received.length),
      ...metrics(list),
    })).sort((a, b) => b.count - a.count || b.won - a.won);
    const opponentNumber = serve => String(serve?.player ?? '').match(/^#?([1-9]\d{0,4})$/)?.[1] || null;
    const servers = [...group(rows.filter(row => row.serve), row => {
      const number = opponentNumber(row.serve);
      return number ? `number:${number}` : row.serve.playerId ? `id:${row.serve.playerId}` : null;
    })].map(([key, list]) => {
      const sub = (field, valid) => [...group(list.filter(row => valid(row.serve[field])), row => row.serve[field])]
        .map(([value, entries]) => ({ value, ...metrics(entries) })).sort((a, b) => b.pressure - a.pressure || b.total - a.total);
      return {
        key, playerId: list.map(row => row.serve.playerId).findLast(Boolean) || null,
        number: list.map(row => opponentNumber(row.serve)).findLast(Boolean) || null,
        ...metrics(list),
        kinds: sub('serveKind', value => typeof value === 'string' && value),
        zones: sub('serveTargetZone', value => Number.isInteger(value)),
      };
    }).sort((a, b) => b.pressure - a.pressure || b.total - a.total);
    const rotations = [1, 2, 3, 4, 5, 6].map(rotation => ({ rotation, ...metrics(rows.filter(row => row.rotation === rotation)) }));
    const decided = rotations.filter(row => row.total > 0);
    // Schwächste K1-Rotation: niedrigste Sideout-Quote, bei Gleichstand mehr Ballwechsel.
    const weakest = decided.slice().sort((a, b) => a.won / a.total - b.won / b.total || b.total - a.total)[0] || null;
    return {
      set, minSample: minimum, ...metrics(rows),
      unrated: rows.filter(row => !row.quality && !row.serveError && !row.ace).length,
      unknownRotation: rows.filter(row => !row.rotation).length,
      unknownReceiver: received.filter(row => !row.receiverId && !row.receiver).length,
      unknownServer: rows.filter(row => !row.serve || (!opponentNumber(row.serve) && !row.serve.playerId)).length,
      rotations, receivers, servers, weakest,
    };
  }

  // Landepunkte der Angriffspunkte einer Seite aus den Feldmarkierungen (Zone 1–9).
  function killZones(marks, { side = 'Gegner', set = null } = {}) {
    const kinds = side === 'Gegner' ? ['OPP_KILL'] : ['KILL'];
    const list = (marks || []).filter(mark => mark && mark.side === side && kinds.includes(mark.kind) &&
      (set == null || mark.set === set) && Number.isInteger(mark.zone) && mark.zone >= 1 && mark.zone <= 9);
    const counts = new Map();
    for (const mark of list) counts.set(mark.zone, (counts.get(mark.zone) || 0) + 1);
    return { total: list.length, zones: [...counts].map(([zone, count]) => ({ zone, count })).sort((a, b) => b.count - a.count || a.zone - b.zone) };
  }

  // Satzvergleich: Sideout, Breakpoint, Druck und Fehlerpunkte je Satz und je EVV-Rotation.
  function setComparison(rallies, { minSample = SMALL_SAMPLE } = {}) {
    const minimum = Number.isInteger(minSample) && minSample > 0 ? minSample : SMALL_SAMPLE;
    const small = total => total > 0 && total < minimum;
    const sets = [...new Set(rallies.map(rally => rally.set).filter(Number.isInteger))].sort((a, b) => a - b);
    const rate = list => ({ ...ratio(list.filter(rally => rally.winner === 'EVV').length, list.length), smallSample: small(list.length) });
    const phaseList = (list, phase) => list.filter(rally => rallyPhase(rally) === phase && ['EVV', 'Gegner'].includes(rally.winner));
    const row = list => {
      const ownServes = serveAttempts(list).filter(serve => serve.side === 'EVV' && serve.result !== 'ERROR');
      const ownRated = ownServes.filter(serve => serve.quality || serve.result === 'ACE');
      const against = receivePlan(list, { minSample: minimum });
      const errors = list.map(errorPointSide);
      const lost = list.filter(rally => rally.winner === 'Gegner').length;
      return {
        rallies: list.length, sideout: rate(phaseList(list, 'K1')), breakpoint: rate(phaseList(list, 'K2')),
        pressure: { ...ratio(ownRated.filter(serve => serve.result === 'ACE' || ['A0', 'A1'].includes(serve.quality)).length, ownRated.length), smallSample: small(ownRated.length) },
        pressureAgainst: { ...ratio(against.pressure, against.rated), smallSample: small(against.rated) },
        errors: { ...ratio(errors.filter(side => side === 'EVV').length, lost), opponent: errors.filter(side => side === 'Gegner').length },
        rotations: [1, 2, 3, 4, 5, 6].map(rotation => {
          const inRotation = list.filter(rally => rally.rotation === rotation);
          return { rotation, sideout: rate(phaseList(inRotation, 'K1')), breakpoint: rate(phaseList(inRotation, 'K2')) };
        }),
      };
    };
    return { minSample: minimum, sets: sets.map(set => ({ set, ...row(rallies.filter(rally => rally.set === set)) })), total: row(rallies) };
  }

  // ---------- dev.12: Abwehrpositionen nach Rolle und Angriffsplatzierung ----------
  // Feldpositionen I–VI (Volleyball-Nummerierung aus Sicht des eigenen Teams, Blick zum Netz):
  // vorne IV (links), III (Mitte), II (rechts) · hinten V (links), VI (Mitte), I (rechts).
  const DEFENSE_POSITIONS = ['I', 'II', 'III', 'IV', 'V', 'VI'];
  const BACK_POSITIONS = ['I', 'V', 'VI'];
  const FRONT_POSITIONS = ['II', 'III', 'IV'];
  const DEFENSE_ROLES = ['MB', 'L', 'AA', 'Z', 'D'];
  // Standard laut PROJEKT.md: hinten MB/L → V, AA → VI, Z/D → I; vorne MB → III, AA → IV, Z/D → II.
  const DEFAULT_DEFENSE_MAP = Object.freeze({
    back: Object.freeze({ MB: 'V', L: 'V', AA: 'VI', Z: 'I', D: 'I' }),
    front: Object.freeze({ MB: 'III', L: 'III', AA: 'IV', Z: 'II', D: 'II' }),
  });

  function roleFamily(role) {
    const value = String(role ?? '').toUpperCase().split('/')[0].replace(/\d+$/, '').trim();
    return DEFENSE_ROLES.includes(value) ? value : null;
  }

  // Spielerbezogene Ausnahmen (dev.13): players = { [Spieler-ID]: { back?: 'I'|'V'|'VI', front?: 'II'|'III'|'IV' } }.
  // Ungültige Einträge entfallen; ohne gültige Ausnahme fehlt der Schlüssel (Form alter Spielstände bleibt gleich).
  const PLAYER_KEY = /^[A-Za-z0-9_#:.-]{1,40}$/;
  function normalizePlayerExceptions(players) {
    if (!players || typeof players !== 'object' || Array.isArray(players)) return null;
    const entries = Object.entries(players).flatMap(([id, entry]) => {
      if (!PLAYER_KEY.test(id) || !entry || typeof entry !== 'object') return [];
      const clean = {};
      if (BACK_POSITIONS.includes(entry.back)) clean.back = entry.back;
      if (FRONT_POSITIONS.includes(entry.front)) clean.front = entry.front;
      return Object.keys(clean).length ? [[id, clean]] : [];
    });
    return entries.length ? Object.fromEntries(entries) : null;
  }

  // Fehlende oder ungültige Einträge fallen auf den Standard zurück (Migration alter Spielstände).
  function normalizeDefenseMap(map) {
    const source = map && typeof map === 'object' ? map : {};
    const pick = (row, allowed) => Object.fromEntries(DEFENSE_ROLES.map(role => {
      const value = source[row]?.[role];
      return [role, allowed.includes(value) ? value : DEFAULT_DEFENSE_MAP[row][role]];
    }));
    const result = { back: pick('back', BACK_POSITIONS), front: pick('front', FRONT_POSITIONS) };
    const players = normalizePlayerExceptions(source.players);
    if (players) result.players = players;
    return result;
  }

  // Abwehrposition eines Spielers aus Rolle und Regelplatz 1–6.
  // Ohne Regelplatz ist die Reihe offen: nur der Libero (immer hinten) wird zugeordnet, sonst null.
  // playerId: Eine spielerbezogene Ausnahme (map.players) hat Vorrang vor der Rollenzuordnung (custom: true).
  function defensePositionFor(role, position = null, map = null, playerId = null) {
    const family = roleFamily(role);
    if (!family) return null;
    const normalized = normalizeDefenseMap(map);
    const known = Number.isInteger(position) && position >= 1 && position <= 6;
    if (!known && family !== 'L') return null;
    const row = family === 'L' || [1, 5, 6].includes(position) ? 'back' : 'front';
    const custom = playerId != null ? normalized.players?.[playerId]?.[row] : null;
    if (custom) return { position: custom, assumed: false, custom: true };
    return { position: normalized[row][family], assumed: false };
  }

  // Wer steht wo? players = [{ id, role, position (Regelplatz 1–6) }] einer Mannschaft.
  // Liefert je Feldposition I–VI die zugeordneten Spieler und doppelt bzw. nicht belegte Positionen.
  function defenseAssignment(players, map = null) {
    const slots = Object.fromEntries(DEFENSE_POSITIONS.map(position => [position, []]));
    for (const player of players || []) {
      const defense = defensePositionFor(player?.role, player?.position ?? null, map, player?.id ?? null);
      if (defense) slots[defense.position].push({ ...player, custom: !!defense.custom });
    }
    const conflicts = DEFENSE_POSITIONS.filter(position => slots[position].length > 1);
    const empty = DEFENSE_POSITIONS.filter(position => !slots[position].length);
    return { slots, conflicts, empty };
  }

  // ---------- dev.13: Gegner schnell erfassen ----------
  // Schnelleingabe „8Z 26AA 20MB 14D 10AA 12MB L2“: Feldspieler in Aufschlagreihenfolge P1–P6, Liberos als L2 oder 2L.
  // Rollen-Kürzel: Z, D, AA, MB, L (auch Varianten wie S/ZU, DIA/OP, A/AU/OH, M/MI). Nur Nummer = Rolle unverändert.
  const ROLE_ALIASES = Object.freeze({ Z: 'Z', ZU: 'Z', S: 'Z', D: 'D', DIA: 'D', DI: 'D', OP: 'D', AA: 'AA', A: 'AA', AU: 'AA', OH: 'AA',
    MB: 'MB', M: 'MB', MI: 'MB', L: 'L', LI: 'L', '?': '?' });
  function parseLineupShortcut(text) {
    const players = [];
    const liberos = [];
    const errors = [];
    const seen = new Set();
    const tokens = String(text ?? '').trim().split(/[\s,;]+/).filter(Boolean);
    for (const raw of tokens) {
      const token = raw.replace(/^#/, '').toUpperCase();
      const libero = /^(?:L|LI)[-:]?#?(\d{1,3})$/.exec(token);
      const field = /^(\d{1,3})[-:/]?([A-Z?]*)$/.exec(token);
      let number = null;
      let role = null;
      if (libero) { number = libero[1]; role = 'L'; }
      else if (field) {
        number = field[1];
        role = field[2] ? ROLE_ALIASES[field[2]] || null : '';
        if (role === null) { errors.push(`Rolle in „${raw}“ unbekannt`); continue; }
      } else { errors.push(`„${raw}“ nicht erkannt`); continue; }
      number = String(Number(number));
      if (seen.has(number)) { errors.push(`#${number} doppelt`); continue; }
      seen.add(number);
      if (role === 'L') {
        if (liberos.length >= 2) { errors.push(`Höchstens zwei Liberos (#${number})`); continue; }
        liberos.push(number);
      } else {
        if (players.length >= 6) { errors.push(`Mehr als sechs Feldspieler (#${number})`); continue; }
        players.push({ number, role: role || null });
      }
    }
    return { players, liberos, errors };
  }

  // Gegner-Sechs nach offset Rotationen (Aufschlagwechseln) mit eingerechnetem Libero.
  // players = 6 Einträge P1–P6 { id, number, role }; libero = { id, number } oder null.
  // Der Libero ersetzt den MB hinten (P5/P6, P1 nur wenn liberoOnP1, also bei Annahme), sofern genau zwei MB auf dem Feld sind.
  function rotationAssignment(players, { offset = 0, libero = null, map = null, liberoOnP1 = true } = {}) {
    const six = Array.from({ length: 6 }, (_, index) => players?.[index] || {});
    const steps = ((Number(offset) || 0) % 6 + 6) % 6;
    const positions = [1, 2, 3, 4, 5, 6].map(position => ({ position, player: { ...six[(position - 1 + steps) % 6] } }));
    let replaced = null;
    const middles = positions.filter(entry => roleFamily(entry.player.role) === 'MB');
    if (libero && (libero.id || libero.number) && middles.length === 2) {
      const back = middles.find(entry => [5, 6].includes(entry.position) || (entry.position === 1 && liberoOnP1));
      if (back) {
        replaced = { position: back.position, player: back.player };
        back.player = { id: libero.id || null, number: libero.number || '', role: 'L', libero: true, replaces: back.player };
      }
    }
    const list = positions.map(entry => ({ ...entry.player, position: entry.position }));
    return { positions, replaced, assignment: defenseAssignment(list, map) };
  }

  // Regelplatz alter Kontakte aus der Startsechs: Die Rolle bleibt beim Wechsel am Platz (Z, D, AA1, AA2, MB1, MB2).
  // start = { lineup: [6 IDs P1–P6], rotation: App-Rotation bei Satzbeginn, roles: { id: Rolle } }.
  // Libero: Platz des MB, der in den Rallye-Rollen fehlt. Nicht eindeutig → null.
  function rulePositionFromStart(start, role, rotation, evvRoles = {}) {
    if (!start || !Array.isArray(start.lineup) || start.lineup.length !== 6 || !start.roles) return null;
    if (!Number.isInteger(start.rotation) || !Number.isInteger(rotation) || rotation < 1 || rotation > 6) return null;
    const slots = new Map();
    start.lineup.forEach((id, index) => { const startRole = start.roles[id]; if (startRole) slots.set(startRole, index); });
    if (slots.size !== 6) return null;
    let slot = slots.get(role);
    if (roleFamily(role) === 'L') {
      const present = new Set(Object.values(evvRoles || {}));
      const replaced = [...slots.keys()].filter(name => roleFamily(name) === 'MB' && !present.has(name));
      slot = replaced.length === 1 ? slots.get(replaced[0]) : undefined;
    }
    if (!Number.isInteger(slot)) return null;
    const steps = (rotation - start.rotation + 6) % 6;
    return (slot + 6 - steps) % 6 + 1;
  }

  // Rasterzone 1–9 → Feldposition des abwehrenden Teams.
  // Das 9er-Raster der App ist mit dem Netz oben gezeichnet (1–3 netznah, 7–9 grundliniennah).
  // So gezeichnet blickt man von hinter der Grundlinie des abwehrenden Teams zum Netz:
  // links im Raster = links für das abwehrende Team. Vorderreihe 1/2/3 → IV/III/II,
  // Mitte und Hinterfeld 4/5/6 und 7/8/9 → V/VI/I (Zuständigkeit der Hinterfeldabwehr).
  // Zone 5 (Feldmitte) liegt zwischen den Positionen; sie wird VI zugeordnet (Naht zu V und I möglich).
  const ZONE_TO_POSITION = Object.freeze({ 1: 'IV', 2: 'III', 3: 'II', 4: 'V', 5: 'VI', 6: 'I', 7: 'V', 8: 'VI', 9: 'I' });
  function zoneToDefensePosition(zone) {
    return ZONE_TO_POSITION[zone] || null;
  }

  // EVV-Abwehr und -Annahme nach Feldposition, Spieler, Qualität und gegnerischem Angriffsweg.
  // starts = { [Satz]: { lineup, rotation, roles } } für alte Kontakte ohne gespeicherten Regelplatz.
  function defenseByPosition(rallies, { set = null, minSample = SMALL_SAMPLE, starts = {} } = {}) {
    const sample = set == null ? rallies : rallies.filter(rally => rally.set === set);
    const minimum = Number.isInteger(minSample) && minSample > 0 ? minSample : SMALL_SAMPLE;
    const small = total => total > 0 && total < minimum;
    const contacts = [];
    for (const rally of sample) {
      const chain = rally.chain || [];
      const map = rally.defenseMap?.EVV || null;
      let route = null;
      chain.forEach((contact, index) => {
        if (contact.side === 'Gegner' && contact.type === 'Attack') route = ['IV', 'III', 'II', 'PIPE', 'I'].includes(contact.route) ? contact.route : 'offen';
        if (contact.side === 'Gegner' && contact.type !== 'Attack' && contact.type !== 'AttackResult') route = null;
        if (contact.side !== 'EVV' || !['Reception', 'Defense'].includes(contact.type)) return;
        // Eigene Absicherung nach Blockberührung ist kein Abwehrkontakt gegen einen Gegnerangriff.
        const previous = chain[index - 1];
        if (contact.type === 'Defense' && ((previous?.side === 'Gegner' && previous.type === 'Block') || previous?.type === 'BlockTouch' ||
          (previous?.side === 'EVV' && previous.type === 'Attack' && previous.result === 'BLOCK_TOUCH'))) return;
        const id = contact.playerId || contact.player || null;
        const role = (typeof contact.role === 'string' && contact.role !== '?' ? contact.role : null) || rally.evvRoles?.[id] || null;
        const storedPosition = Number.isInteger(contact.position) && contact.position >= 1 && contact.position <= 6 ? contact.position : null;
        const derivedPosition = storedPosition ? null : rulePositionFromStart(starts?.[rally.set], role, rally.rotation, rally.evvRoles);
        const position = storedPosition || derivedPosition;
        const stored = DEFENSE_POSITIONS.includes(contact.defensePosition) ? { position: contact.defensePosition, assumed: false } : null;
        // Hilfsregel ohne Startsechs: Steht ein Libero auf dem Feld, hat er den hinteren MB ersetzt; der MB steht vorne (III).
        const libero = Object.values(rally.evvRoles || {}).includes('L');
        const middleFront = !stored && !position && roleFamily(role) === 'MB' && libero
          ? { position: normalizeDefenseMap(map).front.MB, assumed: true } : null;
        const fromRole = stored || middleFront || defensePositionFor(role, position, map, id);
        const derived = fromRole && !stored && derivedPosition ? { ...fromRole, assumed: true } : fromRole;
        const reception = contact.type === 'Reception';
        const quality = (reception ? receptionQualities : defenseQualities).includes(contact.quality) ? contact.quality : null;
        contacts.push({
          type: contact.type, player: id, role: roleFamily(role), rulePosition: position,
          defensePosition: derived?.position || null, assumed: !!derived?.assumed, quality,
          good: reception ? ['A3', 'A2'].includes(quality) : ['D3', 'D2'].includes(quality),
          route: reception ? null : route || 'offen', rotation: rally.rotation ?? null,
          won: ['EVV', 'Gegner'].includes(rally.winner) ? rally.winner === 'EVV' : null, set: rally.set, index,
        });
        if (!reception) route = null;
      });
    }
    const stats = list => {
      const rated = list.filter(row => row.quality);
      const decided = list.filter(row => typeof row.won === 'boolean');
      const counts = Object.fromEntries([...defenseQualities, ...receptionQualities].map(q => [q, list.filter(row => row.quality === q).length]));
      return { count: list.length, rated: rated.length, good: rated.filter(row => row.good).length, won: decided.filter(row => row.won).length,
        decided: decided.length, qualities: counts, smallSample: small(rated.length) };
    };
    const group = (list, keyFor) => {
      const groups = new Map();
      for (const row of list) {
        const key = keyFor(row);
        if (key == null) continue;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
      }
      return groups;
    };
    const build = type => {
      const list = contacts.filter(row => row.type === type);
      const positions = DEFENSE_POSITIONS.map(position => {
        const rows = list.filter(row => row.defensePosition === position);
        return {
          position, ...stats(rows), assumed: rows.filter(row => row.assumed).length,
          players: [...group(rows, row => row.player)].map(([player, entries]) => ({ player, role: entries.at(-1).role, ...stats(entries) }))
            .sort((a, b) => b.count - a.count),
          routes: [...group(rows, row => row.route)].map(([route, entries]) => ({ route, ...stats(entries) })).sort((a, b) => b.count - a.count),
        };
      }).filter(row => row.count);
      return { ...stats(list), positions, unknownPosition: list.filter(row => !row.defensePosition).length,
        assumed: list.filter(row => row.assumed).length };
    };
    const defense = build('Defense');
    // Schwächste Abwehrposition: niedrigster Anteil D3/D2 ab drei bewerteten Kontakten.
    const weakest = defense.positions.filter(row => row.rated >= 3)
      .sort((a, b) => a.good / a.rated - b.good / b.rated || b.rated - a.rated)[0] || null;
    // Je EVV-Rotation: wer stand bei Abwehr und Annahme auf welcher Position?
    const rotations = [1, 2, 3, 4, 5, 6].map(rotation => {
      const rows = contacts.filter(row => row.rotation === rotation && row.defensePosition);
      return { rotation, positions: DEFENSE_POSITIONS.map(position => ({ position,
        players: [...new Set(rows.filter(row => row.defensePosition === position).map(row => row.player).filter(Boolean))] }))
        .filter(row => row.players.length) };
    });
    return { set, minSample: minimum, defense, reception: build('Reception'), weakest, rotations };
  }

  // Unser Angriff: Ergebnis je Angreifer, Weg, Annahmequalität und Platzierung auf der Gegnerseite.
  // Gehaltener Angriff (CONTINUE/BLOCK_TOUCH) + Gegnerabwehr D3/D2 = „zu einfach“, D1/D0 = „Druck“.
  // targetZone = Zielzone im 9er-Raster (Standard 5 = Mitte des Gegnerfelds), im Matchplan einstellbar.
  // Einzelne EVV-Angriffe mit Weg, Herkunft, Ergebnis und Rasterzone (gemeinsam für attackPlacement und Soll/Ist).
  function placementRows(sample) {
    const rows = [];
    for (const rally of sample) {
      const chain = rally.chain || [];
      const map = rally.defenseMap?.Gegner || null;
      const lastAttack = chain.findLastIndex(contact => contact.side === 'EVV' && contact.type === 'Attack');
      let quality = null;
      let afterDefense = false;
      chain.forEach((contact, index) => {
        if (contact.side === 'EVV' && contact.type === 'Reception') { quality = receptionQualities.includes(contact.quality) ? contact.quality : null; afterDefense = false; }
        if (contact.side === 'EVV' && contact.type === 'Defense') { quality = null; afterDefense = true; }
        if (contact.side === 'Gegner' && ['FreeBall', 'SecondBall'].includes(contact.type)) { quality = null; afterDefense = false; }
        if (contact.side !== 'EVV' || contact.type !== 'Attack') return;
        const source = afterDefense ? 'K3' : quality || 'offen';
        quality = null; afterDefense = false;
        const result = contact.result;
        if (!attackResults.has(result)) return;
        const next = chain.slice(index + 1);
        // Gegnerabwehr nur bis zum nächsten eigenen Kontakt (außer AttackResult) suchen:
        // nach Blockberührung mit eigener Absicherung gehört eine spätere Gegnerabwehr zum späteren Angriff.
        const until = next.findIndex(item => item.side === 'EVV' && item.type !== 'AttackResult');
        const opponentDefense = ['CONTINUE', 'BLOCK_TOUCH'].includes(result)
          ? (until < 0 ? next : next.slice(0, until)).find(item => item.side === 'Gegner' && item.type === 'Defense') : null;
        const defenseQuality = defenseQualities.includes(opponentDefense?.quality) ? opponentDefense.quality : null;
        const zoneValue = contact.placementZone ?? (index === lastAttack && pointResults.has(result) && rally.winner === 'EVV' ? rally.targetZone : null);
        const zone = Number.isInteger(zoneValue) && zoneValue >= 1 && zoneValue <= 9 ? zoneValue : null;
        // Ohne gespeicherte Position und Zone: zuständige Position aus Regelplatz, Rolle und spielerbezogener Ausnahme.
        const opponentPosition = Number.isInteger(opponentDefense?.position) ? opponentDefense.position : null;
        const fromPlayer = opponentDefense && opponentPosition
          ? defensePositionFor(opponentDefense.role, opponentPosition, map, opponentDefense.playerId || null)?.position || null : null;
        const target = DEFENSE_POSITIONS.includes(opponentDefense?.defensePosition) ? opponentDefense.defensePosition : zoneToDefensePosition(zone) || fromPlayer;
        const outcome = result === 'KILL' ? 'kill' : result === 'BLOCK_OUT' ? 'blockOut' : result === 'ERROR' ? 'error' : result === 'BLOCKED' ? 'blocked'
          : defenseQuality ? (['D3', 'D2'].includes(defenseQuality) ? 'easy' : 'pressure') : 'open';
        const opponentRole = roleFamily(opponentDefense?.role);
        rows.push({
          player: contact.playerId || contact.player || null, route: ['IV', 'III', 'II', 'PIPE', 'I'].includes(contact.route) ? contact.route : 'offen',
          source, outcome, zone, target, set: rally.set,
          opponent: opponentDefense?.player || opponentDefense?.playerId ? { playerId: opponentDefense.playerId || null, player: opponentDefense.player || null, role: opponentRole } : null,
          opponentRole: opponentRole || null, map,
        });
      });
    }
    return rows;
  }

  function attackPlacement(rallies, { set = null, minSample = SMALL_SAMPLE, targetZone = 5 } = {}) {
    const goal = Number.isInteger(targetZone) && targetZone >= 1 && targetZone <= 9 ? targetZone : 5;
    const sample = set == null ? rallies : rallies.filter(rally => rally.set === set);
    const minimum = Number.isInteger(minSample) && minSample > 0 ? minSample : SMALL_SAMPLE;
    const small = total => total > 0 && total < minimum;
    const rows = placementRows(sample);
    const outcomes = ['kill', 'blockOut', 'pressure', 'easy', 'error', 'blocked', 'open'];
    const stats = list => ({
      total: list.length, ...Object.fromEntries(outcomes.map(name => [name, list.filter(row => row.outcome === name).length])),
      held: list.filter(row => ['pressure', 'easy'].includes(row.outcome)).length,
      placed: list.filter(row => row.target).length, smallSample: small(list.length),
    });
    const group = (list, keyFor, order) => {
      const groups = new Map();
      for (const row of list) {
        const key = keyFor(row);
        if (key == null) continue;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
      }
      const entries = [...groups].map(([key, entries]) => ({ key, ...stats(entries) }));
      return order ? entries.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key)) : entries.sort((a, b) => b.total - a.total);
    };
    const placed = rows.filter(row => row.target);
    const killZones = group(rows.filter(row => ['kill', 'blockOut'].includes(row.outcome) && row.zone), row => row.route)
      .map(entry => ({ route: entry.key, total: entry.total,
        zones: [...group(rows.filter(row => row.route === entry.key && ['kill', 'blockOut'].includes(row.outcome) && row.zone), row => row.zone)]
          .map(zone => ({ zone: zone.key, position: zoneToDefensePosition(zone.key), count: zone.total })).sort((a, b) => b.count - a.count) }));
    return {
      set, minSample: minimum, ...stats(rows),
      players: group(rows, row => row.player).map(entry => ({ ...entry,
        routes: group(rows.filter(row => row.player === entry.key), row => row.route) })),
      routes: group(rows, row => row.route, ['IV', 'III', 'II', 'PIPE', 'I', 'offen']),
      sources: group(rows, row => row.source, ['A3', 'A2', 'A1', 'A0', 'K3', 'offen']),
      positions: group(placed, row => row.target, DEFENSE_POSITIONS),
      opponents: group(rows.filter(row => row.opponent), row => row.opponent.player || row.opponent.playerId),
      opponentRoles: group(rows.filter(row => row.opponentRole), row => row.opponentRole),
      zones: group(rows.filter(row => row.zone), row => row.zone, [1, 2, 3, 4, 5, 6, 7, 8, 9])
        .map(entry => ({ ...entry, position: zoneToDefensePosition(entry.key) })),
      target: (() => {
        const withZone = rows.filter(row => row.zone);
        const hit = withZone.filter(row => row.zone === goal);
        return { zone: goal, position: zoneToDefensePosition(goal), ...stats(hit), count: hit.length, total: withZone.length };
      })(),
      killZones,
    };
  }

  // ---------------------------------------------------------------------------
  // dev.13: Soll/Ist für die Plan-Vorgaben des Matchplans.
  // resolve({ opponentRotation, serverId }) liefert das geplante Ziel { receiver, zone, kind } oder null
  // (siehe EVV_MATCHPLAN.resolveServePlan). numberOf(playerId) ergänzt fehlende Nummern aus der Gegnerliste.
  function planBucket() {
    return {
      serves: 0, planned: 0, hit: 0, miss: 0, unknown: 0, errors: 0,
      receiver: { planned: 0, hit: 0, known: 0 }, zone: { planned: 0, hit: 0, known: 0 }, kind: { planned: 0, hit: 0, known: 0 },
      hitResult: { rated: 0, pressure: 0, aces: 0, breakpoints: 0, decided: 0 },
      missResult: { rated: 0, pressure: 0, aces: 0, breakpoints: 0, decided: 0 },
    };
  }
  function addResult(result, row) {
    if (row.result !== 'ERROR' && (row.quality || row.result === 'ACE')) {
      result.rated++;
      if (row.pressure) result.pressure++;
    }
    if (row.result === 'ACE') result.aces++;
    if (typeof row.breakpoint === 'boolean') { result.decided++; if (row.breakpoint) result.breakpoints++; }
  }
  // Trifft der Aufschlag den geplanten Annahmespieler? true/false, null = nicht feststellbar.
  function receiverHit(row, receiver, numberOf) {
    if (!receiver || !['IN', 'ACE'].includes(row.result)) return null;
    if (receiver.number) {
      const number = row.receiverNumber || (row.receiverId ? numberOf?.(row.receiverId) : null) || null;
      return number ? String(number) === receiver.number : null;
    }
    return row.receiverPosition ? row.receiverPosition === receiver.position : null;
  }
  function servePlanCompliance(rallies, { set = null, resolve, numberOf, minSample = SMALL_SAMPLE } = {}) {
    const sample = set == null ? rallies : rallies.filter(rally => rally.set === set);
    const minimum = Number.isInteger(minSample) && minSample > 0 ? minSample : SMALL_SAMPLE;
    const total = planBucket();
    const rotations = [1, 2, 3, 4, 5, 6].map(rotation => ({ rotation, ...planBucket() }));
    const servers = new Map();
    let unplanned = 0;
    const serveRows = evvServeRows(sample);
    for (const row of serveRows) {
      const plan = typeof resolve === 'function' ? resolve({ opponentRotation: row.opponentRotation, serverId: row.playerId }) : null;
      const buckets = [total, row.opponentRotation ? rotations[row.opponentRotation - 1] : null];
      if (row.playerId) {
        if (!servers.has(row.playerId)) servers.set(row.playerId, { playerId: row.playerId, ...planBucket() });
        buckets.push(servers.get(row.playerId));
      }
      const targeted = Boolean(plan && (plan.receiver || plan.zone));
      if (!targeted) unplanned++;
      const receiver = targeted && plan.receiver ? receiverHit(row, plan.receiver, numberOf) : null;
      const zone = targeted && plan.zone && row.result !== 'ERROR' && row.serveTargetZone ? row.serveTargetZone === plan.zone : null;
      const kind = plan?.kind && row.serveKind ? row.serveKind === plan.kind : null;
      // Gesamttreffer: Annahmespieler, wenn geplant und feststellbar, sonst Zone.
      const overall = !targeted || row.result === 'ERROR' ? null : plan.receiver && receiver !== null ? receiver : plan.zone ? zone : receiver;
      for (const bucket of buckets.filter(Boolean)) {
        bucket.serves++;
        if (plan?.kind) { bucket.kind.planned++; if (kind !== null) { bucket.kind.known++; if (kind) bucket.kind.hit++; } }
        if (!targeted) continue;
        bucket.planned++;
        if (plan.receiver) { bucket.receiver.planned++; if (receiver !== null) { bucket.receiver.known++; if (receiver) bucket.receiver.hit++; } }
        if (plan.zone) { bucket.zone.planned++; if (zone !== null) { bucket.zone.known++; if (zone) bucket.zone.hit++; } }
        if (row.result === 'ERROR') { bucket.errors++; continue; }
        if (overall === true) { bucket.hit++; addResult(bucket.hitResult, row); }
        else if (overall === false) { bucket.miss++; addResult(bucket.missResult, row); }
        else bucket.unknown++;
      }
    }
    return {
      set, minSample: minimum, ...total, unplanned,
      unknownRotation: serveRows.filter(row => !row.opponentRotation).length,
      rotations, servers: [...servers.values()].sort((a, b) => b.serves - a.serves),
    };
  }

  // Wie nimmt ein (geplantes) Ziel an? Für den Hinweis „Plan prüfen“ im Spiel.
  // Ziel mit Annahmespieler: alle Aufschläge auf diesen Spieler; sonst alle Aufschläge in die Zone.
  function serveTargetStats(rallies, target, { set = null, numberOf, minSample = SMALL_SAMPLE } = {}) {
    if (!target || (!target.receiver && !target.zone)) return null;
    const sample = set == null ? rallies : rallies.filter(rally => rally.set === set);
    const minimum = Number.isInteger(minSample) && minSample > 0 ? minSample : SMALL_SAMPLE;
    const rows = evvServeRows(sample).filter(row => target.receiver ? receiverHit(row, target.receiver, numberOf) === true
      : row.result !== 'ERROR' && row.serveTargetZone === target.zone);
    const rated = rows.filter(row => row.quality || row.result === 'ACE');
    const perfect = rated.filter(row => row.perfect).length;
    const pressure = rated.filter(row => row.pressure).length;
    // „Plan prüfen“: ab Mindeststichprobe mindestens die Hälfte A3 und höchstens jeder fünfte Aufschlag mit Druck.
    const check = rated.length >= minimum && perfect * 2 >= rated.length && pressure * 5 <= rated.length;
    return { by: target.receiver ? 'receiver' : 'zone', count: rows.length, rated: rated.length, perfect, pressure, minSample: minimum,
      smallSample: rated.length < minimum, check };
  }

  const PLAN_ROUTE_ORDER = ['IV', 'III', 'II', 'I', 'PIPE'];
  // Angriffe in die geplante Zielzone (je Weg eigene Zone möglich, sonst allgemeine Zielzone).
  function attackPlanCompliance(rallies, { set = null, targetZone = 5, routeZones = {}, minSample = SMALL_SAMPLE } = {}) {
    const sample = set == null ? rallies : rallies.filter(rally => rally.set === set);
    const minimum = Number.isInteger(minSample) && minSample > 0 ? minSample : SMALL_SAMPLE;
    const fallback = Number.isInteger(targetZone) && targetZone >= 1 && targetZone <= 9 ? targetZone : 5;
    const zoneFor = route => {
      const zone = routeZones?.[route];
      return Number.isInteger(zone) && zone >= 1 && zone <= 9 ? zone : fallback;
    };
    const bucket = () => ({ total: 0, withZone: 0, hit: 0, kill: 0, pressure: 0, easy: 0, missKill: 0 });
    const add = (target, row, planned) => {
      target.total++;
      if (!row.zone) return;
      target.withZone++;
      const killed = ['kill', 'blockOut'].includes(row.outcome);
      if (row.zone === planned) {
        target.hit++;
        if (killed) target.kill++;
        if (row.outcome === 'pressure') target.pressure++;
        if (row.outcome === 'easy') target.easy++;
      } else if (killed) target.missKill++;
    };
    const total = bucket();
    const routes = [...PLAN_ROUTE_ORDER, 'offen'].map(route => ({ route, zone: route === 'offen' ? fallback : zoneFor(route),
      planned: route !== 'offen' && Number.isInteger(routeZones?.[route]), ...bucket() }));
    for (const row of placementRows(sample)) {
      const planned = row.route === 'offen' ? fallback : zoneFor(row.route);
      add(total, row, planned);
      add(routes.find(entry => entry.route === row.route), row, planned);
    }
    return { set, minSample: minimum, targetZone: fallback, ...total, missingZone: total.total - total.withZone,
      routes: routes.filter(entry => entry.total || entry.planned) };
  }
  // ---------- dev.14a: Aufstellungskarte · Rollen aus der Zuspielerposition ----------
  // Rotationsreihenfolge = Aufschlagreihenfolge P1 → P2 → … → P6. Im 5-1 folgt dem Zuspieler der Außen,
  // dem Außen die Mitte, dann der Diagonal (gegenüber dem Zuspieler), wieder Außen und Mitte.
  // Im 4-2 stehen zwei Zuspieler gegenüber, dazwischen je Außen und Mitte.
  const ROLE_ORDERS = Object.freeze({ '5-1': Object.freeze(['Z', 'AA', 'MB', 'D', 'AA', 'MB']), '4-2': Object.freeze(['Z', 'AA', 'MB', 'Z', 'AA', 'MB']) });
  // setterPosition: Regelplatz 1–6 des (eines) Zuspielers. Liefert die Rollen für P1–P6 (Index 0 = P1) oder null.
  function rolesFromSetter(setterPosition, system = '5-1') {
    const order = ROLE_ORDERS[system];
    if (!order || !Number.isInteger(setterPosition) || setterPosition < 1 || setterPosition > 6) return null;
    return [0, 1, 2, 3, 4, 5].map(index => order[(index - (setterPosition - 1) + 6) % 6]);
  }
  // Erkennt System und Zuspielerposition aus vorhandenen Rollen (P1–P6), sonst null.
  function setterFromRoles(roles) {
    const list = Array.isArray(roles) ? roles.slice(0, 6) : [];
    const setters = list.flatMap((role, index) => role === 'Z' ? [index + 1] : []);
    if (setters.length === 1) return { position: setters[0], system: '5-1', derived: list.every((role, index) => role === rolesFromSetter(setters[0], '5-1')[index]) };
    if (setters.length === 2 && setters[1] - setters[0] === 3) return { position: setters[0], system: '4-2', derived: list.every((role, index) => role === rolesFromSetter(setters[0], '4-2')[index]) };
    return null;
  }
  const api = Object.freeze({ SMALL_SAMPLE, evvAttackSituations, servePlanCompliance, serveTargetStats, attackPlanCompliance, summarize, setterStats, opponentAttacks, opponentAttackLeader, serveAttempts, receptionAttempts, blockStats, trainingSummary, servePlan, receivePlan, setComparison, errorPointSide, killZones,
    DEFENSE_POSITIONS, DEFAULT_DEFENSE_MAP, roleFamily, rulePositionFromStart, normalizeDefenseMap, normalizePlayerExceptions, defensePositionFor, defenseAssignment, parseLineupShortcut, rotationAssignment, zoneToDefensePosition, defenseByPosition, attackPlacement,
    ROLE_ORDERS, rolesFromSetter, setterFromRoles });
  if (typeof module !== 'undefined') module.exports = api;
  else root.EVV_SCOUTING = api;
})(globalThis);
