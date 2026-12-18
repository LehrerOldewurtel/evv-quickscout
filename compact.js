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
