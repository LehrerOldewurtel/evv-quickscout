(function (root) {
  'use strict';

  const positions = [1, 2, 3, 4, 5, 6];
  const front = [4, 3, 2];
  const back = [5, 6, 1];
  const lanes = { 1: 2, 2: 2, 3: 1, 4: 0, 5: 0, 6: 1 };
  const runners = ['I', 'II', 'III', 'IV', 'V', 'VI'];
  const setTarget = { x: 0.63, y: 0.11 };
  const positionMap = factory => Object.fromEntries(positions.map(p => [p, factory(p)]));
  const point = (x, y) => ({ x, y });

  function validateOverlap(layout) {
    const coordinates = positions.map(p => layout?.[p]);
    if (coordinates.some(p => !p || [p.x, p.y].some(v => !Number.isFinite(v) || v < 0 || v > 1))) {
      return ['Sechs Feldpositionen mit Koordinaten innerhalb des Feldes erforderlich.'];
    }
    const errors = [];
    for (const [left, middle, right] of [front, back]) {
      if (!(layout[left].x < layout[middle].x && layout[middle].x < layout[right].x)) {
        errors.push(`Links/rechts prüfen: P${left}, P${middle}, P${right}.`);
      }
    }
    for (let lane = 0; lane < back.length; lane++) {
      if (layout[front[lane]].y >= layout[back[lane]].y) {
        errors.push(`Vorne/hinten prüfen: P${front[lane]} und P${back[lane]}.`);
      }
    }
    return errors;
  }

  function k1(roles, liberoPosition) {
    const setters = positions.filter(p => roles?.[p] === 'Z');
    if (setters.length !== 1) return null;
    const [setter] = setters;
    const roleAt = p => p === liberoPosition && back.includes(p) ? 'L' : roles[p] || '?';
    const outside = positions.filter(p => /^AA/.test(roleAt(p)));
    const occupiedLanes = new Set(outside.map(p => lanes[p]));
    const legalLibero = back.find(p => roleAt(p) === 'L');
    const availableBack = back.filter(p => p !== setter && !outside.includes(p));
    const middle = availableBack.filter(p => /^MB/.test(roleAt(p)));
    const candidates = middle.length ? middle : availableBack;
    const third = legalLibero || candidates.find(p => !occupiedLanes.has(lanes[p])) || candidates[0];
    const receivers = [...outside.slice(0, 2)];
    if (third && !receivers.includes(third)) receivers.push(third);
    for (const p of [...back, ...front]) {
      if (receivers.length >= 2) break;
      if (p !== setter && !receivers.includes(p)) receivers.push(p);
    }
    const receiving = new Set(receivers);
    const preServe = positionMap(p => {
      const lane = lanes[p];
      const isBack = back.includes(p);
      const pairedFront = front[lane];
      const baselineX = [0.2, 0.5, 0.8][lane];
      if (!isBack) {
        if (p === setter) return point([0.3, 0.59, 0.72][lane], 0.19);
        if (receiving.has(p)) return point(baselineX, [0.51, 0.53, 0.51][lane]);
        return point(baselineX, 0.27);
      }
      if (p === setter) return point([0.27, 0.57, 0.72][lane], receiving.has(pairedFront) ? 0.62 : 0.42);
      if (receiving.has(p)) {
        const spread = receiving.has(pairedFront) ? [0.09, 0.43, 0.91][lane] : baselineX;
        return point(spread, receiving.has(pairedFront) ? 0.81 : 0.69);
      }
      return point(baselineX, receiving.has(pairedFront) ? 0.73 : 0.54);
    });
    const frontOutside = front.filter(p => /^AA/.test(roleAt(p)));
    const frontMiddles = front.filter(p => /^MB/.test(roleAt(p)));
    const postServe = positionMap(p => {
      const role = roleAt(p);
      if (p === setter) return { ...setTarget };
      if (back.includes(p)) return point([0.22, 0.49, 0.79][lanes[p]], role === 'L' ? 0.63 : 0.72);
      if (/^AA/.test(role)) return p === frontOutside[0] ? point(0.13, 0.37) : point(0.25, 0.33);
      if (/^MB/.test(role)) return p === frontMiddles[0] ? point(0.45, 0.31) : point(0.57, 0.34);
      if (role === 'D') return point(0.87, 0.35);
      return point([0.18, 0.46, 0.84][lanes[p]], 0.37);
    });
    const attackRoutes = front.filter(p => p !== setter && roleAt(p) !== 'L').map(p => ({
      position: p, from: postServe[p], to: point(postServe[p].x, 0.08),
    }));
    return {
      id: `LAEUFER_${runners[setter - 1]}`,
      setterPosition: setter,
      preServe, postServe, receivers,
      setterRun: [preServe[setter], postServe[setter]],
      attackRoutes,
    };
  }

  const k2Patterns = {
    IV: { block: [2, 3], nearCover: [4], positions: [[0.83, 0.74], [0.86, 0.1], [0.7, 0.1], [0.42, 0.34], [0.25, 0.68], [0.57, 0.87]] },
    II: { block: [3, 4], nearCover: [2], positions: [[0.75, 0.68], [0.58, 0.34], [0.3, 0.1], [0.14, 0.1], [0.17, 0.74], [0.43, 0.87]] },
    III: { block: [3], nearCover: [2, 4], positions: [[0.81, 0.69], [0.69, 0.34], [0.5, 0.1], [0.31, 0.34], [0.19, 0.69], [0.5, 0.86]] },
    I: { block: [3, 4], nearCover: [2], positions: [[0.78, 0.72], [0.58, 0.35], [0.44, 0.12], [0.28, 0.12], [0.22, 0.69], [0.49, 0.89]] },
  };

  function k2(lane) {
    if (!Object.hasOwn(k2Patterns, lane)) return null;
    const pattern = k2Patterns[lane];
    return {
      positions: positionMap(p => point(...pattern.positions[p - 1])),
      block: [...pattern.block],
      nearCover: [...pattern.nearCover],
      deepDefense: [...back],
    };
  }

  const api = Object.freeze({ k1, k2, validateOverlap });
  if (typeof module !== 'undefined') module.exports = api;
  else root.EVV_FORMATIONS = api;
})(globalThis);
