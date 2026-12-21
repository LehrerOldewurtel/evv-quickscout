// EVV QuickScout · Video-Nacherfassung
// Zuschaltbarer Tastaturmodus für die nachträgliche Erfassung aus einem Video am Mac.
// Die Kürzel klicken nur die sichtbaren Buttons der aktuellen Ansicht an. Die Spiellogik
// bleibt vollständig in app.js. Zustand pro Gerät in localStorage ("qs.videoEntry").
(function () {
  "use strict";
  const STORAGE_KEY = "qs.videoEntry";
  const BAR_KEY = "qs.videoEntryBar";
  const more = document.getElementById("extraActions");
  const flow = document.getElementById("flow");
  const main = document.getElementById("workspaceMain");
  if (!more || !flow || !main) return;

  const read = (key, fallback) => { try { return localStorage.getItem(key) ?? fallback; } catch (error) { return fallback; } };
  const write = (key, value) => { try { localStorage.setItem(key, value); } catch (error) { /* Speicher nicht verfügbar */ } };

  let enabled = read(STORAGE_KEY, "0") === "1";
  let barOpen = read(BAR_KEY, "1") !== "0";
  // Gewählte Empfängerzeile im Gegner-Annahmeschritt (-1 = keine, Ziffern bedeuten dann Zone).
  let selectedRow = -1;

  // ---------- Videozeit ----------
  // Erlaubt "mm:ss", "h:mm:ss" und reine Sekunden. Ungültig oder leer ergibt null.
  function parseVideoTime(text) {
    const value = String(text ?? "").trim();
    if (!value) return null;
    if (!/^\d+(:[0-5]?\d){0,2}$/.test(value)) return null;
    const seconds = value.split(":").reduce((sum, part) => sum * 60 + Number(part), 0);
    return Number.isSafeInteger(seconds) ? seconds : null;
  }
  function formatVideoTime(seconds) {
    if (!Number.isInteger(seconds) || seconds < 0) return "";
    const m = Math.floor(seconds / 60), s = seconds % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  // ---------- Schalter unter "Mehr" ----------
  more.insertAdjacentHTML("afterbegin", '<button id="videoEntryToggle" type="button"></button>');
  const toggle = document.getElementById("videoEntryToggle");

  // ---------- Kürzelleiste ----------
  const bar = document.createElement("section");
  bar.id = "videoEntryBar";
  bar.className = "card videoEntryBar";
  bar.setAttribute("aria-label", "Video-Nacherfassung");
  bar.innerHTML = `<div class="veHead"><strong>Video-Nacherfassung</strong>
   <label class="veTime">Videozeit (mm:ss)<input id="videoTimeInput" inputmode="numeric" autocomplete="off" placeholder="z. B. 12:34" size="7"></label>
   <span id="videoEntryContext" class="veContext" aria-live="polite"></span>
   <button id="videoEntryBarToggle" type="button" aria-controls="videoEntryKeys"></button></div>
   <div id="videoEntryKeys" class="veKeys"></div>`;
  main.insertBefore(bar, flow);
  const timeInput = document.getElementById("videoTimeInput");
  const context = document.getElementById("videoEntryContext");
  const keysBox = document.getElementById("videoEntryKeys");
  const barToggle = document.getElementById("videoEntryBarToggle");

  timeInput.addEventListener("input", () => {
    const invalid = timeInput.value.trim() !== "" && parseVideoTime(timeInput.value) === null;
    timeInput.setAttribute("aria-invalid", String(invalid));
  });
  timeInput.addEventListener("keydown", event => {
    // Enter oder Escape beenden die Eingabe, danach greifen die Kürzel wieder.
    if (event.key === "Enter" || event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      const seconds = parseVideoTime(timeInput.value);
      if (seconds !== null) timeInput.value = formatVideoTime(seconds);
      timeInput.blur();
    }
  });
  barToggle.addEventListener("click", () => {
    barOpen = !barOpen;
    write(BAR_KEY, barOpen ? "1" : "0");
    update();
  });

  // ---------- Hilfsfunktionen für die Ansicht ----------
  const visible = el => !!el && el.getClientRects().length > 0 && !el.closest("[hidden]");
  const modalOpen = () => { const overlay = document.getElementById("modal"); return !!overlay && !overlay.classList.contains("hidden"); };
  function act(name) {
    const button = [...flow.querySelectorAll("[data-act]")].find(el => el.dataset.act === name);
    return visible(button) && !button.disabled ? button : null;
  }
  function actsStartingWith(prefix) {
    return [...flow.querySelectorAll("[data-act]")].filter(el => el.dataset.act.startsWith(prefix) && visible(el) && !el.disabled);
  }
  function click(button) {
    if (!button) return false;
    button.click();
    return true;
  }
  function receptionRows() {
    const box = flow.querySelector(".oppReceptionRows");
    return box ? [...box.querySelectorAll(":scope > .row")] : [];
  }
  // Ermittelt den Erfassungsschritt aus der sichtbaren Ansicht.
  function currentMode() {
    if (receptionRows().length && (typeof draft === "undefined" || draft.step === "oppReception")) return "oppReception";
    if (actsStartingWith("rec|").length) return "evvReceptionGrade";
    if (act("serve|IN")) return "k2";
    if (act("fin|KILL")) return "evvAttackResult";
    if (actsStartingWith("pickReception|").length) return "k1";
    return "other";
  }

  function highlightRow() {
    const rows = receptionRows();
    if (!rows.length) selectedRow = -1;
    if (selectedRow >= rows.length) selectedRow = rows.length - 1;
    rows.forEach((row, index) => {
      const selected = enabled && index === selectedRow;
      row.classList.toggle("veSelected", selected);
      if (selected) row.setAttribute("aria-current", "true"); else row.removeAttribute("aria-current");
    });
    if (selectedRow >= 0) rows[selectedRow]?.scrollIntoView?.({ block: "nearest" });
  }

  const KEYS = {
    k2: [["Leertaste", "Im Spiel"], ["A", "Ass"], ["O", "Aus"], ["N", "Netz"]],
    oppReception: [["1–9", "Zielzone (ohne gewählte Zeile)"], ["Q / W / E", "Standfloat / Sprungfloat / Topspin"], ["↑ / ↓", "Empfänger wählen"], ["3 / 2 / 1 / 0", "A3 / A2 / A1 / A0 (mit gewählter Zeile)"], ["Esc", "Zeilenwahl aufheben"]],
    k1: [["1–5", "Empfänger in Reihenfolge"], ["A", "Gegner-Ass"], ["O", "Gegner · Aus"], ["N", "Gegner · Netz"]],
    evvReceptionGrade: [["3 / 2 / 1 / 0", "A3 / A2 / A1 / A0"]],
    evvAttackResult: [["0 / 1 / 2", "Block kein / Einer / Doppel (optional)"], ["L / D", "Linie zu / Diagonal zu"]],
  };
  const COMMON = [["Backspace", "Undo"], ["Esc", "Zurück"], ["+", "Quick EVV"], ["-", "Quick Gegner"], ["T", "Videozeit eingeben"]];

  function contextText(mode) {
    if (mode === "oppReception") {
      const row = receptionRows()[selectedRow];
      const label = row?.querySelector("span")?.textContent.replace(/\s+/g, " ").trim();
      return row ? `Empfänger ${label} gewählt · Qualität mit 3/2/1/0` : "Gegner-Annahme · Ziffern = Zielzone · ↑/↓ wählt Empfänger";
    }
    if (mode === "k2") return "EVV-Aufschlag · Leertaste, A, O oder N";
    if (mode === "k1") return "EVV-Annahme · Ziffer = Empfänger";
    if (mode === "evvReceptionGrade") return "EVV-Annahmequalität · 3/2/1/0";
    if (mode === "evvAttackResult") return "EVV-Angriff · Block mit 0/1/2, L/D, dann Ergebnis antippen";
    return "Kürzel: Backspace, Esc, + und -";
  }

  function update() {
    toggle.textContent = `Video-Nacherfassung: ${enabled ? "an" : "aus"}`;
    toggle.setAttribute("aria-pressed", String(enabled));
    bar.hidden = !enabled;
    document.body.classList.toggle("videoEntryMode", enabled);
    barToggle.textContent = barOpen ? "Kürzel ausblenden ▴" : "Kürzel anzeigen ▾";
    barToggle.setAttribute("aria-expanded", String(barOpen));
    keysBox.hidden = !barOpen;
    const mode = currentMode();
    const list = [...(KEYS[mode] || []), ...COMMON];
    keysBox.innerHTML = list.map(([key, label]) => `<span><kbd>${key}</kbd> ${label}</span>`).join("");
    context.textContent = contextText(mode);
    highlightRow();
  }

  toggle.addEventListener("click", () => {
    enabled = !enabled;
    write(STORAGE_KEY, enabled ? "1" : "0");
    selectedRow = -1;
    update();
  });

  // Nach jedem Neuzeichnen der Ansicht Markierung und Kürzelleiste nachführen.
  let lastMode = null;
  new MutationObserver(() => {
    const mode = currentMode();
    if (mode !== "oppReception" || lastMode !== "oppReception") selectedRow = -1;
    lastMode = mode;
    if (enabled) update();
  }).observe(flow, { childList: true, subtree: true });

  // ---------- Tastatur ----------
  function typingTarget(el) {
    if (!el || el === document.body) return false;
    if (el.isContentEditable) return true;
    return el.matches?.("input, select, textarea") ?? false;
  }
  function handle(event) {
    const key = event.key;
    const lower = key.length === 1 ? key.toLowerCase() : key;
    const mode = currentMode();

    // Gemeinsame Kürzel
    if (key === "Backspace") return click(document.getElementById("undo"));
    if (key === "Escape") {
      if (mode === "oppReception" && selectedRow >= 0) { selectedRow = -1; update(); return true; }
      return click(act("back"));
    }
    if (key === "+") return click(act("quick|EVV"));
    if (key === "-") return click(act("quick|Gegner"));
    if (lower === "t") { timeInput.focus(); timeInput.select(); return true; }

    if (mode === "k2") {
      if (key === " ") return click(act("serve|IN"));
      if (lower === "a") return click(act("serve|ACE"));
      if (lower === "o") return click(act("serve|OUT"));
      if (lower === "n") return click(act("serve|NET"));
      return false;
    }
    if (mode === "oppReception") {
      const rows = receptionRows();
      if (key === "ArrowDown") { selectedRow = selectedRow < 0 ? 0 : Math.min(rows.length - 1, selectedRow + 1); update(); return true; }
      if (key === "ArrowUp") { selectedRow = selectedRow < 0 ? rows.length - 1 : Math.max(0, selectedRow - 1); update(); return true; }
      const kind = { q: "stand", w: "jumpFloat", e: "jumpSpin" }[lower];
      if (kind) return click(act(`sk|${kind}`));
      if (/^[0-9]$/.test(key)) {
        if (selectedRow < 0) return key === "0" ? false : click(act(`sz|${key}`));
        const grade = { 3: "A3", 2: "A2", 1: "A1", 0: "A0" }[key];
        if (!grade) return false;
        const button = [...rows[selectedRow].querySelectorAll("[data-act]")].find(el => el.dataset.act.endsWith(`|${grade}`));
        return click(button);
      }
      return false;
    }
    if (mode === "k1") {
      if (/^[1-9]$/.test(key)) return click(actsStartingWith("pickReception|")[Number(key) - 1]);
      if (lower === "a") return click(act("opponentServeAce"));
      if (lower === "o") return click(act("opponentServeError|OUT"));
      if (lower === "n") return click(act("opponentServeError|NET"));
      return false;
    }
    if (mode === "evvAttackResult") {
      if (/^[0-2]$/.test(key)) return click(act(`ob|${key}`));
      if (lower === "l") return click(act("oc|line"));
      if (lower === "d") return click(act("oc|cross"));
      return false;
    }
    if (mode === "evvReceptionGrade") {
      const grade = { 3: "A3", 2: "A2", 1: "A1", 0: "A0" }[key];
      if (grade) return click(actsStartingWith("rec|").find(el => el.dataset.act.endsWith(`|${grade}`)));
      return false;
    }
    return false;
  }
  document.addEventListener("keydown", event => {
    if (!enabled || event.defaultPrevented || event.isComposing) return;
    // Gehaltene Tasten nicht wiederholt auslösen (sonst mehrere Punkte oder Undos).
    if (event.repeat) return;
    // Kürzel nur in der Live-Erfassung, nicht in Analyse, Matchplan oder Aufstellung.
    if (typeof view !== "undefined" && typeof tab !== "undefined" && (view !== "live" || !["rally", "opponent"].includes(tab))) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (modalOpen() || typingTarget(document.activeElement)) return;
    // Ein fokussierter Button würde Leertaste selbst auslösen: Fokus vorher lösen.
    const focused = document.activeElement;
    const handledKeys = new Set([" ", "Backspace", "Escape", "+", "-", "ArrowUp", "ArrowDown"]);
    const relevant = handledKeys.has(event.key) || /^[0-9a-zA-Z]$/.test(event.key);
    if (!relevant) return;
    const handled = handle(event);
    if (handled || event.key === " " || event.key === "Backspace") {
      event.preventDefault();
      if (focused?.matches?.("button") && focused.isConnected) focused.blur();
    }
    if (handled && event.key === "Escape") event.stopImmediatePropagation();
  }, true);

  // Schnittstelle für den commit-Hook in app.js: Videozeit in Sekunden oder null.
  globalThis.QSVideoEntry = {
    videoTime: () => enabled ? parseVideoTime(timeInput.value) : null,
    // Liefert die Zeit genau einmal und leert das Feld, damit Folge-Rallyes sie nicht erben.
    consumeVideoTime: () => {
      if (!enabled) return null;
      const seconds = parseVideoTime(timeInput.value);
      if (seconds !== null) {
        timeInput.value = "";
        timeInput.placeholder = `zuletzt ${formatVideoTime(seconds)}`;
      }
      return seconds;
    },
    parseVideoTime,
    formatVideoTime,
    enabled: () => enabled,
  };
  update();
})();
