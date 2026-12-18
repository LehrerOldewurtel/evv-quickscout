# EVV QuickScout · Projektübergabe

EVV QuickScout ist eine statische Volleyball-Scouting-App für den Einsatz am iPad in der Halle. Sie verbindet die schnelle Ballwechselerfassung mit Matchplan, Auszeitentscheidungen und Trainingsauswertung. Die Entwicklung läuft über GitHub. Der Raspberry Pi kann die statischen Dateien im Hallen-WLAN bereitstellen. [Repository](https://github.com/LehrerOldewurtel/evv-quickscout) · [iPad- und Pi-Anleitung](docs/HALLENABLAUF_DEV9.md)

## Entwicklungsstand

| | Stand bei der Übergabe |
|---|---|
| Entwicklungszweig | `dev/ipad-dev12` (baut auf dev.11 auf) |
| App-Stand | `7.19.1-qs2-dev.12` |
| Neu in dev.12 | Annahmematrix je Rotation, Satzvergleich, Auszeit-Sofortzeilen, Angriffsplatzierung mit einstellbarer Zielzone, Abwehrpositionen je Rolle für beide Teams. Details in [ABNAHME.md](ABNAHME.md). |
| Neu in dev.11 | Video-Nacherfassung per Tastatur, K1-Schritt und Hochformat, Design-System. Details in [ABNAHME.md](ABNAHME.md). |
| Neu in dev.10 | Aufschlag-Matchplan je Gegner-Rotation, Erfassung von Zielzone, Aufschlagart und Empfänger nach dem Aufschlag, Gegner-Libero-Automatik, Fokus-Modus für die Live-Ansicht. Details in [ABNAHME.md](ABNAHME.md). |
| Abnahme dev.10 | 83 Node-Tests, 43 Chromium-Tests, 528 Migrationen alter Spielstände, 72 Wechselabläufe und die fünf Prüfscripte im Projektstamm bestanden. WebKit wurde für dev.10 nicht lokal ausgeführt. |
| Bereitstellung | GitHub Pages (`main`) zeigt dev.12, freigegeben vom Trainer am 18.12.2026 (dev.11 ebenfalls am 18.12.). Für jede weitere produktive Bereitstellung gilt die gesonderte Freigabe aus der Projektanleitung. |
| Abnahme dev.12 | 101 Node-Tests, 72 Chromium-Tests, 528 Migrationen, 72 Wechselabläufe und die fünf Prüfscripte bestanden; Befunde der unabhängigen Prüfung behoben. |
| Offen | WebKit-Lauf und Test auf dem physischen iPad in der Halle für dev.10 bis dev.12. Die Browserläufe verwenden simulierte iPad-Viewports und Touch-Eingaben. Kaderlisten mit Import aus SAMS und Spielberichtsbögen sind für dev.13 geplant. |

[Aktueller Abnahmestand](ABNAHME.md) · [PR #10](https://github.com/LehrerOldewurtel/evv-quickscout/pull/10) · [WebKit-Lauf](https://github.com/LehrerOldewurtel/evv-quickscout/actions/runs/50274875804)

## Wichtigster Ablauf für den Coach

**Spiele → TUS Schmidt** öffnet die Satz-2-Vorbereitung in einem eigenen lokalen Spielstand. Ein vorhandenes Spiel wie SG Aachen ist separat in der Spiele-Auswahl erreichbar. Satz 2 lässt sich bei **0:0 ohne Datei** beginnen. **R2** ist der änderbare EVV-Vorschlag. Die App zeigt beide Sechsen vor der Aufschlagwahl und danach P1 des eröffnenden Teams und P2 für den ersten Sideout des annehmenden Teams. Das sichtbare **24:26** aus Satz 1 übernimmt der Coach auf Wunsch ausdrücklich als reinen Endstand. Die Statistik zählt die tatsächlich erfassten Aktionen. Entwürfe mit Aufstellungen, Nummern und Aufschlagseite überstehen Reload und Spielwechsel. Ein bereits gestarteter Satz ist vor einem veralteten Setup-Tab geschützt. [Durchgängiger Schmidt-Test](tests/schmidt-entry.browser.cjs)

Unter **Analyse → Training** sieht der Coach K1-Verluste nach Rotation und Zuspielerposition, Aufschlagfehler und bewertete Zielannahmen sowie gegnerische Angriffswege mit dokumentiertem Block und Abwehrkontakt. Ein erfasster Angriffsweg öffnet direkt die passende Abwehrvariante samt Landepunkten aus der gewählten Satz- oder Matchauswertung. [Hallenablauf](docs/HALLENABLAUF_DEV9.md) · [Statistiktests](tests/scouting-analysis.test.js)

## Aufschlag-Matchplan (dev.10)

Nach **Im Spiel** tippt der Coach optional die Zielzone 1–9 und die Aufschlagart an. Die Art ist pro Aufschläger mit dem letzten Wert vorbelegt. Danach wählt er Empfänger und Annahmequalität. Empfänger ohne bekannte Nummer werden über ihren Regelplatz P1–P6 erfasst. Die Auswertung `servePlan` in [scouting-analysis.js](scouting-analysis.js) gruppiert alle EVV-Aufschläge nach Gegner-Rotation, Empfänger, Art und Zone. Sie zeigt Druck (Ass oder A0/A1), Breakpoint-Quote, das beste Ziel ab zwei bewerteten Aufschlägen und einen Empfänger, den man meiden sollte. Die Empfehlung erscheint live beim EVV-Aufschlag, in der Auszeit, unter **Analyse** und unter **Matchplan**.

Der Gegner-Libero ersetzt bei aktivierter Automatik den jeweils hinteren MB. Voraussetzung sind die Libero-Nummer und zwei MB-Rollen in der Gegner-Startsechs. Fehlt etwas, zeigt die Gegnerkarte den Grund an und der manuelle Ablauf bleibt aktiv. Der Fokus-Modus blendet Taktikfeld und Rallyliste in der Live-Ansicht aus. Er ist unter **Mehr** abschaltbar und wird pro Gerät gespeichert. Ältere Release-Notizen liegen in [docs/archiv](docs/archiv/README.md). Die Tests laufen mit `npm test` und `npm run test:browser`. Die Video-Nacherfassung wird unter **Mehr** eingeschaltet und ist für die Eingabe am Mac gedacht.

## Analyse als Matchplan (dev.12)

Unter **Analyse** stehen „Unsere Annahme · K1 je Rotation“ (`receivePlan`), „Unser Angriff · Platzierung“ (`attackPlacement`), „Abwehr und Annahme nach Position“ (`defenseByPosition`) und der Satzvergleich (`setComparison`). Die Auszeit zeigt oben Aufschlagziel, schwächste K1-Rotation, Gegner-Topangreifer und die Angriffs-Zielzone. Die Zielzone (Raster 1–9, Standard 5 = Mitte) wird unter **Matchplan → Unser Angriff · Zielzone** eingestellt. Die Abwehrposition hinten je Rolle wird im Setup oder unter **Mehr → Abwehrpositionen** festgelegt. Rasterzonen heißen „Zone 1–9“ (Gegnerfeld mit Netz oben), Feldpositionen „I–VI“ aus Sicht des abwehrenden Teams. Umrechnung: Zone 1/2/3 → IV/III/II, 4/5/6 und 7/8/9 → V/VI/I.

## Fachliche Leitplanken

- **Rotation und K1.** R1–R6 bezeichnen die App-Rotation. Den tatsächlichen Läufer bestimmt der Regelplatz des Zuspielers auf P1–P6. Beide Teams rotieren unabhängig beim Sideout. Die sechs bestätigten Satzstartplätze bestimmen die Aufschlagfolge. K1 startet bei Gegneraufschlag, K2 bei EVV-Aufschlag. K3 ist der belegte EVV-Gegenangriff nach Abwehr innerhalb einer Rallye.
- **Spieler und Annahme.** Trikotnummern von EVV und Gegner sind editierbar. Der Gegner hat Rollen wie AA, MB, D, Z und L sowie Wechsel und Rückwechsel. Spieleridentitäten, Rollen und Regelplätze werden zum Zeitpunkt der Aktion ausgewertet. Für die EVV-Annahme stehen fünf aktive Spieler zur Auswahl, darunter der Libero, wenn er auf dem Feld ist. Beobachtete Kontaktzone und Naht bleiben optionale Angaben.
- **Libero.** Im EVV-Hallenablauf ist ein Libero der Standard. Bei eindeutiger Aufstellung erfasst die App seinen Austausch bei Satzstart oder im Zusammenhang mit der Rallye. Undo stellt den zugehörigen Zustand wieder her. Mehrdeutige Entscheidungen bleiben beim Coach. Ein Libero-Austausch ist ein eigener Vorgang neben den regulären Wechseln.
- **Block und Feldabwehr.** Die Grundordnung stellt vorne D oder Z auf II, MB auf III und AA auf IV. Hinten stehen AA auf VI, MB oder L auf V und D oder Z auf I. Der Angriffsweg bestimmt die Standardstaffelung. Doppelblock auf II oder IV, Einerblock, tiefe VI und die Verschiebung zur offenen Schlagseite bei Linien- oder Diagonalblock gehören zum Hallenablauf. Spieler bleiben verschiebbar. AA und L lassen sich im Hinterfeld tauschen. Varianten können für EVV und Gegner gespeichert werden.
- **Scouting und Matchplan.** Dokumentiere Aufschläger, Qualität, Ziel sowie Aus und Netz für beide Teams. Erfasse Gegnerangriffe nach Spieler und tatsächlichem Angriffsort mit Versuchen und Punkten. Bewahre Blockkontakte, unbedrängte Eigenfehler und beobachtete Abwehrkontakte als eigene Daten. Zeige Nenner, kleine Stichproben und fehlende Beobachtungen. Die Auszeit soll Aufschlagziele, Punktverluste und eine mögliche Abwehranpassung unterstützen. Verwende für Matchplan und Statistik dieselben dokumentierten Ereignisse.
- **Bedienung.** Das Taktikboard braucht Platz. Die Live-Ansicht priorisiert die aktuelle Scout-Aktion sowie **Undo**, **Auszeit** und **Wechsel**. Weitere Funktionen liegen unter **Mehr** oder in ihren Fachansichten. Die dunkle Glasgestaltung muss im iPad-Hoch- und Querformat mit Touch bedienbar bleiben.

## Orientierung im Repository

| Aufgabe | Einstieg |
|---|---|
| Satzstart, Spielstände, Rotation, Libero, Rallyes, Import und Undo | [app.js](app.js) |
| Taktikfeld und Formationen | [court-board.js](court-board.js), [formationen.js](formationen.js), [Formationsdaten](data/formationen_5_1.json) |
| Analyse und Matchplan | [scouting-analysis.js](scouting-analysis.js), [matchplan.js](matchplan.js), Analyse- und Berichtsfunktionen in [app.js](app.js) |
| iPad-Oberfläche | [index.html](index.html), [quickscout-theme.css](quickscout-theme.css), [compact.js](compact.js) |
| Direkteinstieg und Offline-Update | [start.html](start.html), [sw.js](sw.js), [version.js](version.js) |
| Projektregeln und ältere Anforderungen | [AGENTS.md](AGENTS.md), [MASTERPROMPT.md](MASTERPROMPT.md), [ABNAHME.md](ABNAHME.md) |

Die App hat keine Produktionsabhängigkeiten. Spielstände liegen im Browser-Speicher der geöffneten Adresse. Ein JSON-Export dient als Backup und Transfer zwischen Adressen oder Geräten. Vor Änderungen zuerst Branch und Version prüfen und den betroffenen Bedienweg reproduzieren. Vorhandene Spielstände, Spieler-IDs und Ereignishistorie berücksichtigen. Neue Runtime-Dateien und Versionswechsel müssen mit den Cache-Ressourcen des Service Workers zusammenpassen. [Entwicklungsregeln](AGENTS.md) · [Zustandsprüfung](docs/SPIELZUSTAND_PRUEFUNG.md)

## Prüfung für eine weitere Änderung

Teste mit synthetischen Spielständen. Der zentrale Hallenfall ist der Schmidt-Satzstart mit getrenntem Aachen-Spiel, R2-Vorschau, bestätigtem Aufschlag, Sideout, Undo, Reload und satzbezogener Analyse. Dokumentiere den geprüften Commit, Testbefehle und Ergebnisse. Weise Chromium, WebKit und physisches iPad getrennt aus. [Schmidt-Ablauf](tests/schmidt-entry.browser.cjs) · [Hallenabnahme](tests/hall-acceptance.browser.cjs) · [Update-Test](tests/launch-upgrade.browser.cjs)

```sh
git status -sb
git rev-parse --short HEAD
cat version.js
git diff --check
node --test tests/*.test.js
node tests/legacy-roundtrip.cjs
```

Die Browsertests starten ihren eigenen HTTP-Server. Mit installiertem Playwright lassen sie sich so in beiden Engines ausführen. [Testanleitung](docs/PRUEFBERICHT_QUICKSCOUT_2.md)

```sh
quickscout_tests=$(mktemp -d)
npm install --prefix "$quickscout_tests" playwright@1.66.0
"$quickscout_tests/node_modules/.bin/playwright" install chromium webkit
for engine in chromium webkit; do
  NODE_PATH="$quickscout_tests/node_modules" QUICKSCOUT_BROWSER="$engine" \
    node --test --test-timeout=90000 tests/*.browser.cjs tests/browser.test.cjs \
    tests/matchplan-browser.test.cjs tests/ipad-live-ux.test.cjs || exit 1
done
```

## Claude Code, ChatGPT und Gemini

**Claude Code.** Öffne das Terminal auf dem Rechner mit Claude Code und starte es im Projektordner. Die `CLAUDE.md` im Projektstamm bindet diese Datei ein. Mit `/memory` siehst du die geladenen Projektanweisungen. [Claude-Code-Dokumentation](https://code.claude.com/docs/en/memory)

```sh
git clone --branch dev/ipad-dev9-3 https://github.com/LehrerOldewurtel/evv-quickscout.git
cd evv-quickscout
claude
```

**Gemini CLI.** Starte `gemini` im selben Projektordner. Die `GEMINI.md` bindet diese Datei ein. `/memory show` zeigt den geladenen Kontext. [Gemini-CLI-Dokumentation](https://github.com/google-gemini/gemini-cli/blob/main/docs/cli/gemini-md.md)

**ChatGPT, Claude im Browser oder Gemini im Browser.** Lade `PROJEKT.md` aus dem Entwicklungszweig als Datei herunter und hänge sie an den Chat an. Falls der Chat einen GitHub-Zugriff hat, nenne Repository und Branch ausdrücklich. Für konkrete Codeänderungen braucht der Chat zusätzlich Zugriff auf die betroffenen Dateien oder deren Inhalt. [Projektdatei auf GitHub](https://github.com/LehrerOldewurtel/evv-quickscout/blob/dev/ipad-dev9-3/PROJEKT.md)

**Einstiegsprompt für alle drei**

> Lies PROJEKT.md und bei Repository-Zugriff auch AGENTS.md. Verwende LehrerOldewurtel/evv-quickscout im Zweig dev/ipad-dev9-3. Ermittle den aktuellen App-Stand und reproduziere den betroffenen Bedienweg. Setze meinen folgenden Auftrag im Entwicklungszweig um und berichte, was du tatsächlich geprüft hast.
