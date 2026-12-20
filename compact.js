(function () {
  "use strict";
  const header = document.querySelector(".appHeader");
  const lineupToggle = document.getElementById("compactLineups");
  const dock = document.querySelector(".gameDock");
  const views = dock.querySelector(".tabs");
  const more = document.getElementById("moreActions");
  const extraActions = document.getElementById("extraActions");

  // Im Fokus-Modus liegt „Aufstellung anzeigen“ unter „Mehr“, die Kopfzeile bleibt schlank.
  extraActions.insertAdjacentHTML("afterbegin", '<button id="lineupsMore" type="button" class="focusOnlyAction" aria-controls="lineups" aria-expanded="false">Aufstellung anzeigen</button>');
  const lineupsMore = document.getElementById("lineupsMore");
  const focusToggle = document.getElementById("focusToggle");
  if (focusToggle) focusToggle.after(lineupsMore);

  lineupToggle.addEventListener("click", () => {
    const expanded = header.classList.toggle("lineupsExpanded");
    lineupToggle.setAttribute("aria-expanded", String(expanded));
    lineupToggle.textContent = expanded ? "Aufstellung ausblenden ▴" : "Aufstellung anzeigen ▾";
    lineupsMore.setAttribute("aria-expanded", String(expanded));
    lineupsMore.textContent = expanded ? "Aufstellung ausblenden" : "Aufstellung anzeigen";
  });
  lineupsMore.addEventListener("click", () => lineupToggle.click());

  function showExtraActions(expanded) {
    extraActions.hidden = !expanded;
    more.setAttribute("aria-expanded", String(expanded));
    more.textContent = expanded ? "Weniger ×" : "Mehr ⋯";
  }
  more.addEventListener("click", () => showExtraActions(extraActions.hidden));
  extraActions.addEventListener("click", event => {
    if (event.target.closest("button:not(:disabled)")) showExtraActions(false);
  });
  document.addEventListener("pointerdown", event => {
    if (!extraActions.hidden && !extraActions.contains(event.target) && !more.contains(event.target)) {
      showExtraActions(false);
    }
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !extraActions.hidden) {
      showExtraActions(false);
      more.focus();
    }
  });
  views.addEventListener("click", event => {
    if (!event.target.closest("[data-tab]")) return;
    showExtraActions(false);
    window.scrollTo(0, 0);
  });

  function measure() {
    document.documentElement.style.setProperty("--game-dock-height", `${dock.offsetHeight}px`);
    document.documentElement.style.setProperty("--game-header-height", `${header.offsetHeight}px`);
  }
  measure();
  if (typeof ResizeObserver === "function") {
    const observer = new ResizeObserver(measure);
    observer.observe(dock);
    observer.observe(header);
  } else {
    window.addEventListener("resize", measure);
    dock.addEventListener("click", measure);
    lineupToggle.addEventListener("click", measure);
  }
})();

// Update-Erkennung: prüft beim Start und bei Rückkehr in den Vordergrund, ob eine neuere
// Version veröffentlicht ist. Die App lädt nie selbst neu; der Coach entscheidet per Button.
// Während einer offenen Rallye wird auch der Button-Reload abgelehnt. Spielstände im
// localStorage bleiben unberührt.
(function () {
  "use strict";
  const installed = String(globalThis.EVV_VERSION || "?");
  const workers = "serviceWorker" in navigator ? navigator.serviceWorker : null;
  const hadController = !!workers?.controller;
  const extraActions = document.getElementById("extraActions");
  let latest = null;
  let running = null;

  // app.js meldet über QSRallyOpen, ob gerade eine Rallye erfasst wird.
  function rallyOpen() {
    try {
      return !!globalThis.QSRallyOpen?.();
    } catch (error) {
      return false;
    }
  }

  const notice = document.createElement("div");
  notice.id = "updateNotice";
  notice.className = "updateNotice";
  notice.setAttribute("role", "status");
  notice.hidden = true;
  notice.innerHTML = '<span id="updateNoticeText"></span><button type="button" id="updateReload" hidden>Jetzt laden</button><button type="button" id="updateNoticeClose" aria-label="Hinweis schließen">×</button>';
  document.body.append(notice);
  const noticeText = notice.querySelector("#updateNoticeText");
  const reloadButton = notice.querySelector("#updateReload");
  notice.querySelector("#updateNoticeClose").addEventListener("click", () => { notice.hidden = true; });

  function show(text, offerReload) {
    noticeText.textContent = text;
    reloadButton.hidden = !offerReload;
    notice.classList.toggle("updateAvailable", !!offerReload);
    notice.hidden = false;
  }
  function offerUpdate() {
    show(`Neue Version verfügbar${latest ? ` (V${latest})` : ""} – jetzt laden`, true);
  }

  reloadButton.addEventListener("click", () => {
    if (rallyOpen()) {
      show("Erst die Rallye abschließen, dann neu laden. Der Spielstand bleibt erhalten.", true);
      return;
    }
    location.reload();
  });

  // Fragt version.js direkt beim Server ab. Der Service Worker lässt Anfragen mit
  // „update-check“ durch, damit offline nicht die gecachte Version als „aktuell“ erscheint.
  async function publishedVersion() {
    const response = await fetch(`version.js?update-check=${Date.now()}`, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const match = /EVV_VERSION\s*=\s*["']([^"']+)["']/.exec(await response.text());
    if (!match) throw new Error("version.js ohne Versionsangabe");
    return match[1];
  }

  async function check() {
    let registration = null;
    try {
      registration = await workers?.getRegistration();
      await registration?.update();
    } catch (error) { /* Update-Check des Browsers ist optional */ }
    let result;
    try {
      latest = await publishedVersion();
      result = latest === installed ? "current" : "update";
    } catch (error) {
      result = "offline";
    }
    if (result !== "update" && (registration?.installing || registration?.waiting) && hadController) result = "update";
    if (result === "update") offerUpdate();
    return result;
  }
  function runCheck() {
    running ??= check().finally(() => { running = null; });
    return running;
  }
  globalThis.QSUpdate = { check: runCheck, rallyOpen, installed };

  // Ein neuer Service Worker übernimmt (skipWaiting). Nur melden, wenn vorher schon einer
  // aktiv war – die Erstinstallation ist kein Update.
  workers?.addEventListener("controllerchange", () => { if (hadController) runCheck(); });

  if (extraActions) {
    extraActions.insertAdjacentHTML("beforeend", '<button id="updateCheck" type="button">Nach Update suchen</button>');
    document.getElementById("updateCheck").addEventListener("click", async () => {
      show(`Installiert: V${installed} · suche nach Update …`, false);
      const result = await runCheck();
      if (result === "current") show(`Installiert: V${installed} · aktuell`, false);
      else if (result === "update") show(`Installiert: V${installed} · neue Version${latest ? ` V${latest}` : ""} wird geladen – jetzt laden`, true);
      else show(`Installiert: V${installed} · keine Verbindung, Prüfung nicht möglich`, false);
    });
  }

  const start = () => runCheck();
  if (document.readyState === "complete") setTimeout(start, 0);
  else window.addEventListener("load", start, { once: true });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") runCheck();
  });
})();
