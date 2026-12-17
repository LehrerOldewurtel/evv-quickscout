# QuickScout 2.0 – Änderungen und Testnachweise für dev.1

Der [Folgebericht zu dev.2](ENTWICKLUNGSFORTSCHRITT.md) ergänzt diesen Entwicklungsstand.

Der Zweig `dev/quickscout-2.0` beginnt bei `f6b316bfbbcf30d4758fc954ef006bff59a1fc9e` auf GitHub `main`. Dessen `version.js` meldet `7.19.0-k1-auto-mb`. App, Tests und Laufzeitcode wurden von diesem Commit weiterentwickelt. Der [Masterprompt](../MASTERPROMPT.md), der [ergänzende Codex-Auftrag](master-playbook/CODEX_AUFTRAG.md) und der [unveränderte Formations-Seed](../data/formationen_5_1.seed.json) stammen als Auftrags- bzw. Referenzmaterial aus `f34d3c1a4e58ed82d8476e444dbfec2d3b1b685d` (`dev/v8-master-playbook`). Von dort wurde kein Anwendungs- oder Testcode übernommen.

## Befunde, Änderungen und Gegenprüfung

| Prüfung | Reproduzierbarer Ausgangsbefund | Reparatur und Gegenprüfung |
|---|---|---|
| Technik | Quick-Rallye, danach Punkt korrigieren, dann Undo. Der ältere Snapshot ersetzte den korrigierten Stand und konnte spätere Ereignisse sowie Notizen entfernen. Ein defekter lokaler Stand konnte beim Start überschrieben werden. | Korrektur separat protokolliert, kompakte Undo-Einträge für Rallye und Korrektur, atomare Zielmarkierung, gemeinsamer Speicher-/Importpfad. Nach späteren Spielereignissen bleibt Rally-Undo gesperrt. Ungültige lokale Daten bleiben bis zur bestätigten Ersetzung erhalten. Funktion prüfte echten Legacy-Stand aus dem Basis-Commit und reproduzierte eine falsche Libero-Zuordnung beim Undo. Der reparierte Pfad stellte Rotation, Libero und Ersatzpartner wieder her. |
| Funktion | Ein als Libero gemeldeter Feldspieler blieb regulär einwechselbar. Verdeckter Feldspieler konnte ohne bestätigte Rückkehr ausgewechselt werden. Sprachwechsel konnte Ein- und Auswechslung vertauschen. Satzbestätigung und historische Ansichten hatten uneinheitliche Schranken. | Wechselprüfung vereinheitlicht, Wechselpartner und limitierte Einsätze geprüft, Rolle sowie Annahmepläne übertragen und echte P-Position gespeichert. Satzstart archiviert Ergebnis und Ereignisse genau einmal. Gespeicherte Abwehrskizzen bleiben erhalten. Volleyball prüfte den Diff und löste eine Korrektur der Sperre bei offenem Zielmarkierungsdialog und der Übernahme der Libero-Felder aus. |
| Volleyball | Annahmeansicht veränderte allein beim Rendern den Libero. „Kein Libero“ reaktivierte den ersten gemeldeten Spieler. Fällige Rückkehr und Ballwechselabstand waren unzureichend modelliert. | Vorschläge und Einsätze getrennt, zwei gemeldete EVV-Liberos, tatsächliche Ersetzungen, Partner- und Hinterfeldprüfung. Technik prüfte den Diff und löste die Sperre weiterer Rallyes bei unbestätigter Pflicht-Rückkehr aus. [Fachlicher Bericht](LIBERO_ROTATION_PRUEFUNG.md). |
| Integration | Gegnerpositionen rotierten nicht, das Gegnerfeld zeigte Positionsnummern als Platzhalter und enthielt kein Rollenmenü. Die Offline-Liste enthielt `compact.js` nicht. | Gegner-Shifts nach Sideout, Nummern und Rollen auf dem Board, verlinkte Ansichten und aktualisierter EVV-Kader. Der Service Worker lädt die Kernressourcen versionsgebunden und verwaltet den Cache im eigenen Pfad. Browser prüft den vollständigen Spielstand nach Offline-Reload und die kompakte Bedienleiste. |

Gegnernummern aus alten Backups gelten nach der Migration als die aktuell erfassten Regelpositionen. In neuen Sätzen dient die erfasste Basissechs als Ausgangspunkt. Eine individuelle gegnerische Neuaufstellung kann zwischen Rallyes über die Positionsfelder erfasst werden. Gegnerdaten am Board bleiben eine Live-Erfassung der Positionen. Vollständige historische Gegneridentitäten und die Gegner-Wechselhistorie fehlen weiterhin.

## Testbefehle und Belege

Unter Node.js 24 bestanden alle fünf Skripte im Projektstamm und 11 von 11 Tests unter `tests/`. Chromium 154 bestand 3 von 3 Browsertests. Die ursprüngliche Fassung hatte einen gültigen Rollencheck, im Pakettest ein veraltetes Versionsliteral und fehlende VM-Stubs in den Satz- und Wechseltests.

```sh
for test in TEST_*.js; do node "$test" || exit; done
node --test tests/*.test.js
node --check app.js
node --check sw.js
git diff --check
```

Für die Browserprüfung kann Playwright separat installiert werden. Die App braucht keine Node-Abhängigkeiten. `QUICKSCOUT_BROWSER_PATH` ist nur bei Nutzung eines vorhandenen Systembrowsers erforderlich.

```sh
npm install --prefix /tmp/quickscout-tests playwright@1.66.0
NODE_PATH=/tmp/quickscout-tests/node_modules QUICKSCOUT_BROWSER_PATH=/usr/bin/chromium \
  QUICKSCOUT_SCREENSHOTS=docs/qa/screenshots node --test tests/browser.test.cjs
```

Der Browsertest startet selbst einen isolierten HTTP-Server mit synthetischen Testdaten. Geprüft wurden Touch-Gegnererfassung, unabhängiger Sideout, Punktkorrektur und Undo über Reload, EVV-Libero-Erfassung mit Ballwechselabstand, regulärer Wechsel mit Rückwechsel und ein vollständiges Fünfsatzmatch mit anschließendem Offline-Neuladen. Die [Testprotokolle und Screenshots](qa/) sind eingecheckt. WebKit-Download über die Playwright-CDNs scheiterte mit `403 Domain forbidden`. Echte iPad-Safari-Tests stehen aus.

## Entwicklungsfassung mit getrennten Testdaten öffnen

- Mac: Im Checkout die Anwendung mit `python3 -m http.server 8765 --bind 127.0.0.1` bereitstellen. `http://127.0.0.1:8765/` im Testbrowser öffnen und im Kopf die Version `7.19.1-qs2-dev.1` kontrollieren.
- iPad: Für einen Gerätetest den Branch über einen gesonderten HTTPS-Testursprung bereitstellen und diese Adresse in Safari öffnen. Der HTTPS-Ursprung ist für den Service Worker und den Offline-Test erforderlich. Mit einem synthetischen Spiel beginnen oder zuvor ein Backup exportieren und im Testursprung importieren. Die Produktivadresse verwendet einen eigenen Browser-Speicher.
- In `LIVE` führt `± Punkt` eine reine Spielstandkorrektur aus. Bei fälliger Libero-Rückkehr den vorgeschlagenen Vorgang vor der nächsten Rallye erfassen. Unter `Gegner → Gegneraufstellung` können Trikotnummer und Rolle zwischen den Rallyes erfasst werden.

Den vollständigen Funktionsstand, Testergebnisse je Anforderung und offene Aufgaben dokumentiert die [Abnahmematrix](../ABNAHME.md).
