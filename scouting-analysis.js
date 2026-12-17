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
    const chain = rally.chain || [];
    let reception = null;
    let currentSet = null;
    let currentChance = null;
    for (const contact of chain) {
      if (contact.side === 'Gegner') {
        reception = null;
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
        continue;
      }
      if (contact.type === 'Defense') {
        reception = null;
        currentSet = null;
        continue;
      }
      if (contact.type === 'Set') {
        const target = targetFor(contact.target);
        currentSet = target ? { setter: contact.player || null, target, phase, quality: reception, result: null } : null;
        if (currentSet) sets.push(currentSet);
        reception = null;
        continue;
      }
      if (contact.type === 'Attack') {
        const result = attackResults.has(contact.result) ? contact.result : null;
        if (result) attacks.push(result);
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
      currentSet = null;
      currentChance = null;
    }
    if (!chain.some(contact => contact.side === 'EVV' && contact.type === 'Attack') &&
        rally.event === 'Attack' && rally.attacker && attackResults.has(rally.result)) attacks.push(rally.result);
    const winner = ['EVV', 'Gegner'].includes(rally.winner) ? rally.winner : null;
    return { phase, sets, attacks, chances, winner };
  }

  function summarize(rallies) {
    const observations = rallies.map(readRally);
    const sets = observations.flatMap(row => row.sets);
    const attacks = observations.flatMap(row => row.attacks);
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
      freeBallOrganized: ratio(chances.filter(chance => chance.organized).length, chances.length),
      freeBallKill: ratio(chances.filter(chance => chance.direct).length, chances.length),
      freeBallLater: ratio(chances.filter(chance => chance.won && !chance.direct).length, chances.length),
      freeBallPoint: ratio(chances.filter(chance => chance.won).length, chances.length),
      sets,
    };
  }

  function setterStats(sets, { setter, phase } = {}) {
    const filtered = sets.filter(set => (!phase || set.phase === phase) && (setter === undefined || set.setter === setter));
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

  const api = Object.freeze({ summarize, setterStats });
  if (typeof module !== 'undefined') module.exports = api;
  else root.EVV_SCOUTING = api;
})(globalThis);
