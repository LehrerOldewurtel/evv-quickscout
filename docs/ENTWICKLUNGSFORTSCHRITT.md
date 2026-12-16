# QuickScout 2.0 – Entwicklung von dev.1 zu dev.2

## Version und Sicherung

GitHub-Refs und deren `version.js` wurden vor der Umsetzung verglichen. `main` (`f6b316b`) sowie die parallelen V8-Zweige melden `7.19.0-k1-auto-mb`. `dev/quickscout-2.0` und sein GitHub-Draft-PR enthielten mit `7.19.1-qs2-dev.1` (`4aedd4e`) die aktuellste explizite Versionsangabe. Der historische Zweig `stable-v74` enthält kein `version.js`. Die freigegebene Linie ab `f6b316b` wurde im selben Draft weitergeführt. GitHub `backup/quickscout-2.0-dev1` sichert den unveränderten Stand `4aedd4e`. Der Entwicklungsstand meldet `7.19.1-qs2-dev.2`.

Der Produktauftrag aus `f34d3c1a4e58ed82d8476e444dbfec2d3b1b685d` ist unverändert im [Masterprompt](../MASTERPROMPT.md) hinterlegt. Die Arbeitssteuerung steht in [AGENTS.md](../AGENTS.md) und konkretisiert den vorhandenen Projekt-Orchestrator zur tatsächlich verfügbaren Codex-Umgebung. Code aus den parallelen V8-Zweigen wurde nicht übernommen.

## Umsetzung und Gegenprüfung

| Bereich | Reproduzierbarer Ausgangsbefund | Umsetzung und Gegenprüfung |
|---|---|---|
| Gegneraufstellung und Wechsel | Zwei eingetragene Gegnernummern konnten über den Sideout rotieren. Wechselpartner, Ersetzungen und die Spieleridentität nach Änderung der Nummer wurden dabei nicht gespeichert. | Kanonisches Gegnerteam mit stabilen IDs, Startsechs, Historie, Wechselpaaren, optionaler neuer Satzbesetzung und bestätigten L1-/L2-Ereignissen. Volleyball prüfte getrennte EVV- und Gegnerereignisse und fand gemeinsam gefilterte Ersetzungsereignisse. Die Filter wurden korrigiert. Gegenprüfung EVV umfasste Satz, Wechsel, Libero und gespeicherte Spielstände. |
| K1/K2 und Feld | R1 bis R6 ließen sich aus einer Startsechs ableiten. Es gab keine bedienbaren sechs Läufer mit Vor-Aufschlag-Geometrie und Laufwegen. | Sechs formationsgebundene K1- und vier K2-Vorlagen. Gegner- und Volleyballprüfung bestätigten Mapping, Overlap- und Blockaufgaben. Das Feld-Team prüfte Vorlagen, echte Backup-Ein-/Ausgabe und Änderungen im Editor gegen das Live-Feld. |
| Feld und Pfeile | Coach-Skizzen hatten verschiebbare Spieler und Zielpins. Es gab keinen vollständigen Pfeileditor. | Gemeinsame SVG-Engine und mehrere Pfeiltypen mit Griffen, Drag, Löschen und Undo/Redo. Coach-Skizzen, Stiftnotizen und Kill-Zonen bleiben erreichbar. Die Qualitätsprüfung bestätigte 12 Marker ohne Editierwerkzeuge in der Auszeit und reproduzierte Tastatur- und Kontrastprobleme. Der Modalfokus wurde geführt und zurückgegeben. Zonenlabels erhielten höheren Kontrast. |
| Scouting und Matchplan | Zuspielziele und FreeBall-Ereignisse waren erfasst. Spielerzuordnung, getrennte Dankeball-Nenner und der Soll-Pacer fehlten. | Analyse trennt sicher zugeordnete Zuspiele, Erstangriff, direkte Punkte und spätere Gewinne. Der Matchplan nutzt die dokumentierten Stichproben. Gegenprüfung Analyse/Matchplan fand einen Nenner, der unsichere ältere Rallyes mitzählen konnte. Diese werden jetzt ausgeschlossen. |
| Navigation und Bedienbarkeit | Helles App-Layout mit getrennten Skizzen und aktionslastiger Navigation. | Dunkles Glassmorphism mit SVG-Navigation und separaten Schaltflächen für Live, Aufstellung, Gegner, Taktik, Analyse und Matchplan. Die untere Navigation passt sich an das ein- und ausgeklappte Aktionsmenü an. Drei Breiten und Tastaturpfade wurden im Browser geprüft. |

## Reproduzieren und öffnen

Unter Node.js 24 bestanden alle fünf Skripte im Projektstamm sowie 31 von 31 Tests unter `tests/`. Chromium 154 bestand 13 von 13 Browser- und Komponententests.

```sh
for test in TEST_*.js; do node "$test" || exit; done
node --test tests/*.test.js
node --check app.js
node --check sw.js
git diff --check
npm install --prefix /tmp/quickscout-tests playwright@1.66.0
NODE_PATH=/tmp/quickscout-tests/node_modules QUICKSCOUT_BROWSER_PATH=/usr/bin/chromium \
  QUICKSCOUT_SCREENSHOTS=docs/qa/screenshots \
  node --test tests/browser.test.cjs tests/*.browser.cjs tests/matchplan-browser.test.cjs
```

Die Tests starten lokale Server und verwenden synthetische Spiele. [Prüfprotokolle und Screenshots](qa/) enthalten unter anderem sechs Läufer, K2, Gegner- und EVV-Libero, Pfeile, Auszeit und Matchplan. Der [ursprüngliche Prüfbericht](PRUEFBERICHT_QUICKSCOUT_2.md) dokumentiert den vorangegangenen Stand und die Anleitung für einen separaten Mac- oder iPad-Testursprung. Bei der neuen Fassung im Kopf auf `7.19.1-qs2-dev.2` achten.

WebKit konnte nach einem erneuten Downloadversuch in dieser Cloud nicht bereitgestellt werden. Playwright erhielt HTTP 403 für die benötigten Download-Domains. Der Test auf einem physischen iPad und eine Hallenabnahme der taktischen Vorlagen stehen ebenfalls aus. Die [Abnahmematrix](../ABNAHME.md) hält die verbleibenden Regeln und Modellgrenzen fest.
