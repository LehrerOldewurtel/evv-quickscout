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
      serveTargetNumber: jerseyNumber(source.serveTargetNumber),
    };
  }

  function jerseyNumber(value) {
    const text = String(value ?? '').replace(/^#/, '').trim();
    return /^\d{1,5}$/.test(text) && Number(text) > 0 ? String(Number(text)) : '';
  }

  function observedServePlan(serves, config, targetId) {
    const number = normalize(config).serveTargetNumber;
    if (!number) return null;
    const sample = serves.filter(serve => serve.side === 'EVV');
    const target = sample.filter(serve => {
      if (targetId && serve.receiverId) return serve.receiverId === targetId;
      return jerseyNumber(serve.receiver) === number;
    });
    const knownQuality = target.filter(serve => ['A0', 'A1', 'A2', 'A3'].includes(serve.quality));
    return { number, count: target.length, total: sample.length,
      unknown: sample.filter(serve => !serve.receiverId && !jerseyNumber(serve.receiver)).length,
      weak: knownQuality.filter(serve => ['A0', 'A1'].includes(serve.quality)).length, rated: knownQuality.length };
  }

  function rallyStart(rally) {
    return typeof rally.servingBefore === 'boolean' ? (rally.servingBefore ? 'K2' : 'K1') :
      ['K1', 'K2'].includes(rally.phase) ? rally.phase : null;
  }

  function terminalLoss(rally) {
    const contact = (rally.chain || []).at(-1);
    if (rally.event === 'Quick' || rally.event === 'VoiceQuick') return 'Abschluss offen';
    if (rally.event === 'UnforcedError' && rally.unforcedErrorSide === 'EVV') return 'EVV-Eigenfehler';
    if (contact?.side === 'Gegner') {
      if (contact.type === 'Serve' && contact.result === 'ACE') return 'Gegner-Ass';
      if (contact.type === 'Attack' && ['KILL', 'BLOCK_OUT'].includes(contact.result)) return 'Gegner-Angriffspunkt';
      if (contact.type === 'Block' && contact.result === 'BLOCK') return 'EVV-Angriff geblockt';
    }
    if (contact?.side === 'EVV') {
      if (contact.type === 'Reception' && contact.quality === 'A0' && rally.result === 'DIRECT_ERROR') return 'EVV-Annahmefehler';
      if (contact.type === 'Defense' && contact.result === 'DIRECT_ERROR') return 'EVV-Abwehrfehler';
      if (contact.type === 'Attack' && contact.result === 'ERROR') return 'EVV-Angriffsfehler';
      if (contact.type === 'Attack' && contact.result === 'BLOCKED') return 'EVV-Angriff geblockt';
      if (contact.type === 'Block' && contact.result === 'TOOLED') return 'EVV-Block angeschlagen';
      if (contact.type === 'Serve' && contact.result === 'ERROR') return 'EVV-Aufschlagfehler';
    }
    if (rally.event === 'Serve' && rally.serve === 'ERROR') return 'EVV-Aufschlagfehler';
    if (rally.event === 'Reception' && rally.result === 'DIRECT_ERROR' && rally.reception === 'A0') return 'EVV-Annahmefehler';
    if (rally.event === 'Defense' && rally.result === 'DIRECT_ERROR') return 'EVV-Abwehrfehler';
    if (rally.event === 'Attack' && rally.result === 'ERROR') return 'EVV-Angriffsfehler';
    if (rally.event === 'Attack' && rally.result === 'BLOCKED') return 'EVV-Angriff geblockt';
    if (rally.event === 'OpponentAttack' && ['KILL', 'BLOCK_OUT'].includes(rally.result)) return 'Gegner-Angriffspunkt';
    if (rally.event === 'OpponentServe' && rally.result === 'ACE') return 'Gegner-Ass';
    if (rally.event === 'SecondBall' && rally.result === 'ERROR') return 'EVV-Fehler am zweiten Ball';
    if (rally.event === 'OpponentSecondBall' && rally.result === 'KILL') return 'Gegner-Punkt am zweiten Ball';
    return 'Abschluss offen';
  }

  function lossGroups(rallies) {
    const groups = new Map();
    for (const rally of rallies) {
      if (!['EVV', 'Gegner'].includes(rally.winner)) continue;
      const phase = rallyStart(rally);
      const position = [1, 2, 3, 4, 5, 6].includes(rally.evvSetterPosition) ? rally.evvSetterPosition : null;
      const rotation = position ? null : rally.rotation;
      const key = `${rally.set ?? '?'}:${phase ?? '?'}:${position ?? '?'}:${rotation ?? '?'}`;
      if (!groups.has(key)) groups.set(key, { set: rally.set, phase, position, rotation, total: 0, losses: [] });
      const group = groups.get(key);
      group.total++;
      if (rally.winner === 'Gegner') group.losses.push({ label: terminalLoss(rally), rally });
    }
    return [...groups.values()].filter(group => group.losses.length).sort((a, b) => b.losses.length - a.losses.length);
  }

  function unforcedErrors(rallies) {
    const counts = { EVV: { count: 0, total: 0 }, Gegner: { count: 0, total: 0 } };
    for (const rally of rallies) {
      const lost = rally.winner === 'EVV' ? 'Gegner' : rally.winner === 'Gegner' ? 'EVV' : null;
      if (!lost) continue;
      counts[lost].total++;
      if (rally.unforcedErrorSide === lost) counts[lost].count++;
    }
    return counts;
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
      const phase = rallyStart(rally);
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
    const ratesFor = values => Object.fromEntries(Object.keys(RATE_FIELDS).map(key => (
      [key, rateStatus(values[key] || EMPTY_RATE, config.rates[key], config.minSample)]
    )));
    const displayedRates = ratesFor(raw);
    const liveRates = options.liveMetrics ? ratesFor(options.liveMetrics) : displayedRates;
    const pacer = scorePacer(match, config);
    const rotation = rotationRates(match);
    const rk1 = rateStatus(rotation.k1, config.rates.k1, config.minSample);
    const rk2 = rateStatus(rotation.k2, config.rates.k2, config.minSample);
    let rotationStatus = 'neutral';
    if (rk1.status !== 'neutral' && rk2.status !== 'neutral') {
      rotationStatus = [rk1.status, rk2.status].includes('below') ? 'below' : 'reached';
    }
    return { config, pacer, displayedRates, liveRates, rk1, rk2, rotationStatus };
  }

  function statusLabel(status) {
    return { reached: 'Ziel erreicht', below: 'Unter Ziel', neutral: 'Ohne Einstufung' }[status];
  }

  function liveHint(match, config, rates) {
    const opening = startPhase(match, config);
    if (match.set === 1 && opening.status === 'below' && Math.max(match.e, match.o) <= opening.startAt + 3) {
      const [evv, opponent] = opening.checkpoint;
      return {
        key: 'opening', status: 'below', title: 'Startziel verfehlt',
        value: `${evv}:${opponent} · Ziel: ${opening.startLead} Punkte Vorsprung`,
      };
    }
    const keys = [match.serving ? 'k2' : 'k1', match.serving ? 'k1' : 'k2', 'middlePlus', 'attackKill', 'freeBallKill'];
    const below = keys.find(key => rates[key].status === 'below');
    const early = keys.find(key => rates[key].total >= 2 && rates[key].status === 'neutral' && rates[key].percent < config.rates[key]);
    const key = below || early;
    if (!key) return null;
    const { percent, count, total } = rates[key];
    return {
      key, status: below ? 'below' : 'neutral',
      title: `${RATE_FIELDS[key][0]} · ${below ? 'unter Ziel' : 'früher Hinweis'}`,
      value: `Satz ${match.set} · ${count}/${total} · ${displayPercent(percent)} bei Soll ${config.rates[key]} %${below ? '' : ` · kleine Stichprobe (${total}/${config.minSample})`}`,
    };
  }

  function opponentLeaderText(leader, set) {
    const scope = leader.rotation ? `S${set} · Gegner-R${leader.rotation}` : 'Match';
    const position = leader.position ? ` · P${leader.position}` : '';
    const title = `#${leader.number}${position} · ${leader.tied > 1 ? `gleichauf (${leader.tied})` : 'meiste Angriffspunkte'}`;
    const route = leader.route ? `${leader.route.name} ${leader.route.points}/${leader.route.attempts}` : 'Weg offen';
    return { title, value: `${scope} · ${leader.points}/${leader.attempts} Punkte · ${route}${leader.attempts < 3 ? ' · kleines n' : ''}` };
  }

  function mountLive(root, options) {
    if (!options.match.started) {
      root.replaceChildren();
      return;
    }
    const { config, pacer, displayedRates, liveRates, rk1, rk2, rotationStatus } = cards(options);
    const { match } = options;
    const expanded = root.querySelector('.matchplan-live-details')?.open;
    const hint = match.setEnded ? null : liveHint(match, config, liveRates);
    const k2 = liveRates.k2;
    const earlyK2 = k2.total >= 2 && k2.status === 'neutral' && k2.percent < config.rates.k2;
    const k2Label = k2.status === 'below' ? 'K2 · unter Soll' : earlyK2 ? 'K2 · frühe Beobachtung' : 'K2 · Aufschlag';
    const k2Sample = k2.total < config.minSample ? ` · n=${k2.total}/${config.minSample}` : '';
    const k2Text = `Satz ${match.set} · Ist ${rateText(k2)} · Soll ${config.rates.k2} %${k2Sample}`;
    const opponent = options.opponentLeader && opponentLeaderText(options.opponentLeader, match.set);
    const scoreStatus = match.setEnded ? 'neutral' : pacer.status;
    const scoreText = match.setEnded ? `${match.e}:${match.o} · Satz beendet` : pacerText(pacer);
    const scoreLabel = match.setEnded || pacer.difference == null ? 'Satzstand' :
      pacer.difference < 0 ? `${-pacer.difference} ${pacer.difference === -1 ? 'Punkt' : 'Punkte'} unter Soll` : 'Im Soll';
    const entries = [
      ['k1', 'K1', rateText(displayedRates.k1), displayedRates.k1.status],
      ['k2', 'K2', rateText(displayedRates.k2), displayedRates.k2.status],
      ['middlePlus', 'Mitte A+', rateText(displayedRates.middlePlus), displayedRates.middlePlus.status],
      ['attackKill', 'Angriffspunkt', rateText(displayedRates.attackKill), displayedRates.attackKill.status],
      ['freeBallKill', 'Dankeball', rateText(displayedRates.freeBallKill), displayedRates.freeBallKill.status],
      ['rotation', `Rotation R${match.rot}`, `K1 ${rk1.count}/${rk1.total} · K2 ${rk2.count}/${rk2.total}`, rotationStatus],
    ];
    const button = (key, label, value, status, target = 'detail') =>
      `<button type="button" class="matchplan-${status}" data-matchplan-${target}="${key}" aria-label="${label}. ${value}. Details öffnen."><b>${label}</b><span>${value}</span></button>`;
    root.innerHTML = `<div class="matchplan-live-status" aria-label="Matchplan live">
      ${button('score', `Matchplan · ${scoreLabel}`, scoreText, scoreStatus)}
      ${button('k2', k2Label, k2Text, k2.status, 'current')}
      ${hint && hint.key !== 'k2' && !opponent ? button(hint.key, hint.title, hint.value, hint.status, 'hint') : ''}
      ${opponent ? button('opponent', opponent.title, opponent.value, 'neutral', 'opponent') : ''}
      <details class="matchplan-live-details"${expanded ? ' open' : ''}><summary>Quoten und Rotation</summary>
        <div class="matchplan-live">${entries.map(entry => button(...entry)).join('')}</div>
      </details>
    </div>`;
    for (const button of root.querySelectorAll('button')) {
      const { matchplanDetail, matchplanHint, matchplanCurrent, matchplanOpponent } = button.dataset;
      button.onclick = () => options.onDetails?.(matchplanDetail || matchplanHint || matchplanCurrent || matchplanOpponent);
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

  function servePlanText(options, config) {
    const targetId = options.resolveServeTarget?.(config.serveTargetNumber);
    const plan = observedServePlan(options.serves || [], config, targetId);
    if (!plan) return '';
    return `<p>${options.scopeLabel || `Satz ${options.match.set}`} · Ziel #${plan.number} anspielen · ${plan.count}/${plan.total} dokumentierte EVV-Aufschläge · ${plan.unknown} ohne Annahmespieler. A0/A1 beim Zielspieler: ${plan.weak}/${plan.rated} bewertete Annahmen.</p>`;
  }

  function metricTable(options, { config, displayedRates, liveRates }) {
    const metricRows = Object.entries(displayedRates).map(([key, rate]) => {
      const detail = key === 'middlePlus' ? ` · Soll ${number.format(rate.expected)} Zuspiele` : '';
      const assessment = rate.status === 'neutral' ? `Kleine Stichprobe (unter ${config.minSample})` : statusLabel(rate.status);
      const currentSet = options.liveMetrics ? `<td>${rateText(liveRates[key])}</td>` : '';
      return `<tr data-matchplan-section="${key}" tabindex="-1"><th scope="row">${RATE_FIELDS[key][0]}</th>${currentSet}<td>${rateText(rate)}${detail}</td><td>${config.rates[key]} %</td><td class="matchplan-${rate.status}">${assessment}</td></tr>`;
    }).join('');
    const scope = options.scopeLabel || 'Match';
    return `<div class="tableScroll"><table class="statsTable"><thead><tr><th scope="col">Kennzahl</th>${options.liveMetrics ? `<th scope="col">Satz ${options.match.set}</th>` : ''}<th scope="col">${scope}</th><th scope="col">Soll</th><th scope="col">Status · ${scope}</th></tr></thead><tbody>${metricRows}</tbody></table></div>`;
  }

  function report(options) {
    const values = cards(options);
    const score = options.match.started ? `<p>Satz ${options.match.set} · Punktestand Ist/Soll: ${pacerText(values.pacer)}.</p>` : '';
    return `<h2>Matchplan · Ist und Soll</h2>${score}${servePlanText(options, values.config)}${metricTable(options, values)}`;
  }

  function mount(root, options) {
    const values = cards(options);
    const { config, pacer, rk1, rk2, rotationStatus } = values;
    const opening = startPhase(options.match, config);
    const opponent = options.opponentLeader && opponentLeaderText(options.opponentLeader, options.match.set);
    const openingScore = opening.checkpoint ? opening.checkpoint.join(':') : 'Ausstehend in der Rallyehistorie';
    const firstResult = opening.firstSetWon == null ? 'ausstehend' : opening.firstSetWon ? 'erreicht' : 'verfehlt';
    const formRates = Object.entries(config.rates).map(([key, target]) => (
      `<label>${RATE_FIELDS[key][0]} (%)<input type="number" name="${key}" min="0" max="100" value="${target}" required></label>`
    )).join('');
    root.innerHTML = `<section class="matchplan-panel">
      <div class="matchplan-scores">
        <section data-matchplan-section="score" tabindex="-1"><h3>Punktestand · Ist/Soll</h3><p class="matchplan-${pacer.status}">${options.match.started ? pacerText(pacer) : 'Spiel ausstehend'}</p></section>
        <section data-matchplan-section="opening" tabindex="-1"><h3>Startphase · Satz 1</h3><p class="matchplan-${opening.status}">${openingScore}</p><small>Ziel: mindestens ${config.startLead} Punkte Vorsprung beim ersten in der Rallyehistorie erfassten Spielstand ab ${config.startAt} Punkten eines Teams.</small>${config.aimFirstSet ? `<p>Satzgewinn · ${firstResult}</p>` : ''}</section>
        <section data-matchplan-section="rotation" tabindex="-1"><h3>Rotation R${options.match.rot} · Satz ${options.match.set}</h3><p class="matchplan-${rotationStatus}">K1 ${rateText(rk1)} · K2 ${rateText(rk2)}</p><small>${rotationStatus === 'neutral' ? 'Kleine Stichprobe in mindestens einer Phase' : statusLabel(rotationStatus)}</small></section>
      </div>
      ${opponent ? `<section data-matchplan-section="opponent" tabindex="-1"><h3>Gegnerangriff · aktuelle Sechs</h3><p><strong>${opponent.title}</strong> · ${opponent.value}</p></section>` : ''}
      ${servePlanText(options, config)}${metricTable(options, values)}
      <form class="matchplan-form">
        <h3>Trainerziele bearbeiten</h3>
        <label>EVV-Aufschlagziel · Gegner-Trikotnummer<input name="serveTargetNumber" type="text" inputmode="numeric" pattern="[0-9]{1,5}" value="${config.serveTargetNumber}"></label>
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
        startLead: Number(values.get('startLead')), aimFirstSet: values.has('aimFirstSet'), serveTargetNumber: values.get('serveTargetNumber'),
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

  // ---------------------------------------------------------------------------
  // dev.13: Soll-Vorgaben vor dem Spiel (Aufschlagziel je Gegner-Rotation,
  // Plan je EVV-Aufschläger, Angriffszielzone je Angriffsweg).
  //
  // Datenformat (st.targetPlan, Version 1):
  // { version: 1,
  //   rotations: { "1".."6": { receiver: {number:"26"} | {position:3} | null, zone: 1–9 | null, kind: SERVE_KIND | null } },
  //   servers:   { "<EVV-Spieler-ID>": { receiver, zone, kind } },
  //   attackZones: { IV|III|II|I|PIPE: 1–9 | null },
  //   numbers: ["7", "26"]   // Gegnernummern für die Planung vor dem Spiel
  //   updatedAt: ISO-Zeit | null }
  //
  // Vorrangregel (resolveServePlan): Hat die aktuelle Gegner-Rotation ein Ziel
  // (Annahmespieler oder Zone), gilt dieses Ziel vollständig; sonst das
  // Standardziel des Aufschlägers. Die Aufschlagart der Rotation gilt vor der
  // Aufschlagart des Aufschlägers. Felder werden nicht zwischen beiden Quellen gemischt,
  // damit Spieler und Zone immer zusammenpassen.
  const PLAN_SERVE_KINDS = ['stand', 'jumpFloat', 'jumpSpin', 'other'];
  const PLAN_ROUTES = ['IV', 'III', 'II', 'I', 'PIPE'];
  const validZone = value => Number.isInteger(value) && value >= 1 && value <= 9 ? value : null;

  function normalizeReceiver(value) {
    if (value == null || value === '') return null;
    if (typeof value === 'object') {
      const number = jerseyNumber(value.number);
      if (number) return { number };
      const position = Number(value.position);
      return Number.isInteger(position) && position >= 1 && position <= 6 ? { position } : null;
    }
    const text = String(value).trim();
    const position = /^P([1-6])$/i.exec(text);
    if (position) return { position: Number(position[1]) };
    const number = jerseyNumber(text);
    return number ? { number } : null;
  }

  function normalizeTarget(value) {
    const source = value && typeof value === 'object' ? value : {};
    return {
      receiver: normalizeReceiver(source.receiver),
      zone: validZone(Number(source.zone)),
      kind: PLAN_SERVE_KINDS.includes(source.kind) ? source.kind : null,
    };
  }
  const targetEmpty = target => !target.receiver && !target.zone && !target.kind;

  function normalizeTargetPlan(plan) {
    const source = plan && typeof plan === 'object' && !Array.isArray(plan) ? plan : {};
    const rotations = {};
    for (const rotation of [1, 2, 3, 4, 5, 6]) {
      const target = normalizeTarget(source.rotations?.[rotation]);
      if (!targetEmpty(target)) rotations[rotation] = target;
    }
    const servers = {};
    for (const [id, value] of Object.entries(source.servers && typeof source.servers === 'object' ? source.servers : {})) {
      if (!id || id.length > 60 || ['__proto__', 'constructor', 'prototype'].includes(id)) continue;
      const target = normalizeTarget(value);
      if (!targetEmpty(target)) servers[id] = target;
    }
    const attackZones = {};
    for (const route of PLAN_ROUTES) {
      const zone = validZone(Number(source.attackZones?.[route]));
      if (zone) attackZones[route] = zone;
    }
    const numbers = [...new Set((Array.isArray(source.numbers) ? source.numbers : []).map(jerseyNumber).filter(Boolean))]
      .sort((a, b) => Number(a) - Number(b));
    const updatedAt = typeof source.updatedAt === 'string' && !Number.isNaN(Date.parse(source.updatedAt)) ? source.updatedAt : null;
    return { version: 1, rotations, servers, attackZones, numbers, updatedAt };
  }

  // Inhalt ohne Zeitstempel, um Pläne zu vergleichen.
  function targetPlanContent(plan) {
    const { rotations, servers, attackZones, numbers } = normalizeTargetPlan(plan);
    return JSON.stringify({ rotations, servers, attackZones, numbers });
  }

  function targetPlanIsEmpty(plan) {
    const normalized = normalizeTargetPlan(plan);
    return !Object.keys(normalized.rotations).length && !Object.keys(normalized.servers).length &&
      !Object.keys(normalized.attackZones).length;
  }

  // Schlüssel für die Wiederverwendung je Gegner: Gegnername ohne Groß-/Kleinschreibung und Mehrfachleerzeichen.
  function targetPlanKey(name) {
    const text = String(name ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('de-DE');
    return text && text !== 'gegner' ? text : '';
  }

  function resolveServePlan(plan, { opponentRotation, serverId } = {}) {
    const normalized = normalizeTargetPlan(plan);
    const empty = { receiver: null, zone: null, kind: null };
    const rotation = normalized.rotations[opponentRotation] || empty;
    const server = (serverId && normalized.servers[serverId]) || empty;
    const rotationTarget = Boolean(rotation.receiver || rotation.zone);
    const serverTarget = Boolean(server.receiver || server.zone);
    const targetSource = rotationTarget ? 'rotation' : serverTarget ? 'server' : null;
    const target = rotationTarget ? rotation : serverTarget ? server : empty;
    const kindSource = rotation.kind ? 'rotation' : server.kind ? 'server' : null;
    if (!targetSource && !kindSource) return null;
    return {
      receiver: target.receiver, zone: target.zone, kind: rotation.kind || server.kind || null,
      source: { target: targetSource, kind: kindSource }, opponentRotation: opponentRotation ?? null, serverId: serverId ?? null,
    };
  }

  // Geplante Angriffszielzone je Weg; ohne Vorgabe gilt die allgemeine Zielzone.
  function attackZoneFor(plan, route, fallback = 5) {
    const zone = normalizeTargetPlan(plan).attackZones[route];
    return zone || validZone(fallback) || 5;
  }

  const api = { mount, mountLive, normalize, parseCurve, scorePacer, rateStatus, startPhase, rotationRates,
    rallyStart, lossGroups, unforcedErrors, observedServePlan, report,
    PLAN_SERVE_KINDS, PLAN_ROUTES, normalizeReceiver, normalizeTargetPlan, targetPlanContent, targetPlanIsEmpty, targetPlanKey,
    resolveServePlan, attackZoneFor };
  if (typeof module !== 'undefined') module.exports = api;
  else globalThis.EVV_MATCHPLAN = api;
})();
