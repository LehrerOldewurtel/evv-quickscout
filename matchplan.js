(function () {
  'use strict';

  const RATE_FIELDS = {
    k1: ['K1 · Sideout', 60],
    k2: ['K2 · Break', 35],
    middlePlus: ['Mitte bei A+', 35],
    attackKill: ['Angriffspunkt', 45],
    freeBallKill: ['Dankeball · direkter Kill', 60],
  };
  const DEFAULT_CURVE = [[0, 0], [5, 8], [10, 13], [15, 18], [20, 23], [23, 25]];
  const EMPTY_RATE = Object.freeze({ count: 0, total: 0 });

  function validCurve(curve) {
    return Array.isArray(curve) && curve.length >= 2 && curve.every((point, index) => {
      if (!Array.isArray(point) || point.length !== 2) return false;
      const [opponent, evv] = point;
      if (!Number.isInteger(opponent) || opponent < 0 || opponent > 23) return false;
      if (!Number.isInteger(evv) || evv < 0 || evv > 25) return false;
      if (index === 0) return opponent === 0;
      return opponent > curve[index - 1][0] && evv >= curve[index - 1][1];
    });
  }

  function within(value, min, max, fallback) {
    return Number.isInteger(value) && value >= min && value <= max ? value : fallback;
  }

  function normalize(config) {
    const source = config || {};
    const rates = Object.fromEntries(Object.entries(RATE_FIELDS).map(([key, [, fallback]]) => (
      [key, within(source.rates?.[key], 0, 100, fallback)]
    )));
    return {
      curve: (validCurve(source.curve) ? source.curve : DEFAULT_CURVE).map(point => [...point]),
      rates,
      minSample: within(source.minSample, 3, 100, 8),
      startAt: within(source.startAt, 3, 15, 8),
      startLead: within(source.startLead, 0, 15, 2),
      aimFirstSet: typeof source.aimFirstSet === 'boolean' ? source.aimFirstSet : true,
    };
  }

  function interpolate(curve, opponentPoints) {
    const index = curve.findIndex(([opponent]) => opponent >= opponentPoints);
    if (index === 0) return curve[0][1];
    if (index === -1) return curve[curve.length - 1][1];
    const [leftX, leftY] = curve[index - 1];
    const [rightX, rightY] = curve[index];
    return leftY + (opponentPoints - leftX) / (rightX - leftX) * (rightY - leftY);
  }

  function scorePacer(match, config) {
    const { curve } = normalize(config);
    const regular = match.set !== 5;
    const points = regular ? 25 : 15;
    const afterCurve = match.o >= points - 1;
    if (afterCurve) {
      return { actual: match.e, target: null, difference: null, status: 'neutral', message: match.e >= points - 1 ? 'Verlängerung' : 'Satzballbereich' };
    }
    const target = Math.round(interpolate(curve, match.o * 25 / points) * points / 25);
    const difference = match.e - target;
    return { actual: match.e, target, difference, status: difference >= 0 ? 'reached' : 'below' };
  }

  function rateStatus(rate, target, minSample) {
    const percent = rate.total ? rate.count / rate.total * 100 : null;
    return {
      ...rate, percent,
      expected: rate.total * target / 100,
      status: rate.total < minSample ? 'neutral' : percent >= target ? 'reached' : 'below',
    };
  }

  function startPhase(match, config) {
    const { startAt, startLead, aimFirstSet } = normalize(config);
    const first = match.set === 1 ? match : match.sets?.find(set => set.set === 1);
    const complete = match.set > 1 || Boolean(match.setEnded);
    const checkpoint = (first?.rallies || []).map(rally => {
      const score = /^(\d+):(\d+)$/.exec(rally.after || '');
      return score ? [Number(score[1]), Number(score[2])] : null;
    }).find(score => score && Math.max(...score) >= startAt);
    return {
      checkpoint, startAt, startLead, aimFirstSet,
      firstSetWon: complete && first ? first.e > first.o : null,
      status: checkpoint ? (checkpoint[0] - checkpoint[1] >= startLead ? 'reached' : 'below') : 'neutral',
    };
  }

  function summarize(options) {
    return options.metrics || globalThis.EVV_SCOUTING?.summarize(options.rallies || []) || {};
  }

  function rotationRates(match) {
    const metrics = { k1: { count: 0, total: 0 }, k2: { count: 0, total: 0 } };
    for (const rally of match.rallies || []) {
      if (rally.rotation !== match.rot || !['EVV', 'Gegner'].includes(rally.winner)) continue;
      const phase = typeof rally.servingBefore === 'boolean' ? (rally.servingBefore ? 'K2' : 'K1') : rally.phase;
      if (!['K1', 'K2'].includes(phase)) continue;
      const rate = metrics[phase.toLowerCase()];
      rate.total += 1;
      if (rally.winner === 'EVV') rate.count += 1;
    }
    return metrics;
  }

  const number = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
  const displayPercent = value => value == null ? '–' : `${number.format(value)} %`;
  const signed = value => value > 0 ? `+${value}` : value < 0 ? `−${Math.abs(value)}` : '±0';
  const rateText = rate => `${displayPercent(rate.percent)} · ${rate.count}/${rate.total}`;
  const pacerText = pacer => pacer.target == null ? `${pacer.actual} · ${pacer.message}` : `${pacer.actual}/${pacer.target} · ${signed(pacer.difference)}`;

  function cards(options) {
    const config = normalize(options.config);
    const { match } = options;
    const raw = summarize(options);
    const displayedRates = Object.fromEntries(Object.entries(RATE_FIELDS).map(([key]) => (
      [key, rateStatus(raw[key] || EMPTY_RATE, config.rates[key], config.minSample)]
    )));
    const pacer = scorePacer(match, config);
    const rotation = rotationRates(match);
    const rk1 = rateStatus(rotation.k1, config.rates.k1, config.minSample);
    const rk2 = rateStatus(rotation.k2, config.rates.k2, config.minSample);
    let rotationStatus = 'neutral';
    if (rk1.status !== 'neutral' && rk2.status !== 'neutral') {
      rotationStatus = [rk1.status, rk2.status].includes('below') ? 'below' : 'reached';
    }
    return { config, pacer, displayedRates, rk1, rk2, rotationStatus };
  }

  function statusLabel(status) {
    return { reached: 'Ziel erreicht', below: 'Unter Ziel', neutral: 'Ohne Einstufung' }[status];
  }

  function mountLive(root, options) {
    if (!options.match.started) {
      root.replaceChildren();
      return;
    }
    const { pacer, displayedRates, rk1, rk2, rotationStatus } = cards(options);
    const entries = [
      ['score', 'Punktestand · Ist/Soll', pacerText(pacer), pacer.status],
      ['k1', 'K1', rateText(displayedRates.k1), displayedRates.k1.status],
      ['k2', 'K2', rateText(displayedRates.k2), displayedRates.k2.status],
      ['middlePlus', 'Mitte A+', rateText(displayedRates.middlePlus), displayedRates.middlePlus.status],
      ['freeBallKill', 'Dankeball', rateText(displayedRates.freeBallKill), displayedRates.freeBallKill.status],
      ['rotation', `Rotation R${options.match.rot}`, `K1 ${rk1.count}/${rk1.total} · K2 ${rk2.count}/${rk2.total}`, rotationStatus],
    ];
    root.innerHTML = `<div class="matchplan-live" aria-label="Matchplan live">${entries.map(([key, label, value, status]) => (
      `<button type="button" class="matchplan-${status}" data-matchplan-detail="${key}" aria-label="${label} ${value}. ${statusLabel(status)}. Details öffnen."><b>${label}</b><span>${value}</span></button>`
    )).join('')}</div>`;
    for (const button of root.querySelectorAll('[data-matchplan-detail]')) {
      button.onclick = () => options.onDetails?.(button.dataset.matchplanDetail);
    }
  }

  const curveText = curve => curve.map(point => point.join(':')).join(', ');

  function parseCurve(text) {
    const points = text.split(',').map(part => {
      const match = /^\s*(\d{1,2})\s*:\s*(\d{1,2})\s*$/.exec(part);
      return match ? [Number(match[1]), Number(match[2])] : [];
    });
    return validCurve(points) ? points : null;
  }

  function mount(root, options) {
    const { config, pacer, displayedRates, rk1, rk2, rotationStatus } = cards(options);
    const opening = startPhase(options.match, config);
    const metricRows = Object.entries(displayedRates).map(([key, rate]) => {
      const detail = key === 'middlePlus' ? ` · Soll ${number.format(rate.expected)} Zuspiele` : '';
      const assessment = rate.status === 'neutral' ? `Kleine Stichprobe (unter ${config.minSample})` : statusLabel(rate.status);
      return `<tr data-matchplan-section="${key}" tabindex="-1"><th scope="row">${RATE_FIELDS[key][0]}</th><td>${rateText(rate)}${detail}</td><td>${config.rates[key]} %</td><td class="matchplan-${rate.status}">${assessment}</td></tr>`;
    }).join('');
    const openingScore = opening.checkpoint ? opening.checkpoint.join(':') : 'Ausstehend in der Rallyehistorie';
    const firstResult = opening.firstSetWon == null ? 'ausstehend' : opening.firstSetWon ? 'erreicht' : 'verfehlt';
    const formRates = Object.entries(config.rates).map(([key, target]) => (
      `<label>${RATE_FIELDS[key][0]} (%)<input type="number" name="${key}" min="0" max="100" value="${target}" required></label>`
    )).join('');
    root.innerHTML = `<section class="matchplan-panel">
      <p>Den Gegner schwindlig spielen!</p>
      <div class="matchplan-scores">
        <section data-matchplan-section="score" tabindex="-1"><h3>Punktestand · Ist/Soll</h3><p class="matchplan-${pacer.status}">${options.match.started ? pacerText(pacer) : 'Spiel ausstehend'}</p></section>
        <section><h3>Startphase · Satz 1</h3><p class="matchplan-${opening.status}">${openingScore}</p><small>Ziel: mindestens ${config.startLead} Punkte Vorsprung beim ersten in der Rallyehistorie erfassten Spielstand ab ${config.startAt} Punkten eines Teams.</small>${config.aimFirstSet ? `<p>Satzgewinn · ${firstResult}</p>` : ''}</section>
        <section data-matchplan-section="rotation" tabindex="-1"><h3>Rotation R${options.match.rot} · Satz ${options.match.set}</h3><p class="matchplan-${rotationStatus}">K1 ${rateText(rk1)} · K2 ${rateText(rk2)}</p><small>${rotationStatus === 'neutral' ? 'Kleine Stichprobe in mindestens einer Phase' : statusLabel(rotationStatus)}</small></section>
      </div>
      <table class="statsTable"><thead><tr><th scope="col">Kennzahl · Match</th><th scope="col">Ist</th><th scope="col">Soll</th><th scope="col">Status</th></tr></thead><tbody>${metricRows}</tbody></table>
      <form class="matchplan-form">
        <h3>Trainerziele bearbeiten</h3>
        <label>Zielkurve als Paare „Gegner:EVV“ (Normsatz)<input name="curve" value="${curveText(config.curve)}" aria-describedby="matchplan-curve-help" required></label>
        <p id="matchplan-curve-help">Start bei 0 Gegnerpunkten. Zwischen Punkten wird linear interpoliert, danach bleibt der letzte Zielwert. Der 15er-Satz skaliert beide Achsen. Ab 24 bzw. 14 Gegnerpunkten pausiert der Sollvergleich.</p>
        <div class="matchplan-fields">${formRates}
          <label>Mindeststichprobe<input type="number" name="minSample" min="3" max="100" value="${config.minSample}" required></label>
          <label>Startphase endet bei<input type="number" name="startAt" min="3" max="15" value="${config.startAt}" required></label>
          <label>Vorsprung am Ende der Startphase<input type="number" name="startLead" min="0" max="15" value="${config.startLead}" required></label>
        </div>
        <label class="matchplan-check"><input type="checkbox" name="aimFirstSet" ${config.aimFirstSet ? 'checked' : ''}> Ersten Satz gewinnen</label>
        <button type="submit" class="primary">Trainerziele speichern</button>
        <p role="status" class="matchplan-form-status"></p>
      </form>
    </section>`;
    const form = root.querySelector('form');
    form.onsubmit = event => {
      event.preventDefault();
      const values = new FormData(form);
      const curve = parseCurve(values.get('curve'));
      if (!curve) {
        root.querySelector('[role="status"]').textContent = 'Zielkurve prüfen. Gegnerpunkte müssen bei 0 beginnen und bis höchstens 23 steigen. EVV-Ziele können bis 25 steigen oder gleich bleiben.';
        form.elements.curve.focus();
        return;
      }
      const next = normalize({
        curve,
        rates: Object.fromEntries(Object.keys(RATE_FIELDS).map(key => [key, Number(values.get(key))])),
        minSample: Number(values.get('minSample')), startAt: Number(values.get('startAt')),
        startLead: Number(values.get('startLead')), aimFirstSet: values.has('aimFirstSet'),
      });
      options.onChange?.(next);
      if (root.isConnected) {
        mount(root, { ...options, config: next, focus: null });
        root.querySelector('[role="status"]').textContent = 'Trainerziele gespeichert.';
        root.querySelector('button[type="submit"]').focus();
      }
    };
    const section = [...root.querySelectorAll('[data-matchplan-section]')].find(element => element.dataset.matchplanSection === options.focus);
    section?.focus();
  }

  const api = { mount, mountLive, normalize, parseCurve, scorePacer, rateStatus, startPhase, rotationRates };
  if (typeof module !== 'undefined') module.exports = api;
  else globalThis.EVV_MATCHPLAN = api;
})();
