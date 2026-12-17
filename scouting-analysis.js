(function (root) {
  'use strict';

  const targets = ['IV', 'III', 'II', 'Hinterfeld'];
  const qualities = { A3: 'A+', A2: 'A~', A1: 'A−' };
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
          attempts.push({ result: rally.result, route: opponent.findLast(contact => contact.type === 'Set')?.target });
        }
      }
      return attempts.map(contact => ({
        playerId: contact.playerId || null,
        player: contact.player || contact.attacker || null,
        route: ['IV', 'III', 'II', 'PIPE', 'I'].includes(contact.route) ? contact.route : 'Unbekannt',
        set: rally.set,
        rotation: contact.rotation ?? rally.opponentRotation,
        point: pointResults.has(contact.result),
        error: contact.result === 'ERROR',
        blocked: ['BLOCK', 'BLOCKED'].includes(contact.result),
      }));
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
    const own = new Map(), away = { points: 0, touches: 0, tooled: 0 };
    for (const rally of rallies) {
      const chain = rally.chain || [];
      const blocks = chain.filter(contact => contact.side === 'EVV' && contact.type === 'Block');
      if (!blocks.length && rally.blocker && rally.result === 'BLOCK') blocks.push({ player: rally.blocker, result: 'BLOCK' });
      for (const block of blocks) {
        if (!['BLOCK', 'TOUCH', 'TOOLED'].includes(block.result)) continue;
        const key = block.player || '';
        if (!own.has(key)) own.set(key, { player: key, points: 0, touches: 0, tooled: 0 });
        const row = own.get(key);
        if (block.result === 'BLOCK') row.points++;
        if (block.result === 'TOUCH') row.touches++;
        if (block.result === 'TOOLED') row.tooled++;
      }
      const attacks = chain.filter(contact => contact.side === 'EVV' && contact.type === 'Attack');
      if (!attacks.length && rally.event === 'Attack') attacks.push({ result: rally.result });
      for (const attack of attacks) {
        if (attack.result === 'BLOCKED') away.points++;
        if (attack.result === 'BLOCK_TOUCH') away.touches++;
        if (attack.result === 'BLOCK_OUT') away.tooled++;
      }
    }
    return { own: [...own.values()], away };
  }

  const api = Object.freeze({ summarize, setterStats, opponentAttacks, opponentAttackLeader, blockStats });
  if (typeof module !== 'undefined') module.exports = api;
  else root.EVV_SCOUTING = api;
})(globalThis);
