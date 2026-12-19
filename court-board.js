(function (global) {
"use strict";

const TYPES = { ball: "Ballweg", set: "Zuspiel", attack: "Angriff", run: "Laufweg", defense: "Block / Abwehr" };
const LIMIT = 80;
const WIDTH = 450;
const HEIGHT = 900;
let nextBoard = 0;
const clamp = (n, min = 0, max = 1) => Math.min(max, Math.max(min, n));
const rounded = n => Number(n.toFixed(5));
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const point = value => value && Number.isFinite(value.x) && Number.isFinite(value.y);
const normalized = ({x, y}) => ({ x: rounded(clamp(x)), y: rounded(clamp(y)) });
const distance = (a, b) => Math.hypot((a.x - b.x) * WIDTH, (a.y - b.y) * HEIGHT);
const copy = value => JSON.parse(JSON.stringify(value));
const playerKey = player => player.team + ":" + String(player.id);
const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const blockTypes = ["auto", "single", "double-ii", "double-iv"];
const covers = ["neutral", "line", "diagonal"];

function defenseBlockSettings(value) {
 const type = blockTypes.includes(value?.type) ? value.type : "auto";
 const cover = covers.includes(value?.cover) ? value.cover : "neutral";
 return {type, cover};
}

function normalizeDrawing(value) {
 const positions = Object.fromEntries(Object.entries(value?.positions || {})
  .filter(([id, xy]) => /^(EVV|Gegner):/.test(id) && point(xy))
  .map(([id, xy]) => [id, normalized(xy)]));
 const ids = new Set();
 const arrows = [];
 for (const arrow of Array.isArray(value?.arrows) ? value.arrows : []) {
  if (!arrow || typeof arrow.id !== "string" || ids.has(arrow.id) || !own(TYPES, arrow.type)) continue;
  if (!point(arrow.from) || !point(arrow.to)) continue;
  const from = normalized(arrow.from), to = normalized(arrow.to);
  if (distance(from, to) < 8) continue;
  arrows.push({ id: arrow.id, type: arrow.type, from, to });
  ids.add(arrow.id);
  if (arrows.length >= LIMIT) break;
 }
 return { arrows, positions, ...(value?.defenseSwap===true ? {defenseSwap:true} : {}),
  ...(value?.defenseBlock ? {defenseBlock:defenseBlockSettings(value.defenseBlock)} : {}) };
}

function defenseSlot(player, drawing) {
 const slot = player.defenseSlot;
 return drawing.defenseSwap && (slot === "V" || slot === "VI") ? (slot === "V" ? "VI" : "V") : slot;
}

function defensePlayers(players, pattern) {
 const assigned = new Map();
 function assignRow(positions, slots) {
  const remaining = positions.map(position => players.find(player => player.position === position)).filter(Boolean);
  function take(position, index) {
   if (index >= 0) assigned.set(position, remaining.splice(index, 1)[0]);
  }
  for (const [position, accepts] of slots) {
   const known = player => !player.libero && accepts(player.role || "");
   const samePosition = remaining.findIndex(player => player.position === position && known(player));
   const index = samePosition >= 0 ? samePosition : remaining.findIndex(known);
   take(position, index >= 0 ? index : remaining.findIndex(player => accepts(player.replacementRole || player.role || "")));
  }
  for (const [position] of slots) {
   if (!assigned.has(position)) take(position, remaining.findIndex(player => player.position === position));
  }
  for (const [position] of slots) {
   if (!assigned.has(position) && remaining.length) take(position, 0);
  }
 }
 assignRow([5, 6, 1], [
  [6, role => /^AA/.test(role)],
  [5, role => /^(MB|L)/.test(role)],
  [1, role => /^(D|Z)$/.test(role)],
 ]);
 assignRow([4, 3, 2], [
  [4, role => /^AA[12]?$/.test(role)],
  [3, role => /^MB[12]?$/.test(role)],
  [2, role => /^(D|Z)$/.test(role)],
 ]);
 const romans = ["", "I", "II", "III", "IV", "V", "VI"];
 return Array.from(assigned, ([position, player]) => {
  const xy = pattern[position];
  return {
   ...player, id: "def-" + romans[position], defenseSlot: romans[position],
   x: xy.x, y: [2, 3, 4].includes(position) ? Math.min(xy.y, .26) : xy.y,
  };
 });
}

function defenseBlockPlan(route, value) {
 const {type,cover} = defenseBlockSettings(value);
 const kind = type === "auto" ? route === "IV" ? "double-ii" : route === "II" ? "double-iv" : "single" : type;
 const side = kind === "double-ii" ? 1 : kind === "double-iv" ? -1 : route === "IV" ? 1 : ["II","I"].includes(route) ? -1 : 0;
 const outer = side === 1 ? "II" : side === -1 ? "IV" : "III";
 const edgeX = side === 1 ? .83 : side === -1 ? .17 : .5;
 const blockers = kind === "single" ? {[outer]:edgeX} : {[outer]:edgeX,III:edgeX - side * .115};
 return {kind,cover,blockers,shift:cover === "line" ? -side * .14 : cover === "diagonal" ? side * .14 : 0};
}

function defenseBlockPoint(player, plan) {
 const slot = player.defenseSlot;
 if (own(plan.blockers,slot)) return {x:plan.blockers[slot],y:.10};
 if (["I","V","VI"].includes(slot)) {
  return {x:clamp(player.x + plan.shift,.08,.92),y:slot === "VI" ? Math.max(player.y,.88) : player.y};
 }
 return {x:clamp(player.x + plan.shift * .5,.08,.92),y:Math.max(player.y,.20)};
}

function configureDefenseDrawing(drawing, players, route, setting) {
 const defenseBlock = defenseBlockSettings(setting);
 const before = defenseBlockPlan(route,drawing.defenseBlock);
 const after = defenseBlockPlan(route,defenseBlock);
 const positions = {...drawing.positions};
 for (const player of players) {
  const key = playerKey(player);
  if (!positions[key]) continue;
  const slot = defenseSlot(player,drawing);
  const base = slot === player.defenseSlot ? player : players.find(candidate=>candidate.defenseSlot === slot) || player;
  const oldPoint = defenseBlockPoint(base,before);
  const newPoint = defenseBlockPoint(base,after);
  positions[key] = normalized({
   x:clamp(positions[key].x + newPoint.x - oldPoint.x,.055,.945),
   y:clamp(positions[key].y + newPoint.y - oldPoint.y,.06,.94),
  });
 }
 return {...drawing,positions,defenseBlock};
}

function mount(root, options = {}) {
 const editor = options.mode === "editor";
 const drawTools = editor && !options.playerOnly;
 const editHint = options.playerOnly ? "Spieler direkt am Feld verschieben." : "Pfeil oder Spieler auswählen und ziehen.";
 const teams = options.teams || ["EVV", "Gegner"];
 const minY = teams.includes("Gegner") ? 0 : .5;
 const maxY = teams.includes("EVV") ? 1 : .5;
 const key = "evv-court-" + (++nextBoard);
 const players = new Map((options.players || []).filter(player => teams.includes(player.team) && point(player))
  .map(player => [playerKey(player), player]));
 const preview = normalizeDrawing({ arrows: options.previewArrows }).arrows;
 let drawing = normalizeDrawing(options.drawing), past = [], future = [];
 let selected = null, tool = "", gesture = null, suppressClick = false, sequence = 0;
 const surface = document.createElement("section");
 surface.className = "evv-court-board" + (editor ? " evv-court-editor" : "");
 const tools = drawTools ? `<div class="evv-court-tools" aria-label="Feldwerkzeuge">
 <button type="button" data-tool="" aria-pressed="true">Auswählen</button>
 ${Object.entries(TYPES).map(([type, label]) => `<button type="button" data-tool="${type}" aria-pressed="false">${label}</button>`).join("")}
 <button type="button" data-command="delete">Pfeil löschen</button>
 <button type="button" data-command="undo">Rückgängig</button>
 <button type="button" data-command="redo">Wiederholen</button>
 </div>` : "";
 const instruction = editor ? '<p class="evv-court-instructions" aria-live="polite"></p>' : "";
 surface.innerHTML = tools + instruction + `<svg role="${editor || options.onPlayerSelect ? "group" : "img"}" aria-label="${esc(options.label || "Volleyballfeld")}" viewBox="0 ${minY * HEIGHT} ${WIDTH} ${(maxY - minY) * HEIGHT}"></svg>`;
 const svg = surface.querySelector("svg");
 root.replaceChildren(surface);

 const blockPlan = current => current === drawing ? activeBlock : defenseBlockPlan(options.attackRoute,current.defenseBlock);
 let activeBlock = defenseBlockPlan(options.attackRoute,drawing.defenseBlock);
 const basePlayerHalf = (player, current) => options.defendingTeam === player.team ? defenseBlockPoint(player,blockPlan(current)) : player;
 const playerHalf = (player, current) => current.positions[playerKey(player)] || basePlayerHalf(player,current);
 const mirrored = team => team === "Gegner" && options.mirrorOpponent;
 const fieldPoint = (xy, team) => ({ x: mirrored(team) ? 1 - xy.x : xy.x, y: (1 + (team === "EVV" ? xy.y : -xy.y)) / 2 });
 const svgPoint = xy => ({ x: xy.x * WIDTH, y: xy.y * HEIGHT });
 function ariaMessage(message) {
  const hint = surface.querySelector(".evv-court-instructions");
  if (hint) hint.textContent = message;
 }
 function arrowMarkup(arrow, isPreview) {
  const from = svgPoint(arrow.from), to = svgPoint(arrow.to);
  const path = `M ${from.x} ${from.y} L ${to.x} ${to.y}`;
  const focus = editor && !isPreview;
  const active = focus && arrow.id === selected;
  return `<g class="evv-arrow evv-arrow-${arrow.type}${isPreview ? " evv-arrow-preview" : ""}${active ? " evv-arrow-selected" : ""}" ${focus ? `data-arrow="${esc(arrow.id)}" tabindex="0" role="button" aria-pressed="${active}" aria-label="${TYPES[arrow.type]} auswählen"` : ""}>
  ${focus ? `<path class="evv-arrow-hit" d="${path}"/>` : ""}<path class="evv-arrow-line" d="${path}" marker-end="url(#${key}-${arrow.type})"/>
  </g>`;
 }
 function handleMarkup(arrow) {
  return ["from", "to"].map(end => {
   const xy = svgPoint(arrow[end]);
   return `<circle class="evv-arrow-handle" data-arrow="${esc(arrow.id)}" data-handle="${end}" cx="${xy.x}" cy="${xy.y}" r="16"/>`;
  }).join("");
 }
 function labelAbove(player, current, xy, name, rotated) {
  const y = rotated ? xy.x : xy.y;
  const height = rotated ? WIDTH : HEIGHT;
  if (y + 43 > height) return true;
  if (y < 43) return false;
  const halfWidth = name.length * 5 + 6;
  const overlaps = side => [...players.values()].some(other => {
   if (other === player) return false;
   const point = svgPoint(fieldPoint(playerHalf(other, current), other.team));
   const dx = Math.abs(rotated ? point.y - xy.y : point.x - xy.x);
   const dy = (rotated ? point.x - xy.x : point.y - xy.y) - side * 33;
   return Math.hypot(Math.max(0, dx - halfWidth), Math.max(0, Math.abs(dy) - 10)) < 24;
  });
  return overlaps(1) && !overlaps(-1);
 }
 function playerMarkup(player, current) {
  const xy = svgPoint(fieldPoint(playerHalf(player, current), player.team));
  const className = player.team === "EVV" ? "evv-home-player" : "evv-away-player";
  const number = esc(player.number || "?");
  const jerseyText = String(player.number || "?").replace(/^#/, "");
  const name = player.team === "EVV" ? String(player.name || "").trim() : "";
  const role = player.defenseSlot ? player.role && player.role !== "?" ? player.role : "Rolle offen"
   : player.team === "Gegner" && player.role !== "?" && !player.libero ? player.role : "";
  const firstName = name.split(/\s+/)[0];
  const caption = options.labelPlayers ? (player.defenseSlot ? [firstName, role].filter(Boolean).join(" · ") : firstName || role || "") : "";
  const nameClass = caption
   ? ["evv-player-name", labelAbove(player, current, xy, caption, false) ? "name-above-vertical" : "",
     labelAbove(player, current, xy, caption, true) ? "name-above-horizontal" : ""].join(" ")
   : "";
  const slot = defenseSlot(player,current);
  const blocker = options.defendingTeam === player.team && own(blockPlan(current).blockers,slot);
  const label = [esc(player.teamLabel || player.team), number, esc(name), esc(role), player.libero ? "Libero" : "", player.server ? "Aufschlag" : "", slot ? "P" + esc(player.position) + " · Abwehr " + esc(slot) : "", blocker ? "Block" : ""].filter(Boolean).join(" ");
  const interactive = editor || options.onPlayerSelect;
  return `<g class="evv-court-player ${className}" data-player="${esc(playerKey(player))}" ${slot ? `data-team="${esc(player.team)}" data-position="${esc(player.position)}" data-role="${esc(player.role || "?")}" data-defense-slot="${esc(player.defenseSlot)}" data-defense-target="${esc(slot)}"` : ""} ${blocker ? 'data-blocker="true"' : ""} transform="translate(${xy.x},${xy.y})" ${interactive ? `tabindex="0" role="button" aria-label="${label}"` : ""}>
  <circle class="evv-player-hit" r="28"/><circle class="evv-player-disc" r="23"/><text dominant-baseline="central" text-anchor="middle" class="${jerseyText.length > 3 ? "evv-jersey-small" : ""}">${esc(jerseyText)}</text>
  ${player.libero && !slot ? '<text x="21" y="-17" class="evv-libero-label">L</text>' : ""}
  ${player.server ? '<g class="evv-server-mark"><circle cx="-24" cy="-22" r="9"/><text x="-24" y="-18" text-anchor="middle">A</text></g>' : ""}
  ${caption ? `<g class="${nameClass}" aria-hidden="true"><text x="0" y="40" text-anchor="middle">${esc(caption)}</text></g>` : ""}</g>`;
 }
 const teamLabels = options.labelPlayers ? '<g class="evv-court-orientation" aria-hidden="true"><g transform="translate(24 840)"><text class="evv-court-home-label" text-anchor="middle">EVV</text></g><g transform="translate(24 60)"><text class="evv-court-away-label" text-anchor="middle">Gegner</text></g></g>' : "";
 const zones = new Map();
 for (const {zone} of options.observations || []) {
  if (Number.isInteger(zone) && zone >= 1 && zone <= 9) zones.set(zone, (zones.get(zone) || 0) + 1);
 }
 const documentedZones = [...zones].map(([zone,count]) => {
  const col = (zone - 1) % 3, row = Math.floor((zone - 1) / 3), team = options.defendingTeam;
  const from = svgPoint(fieldPoint({x:col / 3,y:row / 3},team));
  const to = svgPoint(fieldPoint({x:(col + 1) / 3,y:(row + 1) / 3},team));
  return `<rect class="evv-landing-zone" data-zone="${zone}" data-count="${count}" x="${Math.min(from.x,to.x) + 4}" y="${Math.min(from.y,to.y) + 4}" width="${Math.abs(to.x-from.x) - 8}" height="${Math.abs(to.y-from.y) - 8}"><title>Zone ${zone} · ${count} dokumentierte Landepunkte</title></rect>`;
 }).join("");
 const attackPoints = {IV:[.15,.06],III:[.5,.06],II:[.85,.06],I:[.85,.61],PIPE:[.5,.61]};
 const origin = own(attackPoints,options.attackRoute) ? attackPoints[options.attackRoute] : null;
 const attacker = options.defendingTeam === "EVV" ? "Gegner" : "EVV";
 const attackSpot = origin && svgPoint(fieldPoint({x:origin[0],y:origin[1]},attacker));
 const attackMark = attackSpot ? `<path class="evv-attack-origin" data-attack-route="${esc(options.attackRoute)}" transform="translate(${attackSpot.x},${attackSpot.y})" d="M 0 -12 L 12 0 L 0 12 L -12 0 Z"><title>Gewählter Angriffsort ${esc(options.attackRoute)}</title></path>` : "";
 function draw(current = drawing) {
  if(options.defendingTeam){
   activeBlock = defenseBlockPlan(options.attackRoute,drawing.defenseBlock);
   const plan = blockPlan(current);
   svg.dataset.defenseBlock = plan.kind;
   svg.dataset.defenseCover = plan.cover;
  }
  const active = current.arrows.find(arrow => arrow.id === selected);
  const focus = svg.contains(document.activeElement) ? document.activeElement.dataset : null;
  svg.innerHTML = `<defs>${Object.keys(TYPES).map(type => `<marker class="evv-arrow-${type}" id="${key}-${type}" viewBox="0 0 15 14" refX="13" refY="7" markerWidth="15" markerHeight="14" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M 0 0 L 15 7 L 0 14 Z"/></marker>`).join("")}</defs>
  <rect class="evv-court-surface" x="1" y="1" width="448" height="898"/><path class="evv-court-markings" d="M 1 300 H 449 M 1 600 H 449"/><path class="evv-court-net" d="M 1 450 H 449"/>
  ${teamLabels}
  ${documentedZones}
  ${attackMark}
  ${preview.map(a => arrowMarkup(a, true)).join("")}
  ${options.playerOnly ? "" : current.arrows.map(a => arrowMarkup(a, false)).join("")}
  ${[...players.values()].map(p => playerMarkup(p, current)).join("")}
  ${editor && active ? handleMarkup(active) : ""}`;
  if (focus) {
   [...svg.querySelectorAll("[tabindex]")].find(node => focus.player ? node.dataset.player === focus.player : node.dataset.arrow === focus.arrow)?.focus();
  }
  if (!drawTools) return;
  for (const button of surface.querySelectorAll("[data-tool]")) button.setAttribute("aria-pressed", String(button.dataset.tool === tool));
  surface.querySelector('[data-command="delete"]').disabled = !active;
  surface.querySelector('[data-command="undo"]').disabled = !past.length;
  surface.querySelector('[data-command="redo"]').disabled = !future.length;
 }
 function change(next) {
  if (options.validateChange) {
   const verdict = options.validateChange(copy(next));
   if (verdict !== true) {
    draw();
    ariaMessage(typeof verdict === "string" ? verdict : "Diese Änderung ist hier nicht zulässig.");
    return;
   }
  }
  past.push(drawing);
  if (past.length > LIMIT) past.shift();
  future = [];
  drawing = next;
  draw();
  ariaMessage(tool ? "Start- und Endpunkt durch Ziehen festlegen." : editHint);
  options.onChange?.(copy(drawing));
 }
 function applyHistory(command) {
  const source = command === "undo" ? past : future;
  const target = command === "undo" ? future : past;
  if (!source.length) return;
  target.push(drawing);
  drawing = source.pop();
  if (!drawing.arrows.some(arrow => arrow.id === selected)) selected = null;
  draw();
  options.onChange?.(copy(drawing));
 }
 function removeSelected() {
  const arrows = drawing.arrows.filter(arrow => arrow.id !== selected);
  if (arrows.length === drawing.arrows.length) return;
  selected = null;
  change({ ...drawing, arrows });
 }
 function coordinates(event) {
  const matrix = svg.getScreenCTM();
  if (!matrix) return null;
  const p = svg.createSVGPoint();
  p.x = event.clientX; p.y = event.clientY;
  const transformed = p.matrixTransform(matrix.inverse());
  return { x: transformed.x / WIDTH, y: transformed.y / HEIGHT };
 }
 function bounded(xy) {
  return { x: rounded(clamp(xy.x, .015, .985)), y: rounded(clamp(xy.y, minY + .0075, maxY - .0075)) };
 }
 function begin(event) {
  if (!editor || event.button !== 0 || gesture) return;
  const raw = coordinates(event);
  if (!raw) return;
  const start = bounded(raw);
  const target = event.target.closest("[data-arrow], [data-player]");
  const player = players.get(target?.dataset.player);
  const arrow = drawing.arrows.find(entry => entry.id === target?.dataset.arrow);
  if (tool && drawing.arrows.length >= LIMIT) return ariaMessage("Maximal " + LIMIT + " Pfeile je Vorlage.");
  const editable = player && (!options.defendingTeam || player.team === options.defendingTeam);
  if (!tool && player && !editable) return;
  const operation = tool ? "create" : arrow ? target.dataset.handle || "move" : editable ? "player" : "";
  if (!operation) {
   selected = null;
   draw();
   return;
  }
  let id;
  if (tool) {
   do { id = "arrow-" + (++sequence); } while (drawing.arrows.some(a => a.id === id));
  } else {
   id = arrow?.id || null;
  }
  selected = id;
  gesture = { pointer: event.pointerId, start, operation, arrow, player, id, result: null };
  svg.setPointerCapture(event.pointerId);
  event.preventDefault();
  draw();
 }
 function move(event) {
  if (!gesture || event.pointerId !== gesture.pointer) return;
  const raw = coordinates(event);
  if (!raw) return;
  const end = bounded(raw);
  const { start, operation, arrow, player, id } = gesture;
  if (distance(start, end) < 8) {
   gesture.result = null;
   draw();
   return;
  }
  let result;
  if (operation === "create") {
   result = { ...drawing, arrows: [...drawing.arrows, { id, type: tool, from: start, to: end }] };
  } else if (operation === "player") {
   const original = fieldPoint(playerHalf(player, drawing), player.team);
   const x = clamp(original.x + end.x - start.x, .055, .945);
   const y = clamp((original.y + end.y - start.y - .5) * (player.team === "EVV" ? 2 : -2), .06, .94);
   result = { ...drawing, positions: { ...drawing.positions, [playerKey(player)]: normalized({ x: mirrored(player.team) ? 1 - x : x, y }) } };
  } else {
   let updated = { ...arrow };
   if (operation === "move") {
    const dx = clamp(end.x - start.x, -Math.min(arrow.from.x, arrow.to.x), 1 - Math.max(arrow.from.x, arrow.to.x));
    const dy = clamp(end.y - start.y, -Math.min(arrow.from.y, arrow.to.y), 1 - Math.max(arrow.from.y, arrow.to.y));
    for (const key of ["from", "to"]) updated[key] = normalized({ x: arrow[key].x + dx, y: arrow[key].y + dy });
   } else {
    updated[operation] = end;
   }
   if (distance(updated.from, updated.to) < 8) {
    gesture.result = null;
    draw();
    return;
   }
   result = { ...drawing, arrows: drawing.arrows.map(a => a.id === id ? updated : a) };
  }
  gesture.result = result;
  draw(result);
 }
 function finish(event, cancel) {
  if (!gesture || event.pointerId !== gesture.pointer) return;
  if (!cancel) move(event);
  const { result, player, operation } = gesture;
  gesture = null;
  if (svg.hasPointerCapture(event.pointerId)) svg.releasePointerCapture(event.pointerId);
  if (cancel) {
   draw();
   return;
  }
  suppressClick = true;
  setTimeout(() => { suppressClick = false; }, 0);
  if (result) change(result);
  else if (operation === "player") options.onPlayerSelect?.(player);
 }
 svg.addEventListener("pointerdown", begin);
 svg.addEventListener("pointermove", move);
 svg.addEventListener("pointerup", event => finish(event, false));
 svg.addEventListener("pointercancel", event => finish(event, true));
 svg.addEventListener("lostpointercapture", event => finish(event, true));
 svg.addEventListener("click", event => {
  if (suppressClick || (editor && tool)) return;
  const player = players.get(event.target.closest("[data-player]")?.dataset.player);
  if (player) options.onPlayerSelect?.(player);
 });
 function activateControl(button) {
  if (gesture) return;
  if (button.hasAttribute("data-tool")) {
   tool = button.dataset.tool;
   if (tool) selected = null;
   ariaMessage(tool ? "Start- und Endpunkt durch Ziehen festlegen." : editHint);
   draw();
  } else if (button.dataset.command === "delete") removeSelected();
  else if (button.dataset.command) applyHistory(button.dataset.command);
 }
 let touchControl = null;
 let pressedControl = null;
 surface.addEventListener("pointerdown", event => {
  if (event.pointerType === "touch") pressedControl = event.target.closest("button[data-tool],button[data-command]");
 });
 surface.addEventListener("pointercancel", () => { pressedControl = null; });
 surface.addEventListener("pointerup", event => {
  if (event.pointerType !== "touch") return;
  const button = event.target.closest("button[data-tool],button[data-command]");
  const activate = button && button === pressedControl && !button.disabled;
  pressedControl = null;
  if (!activate) return;
  touchControl = button;
  activateControl(button);
 });
 surface.addEventListener("click", event => {
  const button = event.target.closest("button[data-tool],button[data-command]");
  if (!button) return;
  if (touchControl === button && (event.pointerType === "touch" || event.sourceCapabilities?.firesTouchEvents)) {
   touchControl = null;
   return;
  }
  activateControl(button);
 });
 surface.addEventListener("keydown", event => {
  const player = players.get(event.target.closest("[data-player]")?.dataset.player);
  if (player && ["Enter", " "].includes(event.key)) {
   event.preventDefault();
   options.onPlayerSelect?.(player);
  }
  if (!editor || gesture) return;
  const arrow = event.target.closest("[data-arrow]");
  if (arrow && ["Enter", " "].includes(event.key)) {
   event.preventDefault();
   selected = arrow.dataset.arrow;
   tool = "";
   draw();
  } else if (event.key === "Delete") {
   event.preventDefault();
   removeSelected();
  } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
   event.preventDefault();
   applyHistory(event.shiftKey ? "redo" : "undo");
  }
 });
 ariaMessage(editHint);
 draw();
 return {
  destroy() { surface.remove(); },
  setDrawing(value) {
   const pointer = gesture?.pointer;
   gesture = null;
   if (pointer != null && svg.hasPointerCapture(pointer)) svg.releasePointerCapture(pointer);
   drawing = normalizeDrawing(value);
   past = []; future = []; selected = null;
   draw();
  },
  getDrawing() { return copy(drawing); },
  playerPoint(player) { const {x,y}=playerHalf(player,drawing);return {x,y}; },
  applyDrawing(value) { if (editor && !gesture) change(normalizeDrawing(value)); },
  undoDrawing() { if (editor && !gesture) applyHistory("undo"); },
 };
}

global.EVVCourtBoard = { mount, normalizeDrawing, defensePlayers, defenseSlot, defenseBlockSettings, defenseBlockPlan, defenseBlockPoint, configureDefenseDrawing };
if (typeof module !== "undefined" && module.exports) module.exports = global.EVVCourtBoard;
})(globalThis);
