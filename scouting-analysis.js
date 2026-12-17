(function (root) {
  'use strict';

  const targets = ['IV', 'III', 'II', 'Hinterfeld'];
  const qualities = { A3: 'A+', A2: 'A~', A1: 'A−' };
  const receptionQualities = ['A0', ...Object.keys(qualities)];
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
    const chain = rally.chain || [];
    let reception = null;
    let afterDefense = false;
    let opponentAttack = false;
    let currentSet = null;
    let currentChance = null;
    for (const contact of chain) {
      if (contact.side === 'Gegner') {
        reception = null;
        afterDefense = false;
        opponentAttack = contact.type === 'Attack' || (contact.type === 'AttackResult' && contact.result === 'DEFENDED');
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
        continue;
      }
      if (contact.type === 'Defense') {
        reception = null;
        afterDefense = opponentAttack;
        opponentAttack = false;
        currentSet = null;
        continue;
      }
      if (contact.type === 'Set') {
        const target = targetFor(contact.target);
        currentSet = target ? { setter: contact.player || null, target, phase, afterDefense, quality: reception, result: null } : null;
        if (currentSet) sets.push(currentSet);
        reception = null;
        afterDefense = false;
        continue;
      }
      if (contact.type === 'Attack') {
        const result = attackResults.has(contact.result) ? contact.result : null;
        if (result) attacks.push(result);
        if (result && (afterDefense || currentSet?.afterDefense)) counterAttacks.push(result);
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
      currentSet = null;
      currentChance = null;
    }
    if (!chain.some(contact => contact.side === 'EVV' && contact.type === 'Attack') &&
        rally.event === 'Attack' && rally.attacker && attackResults.has(rally.result)) attacks.push(rally.result);
    const winner = ['EVV', 'Gegner'].includes(rally.winner) ? rally.winner : null;
    return { phase, sets, attacks, counterAttacks, chances, winner };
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
      const opponent = (rally.chain || []).filter(contact => contact.side === 'Gegner');
      const attempts = opponent.filter(contact => contact.type === 'Attack' && recorded(contact.result));
      if (!attempts.length) {
        attempts.push(...opponent.filter(contact => contact.type === 'AttackResult' && contact.result === 'DEFENDED'));
        if (rally.event === 'OpponentAttack' && recorded(rally.result)) {
          attempts.push({ result: rally.result, setTarget: opponent.findLast(contact => contact.type === 'Set')?.target, targetZone: rally.targetZone });
        }
      }
      return attempts.map(contact => ({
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
      }));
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
      if (block.result === 'TOUCH' && next?.type === 'Defense' && next.side === block.side &&
          ['D0', 'D1', 'D2', 'D3'].includes(next.quality) && next.result !== 'DIRECT_ERROR') {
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

  const api = Object.freeze({ summarize, setterStats, opponentAttacks, opponentAttackLeader, serveAttempts, receptionAttempts, blockStats });
  if (typeof module !== 'undefined') module.exports = api;
  else root.EVV_SCOUTING = api;
})(globalThis);
