# QuickScout 2.0 – Entwicklungsfortschritt

## Entwicklungsstand 7.19.1-qs2-dev.6

Die geprüfte dev.5-Basis `ff69747` ist unter `backup/quickscout-2.0-dev5` gesichert. Vier Subagenten bearbeiteten die FIVB-Regelauslegung, die Erfassung des Gegner-Ersatzspielers, die unabhängige Gegenprüfung und WebKitGTK. Bei der Gegenprüfung ließ sich mit einem widersprüchlichen gespeicherten Hinausstellungseintrag die Sperre eines anderen Liberos per Undo aufheben. Die Ladeprüfung weist solche Einträge jetzt zurück. Ein Regressionstest deckt den Befund ab.

- Der Libero-Dialog erfasst Hinausstellung bis Satzende und sofortige Ersetzung für beide Teams. Eine bestätigte Neubenennung des einzigen für das Match berechtigten Liberos gilt bis Matchende. [Regeln und offene Sonderfälle](LIBERO_ROTATION_PRUEFUNG.md)
- Die Gegnerbank kann einen bisher unbekannten Ersatzspieler aus dem Spielbericht direkt bei der Neubenennung aufnehmen. Eindeutige Trikotnummer, Spieler-ID und Entscheidung werden gemeinsam gespeichert. Undo stellt die vorherige Besetzung wieder her.
- 59 Node-Tests, 24 Chromium-Tests und fünf Prüfscripts bestanden. Der Wiederholungslauf prüfte 528 historische Spielstände und 72 Wechselabläufe mit Undo. [Node](qa/node-dev6.tap) · [Chromium](qa/chromium-dev6.txt) · [Migration und Wechsel](qa/regressions-dev6.txt)
- Der WebKitGTK-Kurztest bestand einschließlich Hinausstellung, direkter Neubenennung aus dem Spielbericht, Reload und Undo. Anschließend bestanden App, Matchplan und Feldeditor in Playwright-WebKit auf GitHub Actions. Der Feldeditor nutzt für den Touch-Drag in WebKit simulierte Zeigerereignisse. [WebKitGTK-Protokoll](qa/webkit-dev6.txt) · [Playwright-WebKit](https://github.com/LehrerOldewurtel/evv-quickscout/actions/runs/50046940465)
- Das iPad-Testpaket enthält den geprüften App-Stand `a3002e7`. Der Hallenablauf wurde mit „Schmidt“ als synthetischem Gegner geprüft. Die Abnahme auf dem physischen iPad und in der Halle steht aus. [Anleitung und Paket](IPAD_HALLENTEST.md) · [Prüfprotokoll](qa/ipad-halle-dev6.txt)

## Entwicklungsstand 7.19.1-qs2-dev.5

Der vorherige Stand `17659a6` ist unter `backup/quickscout-2.0-dev4` gesichert.

- Beide Mannschaften können nach dauerhaftem Ausfall des letzten einsatzfähigen Liberos eine erfasste Person von der Bank neu benennen. Beim akuten Ausfall auf dem Feld kann sie sofort dieselbe Position übernehmen. Ohne Soforteinsatz bleibt die Sechs unverändert.
- Die Neubenennung erfasst Spieler-ID und Trikotnummer. Sie verlangt eine Bestätigung zum Spielbericht und zur Meldung bei der Spielleitung. Frühere Startrollen und Wechselpaare bleiben erhalten. Die neu benannte Person kann bis Matchende nur als Libero eingesetzt werden.
- Undo und Reload erhalten Ausfälle und Neubenennungen. Die nächste Startsechs schließt neu benannte Liberos aus. Satzarchive enthalten die effektive Libero-Liste.
- Bei alten Backups wurde eine inaktive Libero-Vorauswahl als aktueller Einsatz behandelt. Die Ausfallmeldung richtet sich jetzt nach der tatsächlichen Besetzung.

Alle 54 Node-Tests, 23 Chromium-Tests und fünf Prüfscripts bestanden. Der Wiederholungslauf prüfte 528 historische Spielstände und 72 Wechselabläufe mit Undo. [Node](qa/node-dev5.tap) · [Chromium](qa/chromium-dev5.tap) · [Migration und Wechsel](qa/regressions-dev5.txt)

Die Umsetzung nutzt die vorhandene Kadererfassung. Die Neubenennung einer bisher unbekannten Person auf der Gegnerbank und eine satzweise Hinausstellung sind offene Fälle. [Regeln und Bedienung](LIBERO_ROTATION_PRUEFUNG.md)

## Entwicklungsstand 7.19.1-qs2-dev.4

Die Änderungen bauen auf `37ef140` auf. Dieser Stand ist auf `backup/quickscout-2.0-dev3` gesichert.

- Der erneute Probelauf in Chromium umfasste Spielstart, Sideout, Punktkorrektur, Strafpunkt, Libero-Rückkehr, Wechsel, Reload und Undo. Beim EVV-Wechsel und der Libero-Ersetzung bleibt der Tastaturfokus nach dem Schließen des Dialogs am sichtbaren Auslöser.
- Ältere Backups mit fehlenden Angaben zum Satzstart konnten nach dem Import beim nächsten Satz scheitern. Die App ergänzt die Startsechs anhand der gespeicherten Wechselpaare. Für Startrotation und Aufschlag verwendet sie vorhandene Angaben und danach den ersten belegten Spielzug. Die frühere Positionsberechnung bleibt der Rückfall, wenn die Rotation unbelegt ist.
- Ein offizieller Strafpunkt erfüllt die Wartezeit zwischen Libero-Ersetzungen beider Teams. Die App rechnet ihn weiterhin als eigenes Ereignis. Eine reine Punktkorrektur erfüllt die Wartezeit nicht. Undo stellt den vorherigen Abstand und die Besetzung wieder her. [Regelquelle und überprüfte Fälle](LIBERO_ROTATION_PRUEFUNG.md)

Alle 51 Node-Tests, 22 Chromium-Tests und fünf Prüfscripts bestanden. Der Wiederholungslauf prüfte 528 historische Spielstände und 72 Wechselabläufe mit Undo. [Node](qa/node-dev4.tap) · [Chromium](qa/chromium-dev4.tap) · [Migration und Wechsel](qa/regressions-dev4.txt)

In dev.4 stand die Neubenennung von Liberos noch aus. Die Abnahme auf einem echten iPad und in der Halle steht aus. [Abnahmematrix](../ABNAHME.md)

## Entwicklungsstand 7.19.1-qs2-dev.3

Der unveränderte Vorgänger `ed3f10aef2cd0d99dfc55bb638b23682885a8b61` liegt auf GitHub unter `backup/quickscout-2.0-dev2`. Die Entwicklung läuft weiter in [Draft-PR #6](https://github.com/LehrerOldewurtel/evv-quickscout/pull/6). Die freigegebene App-Basis ist weiterhin `f6b316b`. Vor der Änderung bestanden 31 Node- und 13 Chromium-Tests auf dev.2.

### Spielstand und Migration

- Die Anwendung schreibt lokale Spielstände unter `evvQuickScoutV2`. Fehlt dieser Schlüssel, liest sie einmalig den Stand aus `evvQuickScoutV77` und speichert eine eigene Kopie. Der V77-Stand bleibt unverändert. Nach der Übernahme entwickeln sich die Speicherstände getrennt weiter. Bei beschädigtem V2-Stand ist ein automatisches Zurückfallen auf ein älteres Spiel gesperrt.
- Der Export verwendet `EVV-QuickScout-2`. Der Import liest auch `EVV-QuickScout-1`. Für die bisherige App das alte Backup aufbewahren. Das V2-Format ist für QuickScout 2.0 bestimmt.
- `teams.EVV` und `teams.Gegner` enthalten Spieler mit stabiler ID, Startsechs, aktuelle Besetzung, Startrotation, Rotation, Meldungen, Ersetzung, Ausfälle, Wechselpaare, verbrauchte Einsätze, Wechselzahl und taktische Positionen. Bei EVV sind Kaderrollen und aktuelle Satzrollen getrennt. Gegnerrollen können unbekannt bleiben. Beide Teams nutzen dieselbe Berechnung der Regelposition. Aufschlagrecht, Satz, Ergebnis, Ereignisreihenfolge und gemeinsame Zeichnungen sind einmal pro Spiel gespeichert. Die bisherigen Live-Bedienpfade bleiben über die Umwandlung in `packMatch` und `unpackMatch` erhalten.
- Neu abgeschlossene Sätze enthalten den Teamstand bei Satzende. Ältere Archive behalten ihre ursprünglichen Felder. Bei widersprüchlicher historischer EVV-Libero-Meldung haben tatsächliche Feldspieler und verbrauchte reguläre Wechsel Vorrang. Undo prüft den dann gültigen Partner. Ein bereits in der Altversion erfolgter zweiter Wechsel eines Startspielers bleibt mit seiner verbrauchten Wechselzahl sichtbar.
- Die Oberfläche sperrt einen erneuten regulären Wechsel nach abgeschlossenem Rückwechsel. Der Import prüft Wechselzahl und konkrete Startplätze beider Mannschaften. Ungültige Wechselpaare, widersprüchliche V2-Teamfelder und gesperrte aktive Liberos dürfen ein gültiges Spiel nicht ersetzen.

### Fachfunktionen

Die [Libero-Prüfung](LIBERO_ROTATION_PRUEFUNG.md) beschreibt die Bedienung bei Strafe und Spielunfähigkeit. Eine Punktkorrektur ändert weiterhin nur den Zahlenstand. Ein Strafpunkt kann Aufschlag, Rotation und Satzende ändern. Er wird als eigenes Ereignis geführt. Undo nimmt neue reguläre Wechsel, Rückwechsel und Ersetzungen beider Mannschaften auch nach Reload zurück. Bei älteren Ereignissen ohne eindeutige Rücknahmedaten bleibt der Schutz vor dem Überspringen späterer Ereignisse aktiv.

Die [Gegneranalyse](SCOUTING_ANALYSE.md) unterscheidet Spieler-ID und Trikotnummer. Sie berücksichtigt Mehrfachangriffe und ausdrücklich erfasste Aufschlagfehler. Annahmequoten und kurze Verläufe verwenden die tatsächlich erfassten Nenner. [Beispiel mit Strafpunkt und zwei gespielten Rallyes](qa/screenshots/gegnerstatistik-strafpunkt.png)

### Ergebnisse und Nachweise

| Prüfung | Ergebnis | Beleg |
|---|---|---|
| Node.js 24.19.0 | 46 von 46 bestanden | [TAP](qa/node-dev3.tap) |
| Chromium 154 mit Playwright 1.66.0 | 20 von 20 bestanden, einschließlich Touch, Backup, Fünfsatzspiel und Offline-Reload | [TAP](qa/chromium-dev3.tap) |
| Skripte im Projektstamm | 5 von 5 bestanden | [Protokoll](qa/regressions-dev3.txt) |
| Migration und Undo aus historischen Quellen | 192 Spielstände aus der Basis und je 168 aus dev.1 und dev.2, dazu 72 Kombinationen von Wechsel und Rückwechsel mit Undo | [Prüfskript](../tests/legacy-roundtrip.cjs) |
| WebKit, physisches iPad und Hallenpraxis | Nicht getestet. Die WebKit-Downloadhosts lieferten HTTP 403. | [Protokoll](qa/webkit.txt) und [offene Abnahmen](../ABNAHME.md) |

Die unten aufgeführten Testbefehle gelten weiterhin. Zusätzlich `node tests/legacy-roundtrip.cjs` im Git-Checkout mit allen drei historischen Commits ausführen. Das Skript liest deren `app.js` über `git show` und führt sie isoliert mit synthetischen Daten aus. Die Arbeitskopie bleibt dabei unverändert. Die historischen Python-Skripte mit fest eingetragenen Versionsnummern gehören nicht zur aktuellen Testsuite.

## Entwicklung von dev.1 zu dev.2

### Version und Sicherung

GitHub-Refs und deren `version.js` wurden vor der Umsetzung verglichen. `main` (`f6b316b`) sowie die parallelen V8-Zweige melden `7.19.0-k1-auto-mb`. `dev/quickscout-2.0` und sein GitHub-Draft-PR enthielten mit `7.19.1-qs2-dev.1` (`4aedd4e`) die aktuellste explizite Versionsangabe. Der historische Zweig `stable-v74` enthält kein `version.js`. Die freigegebene Linie ab `f6b316b` wurde im selben Draft weitergeführt. GitHub `backup/quickscout-2.0-dev1` sichert den unveränderten Stand `4aedd4e`. Der Entwicklungsstand meldet `7.19.1-qs2-dev.2`.

Der Produktauftrag aus `f34d3c1a4e58ed82d8476e444dbfec2d3b1b685d` ist unverändert im [Masterprompt](../MASTERPROMPT.md) hinterlegt. Die Arbeitssteuerung steht in [AGENTS.md](../AGENTS.md) und konkretisiert den vorhandenen Projekt-Orchestrator zur tatsächlich verfügbaren Codex-Umgebung. Code aus den parallelen V8-Zweigen wurde nicht übernommen.

### Umsetzung und Gegenprüfung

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
