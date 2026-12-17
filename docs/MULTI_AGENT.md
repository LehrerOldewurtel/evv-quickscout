# Multi-Agent-Steuerung

Der Hauptagent prüft Repository, Versionsangabe und Basis-Commit, legt den Entwicklungszweig an und hält den freigegebenen [Masterprompt](../MASTERPROMPT.md) als Anforderungsquelle fest.

| Rolle | Zuständigkeit | Gegenprüfung |
|---|---|---|
| Technik | Spielzustand, Punktkorrektur, Undo, Persistenz und Migration | Änderungen an Rotation und Libero prüfen |
| Funktion | Bedienpfade, reguläre Wechsel, Satzverwaltung und Abnahme der Benutzeraktionen | Änderungen an Spielzustand und Persistenz prüfen |
| Volleyball | Rotation, Aufschlag, Libero, Annahme sowie Regelannahmen und Wettbewerbsgrenzen | Änderungen an Wechseln und Satzverwaltung prüfen |
| Hauptagent | Schnittstellen, Anforderungsabgleich, Integration, Gesamttests und Lieferung | Befunde abgleichen und offene Fehler bis zur Übergabe verfolgen |

1. Jeder Agent untersucht denselben unveränderten Basis-Commit unabhängig. Ein Befund enthält einen Einstiegspunkt, eine reproduzierbare Schrittfolge, die Ursache und eine erwartete Beobachtung.
2. Der Hauptagent vergibt für Änderungen disjunkte Bereiche. Bei gemeinsam genutzten Dateien stimmen die zuständigen Agenten die Schnittstellen ab und bearbeiten nur ihre Abschnitte. Sie melden Abhängigkeiten und abweichende Regelannahmen unmittelbar.
3. Für jede Reparatur führt der zuständige Agent gezielte Regressionstests aus. Der Gegenprüfer prüft Anwendungsablauf und Diff, führt die Tests aus und meldet Befunde mit Schweregrad. Der zuständige Agent repariert bestätigte Fehler. Der Gegenprüfer überprüft die Korrektur.
4. Der Hauptagent führt die Änderungen zusammen, wiederholt die bereichsübergreifenden Tests und dokumentiert Ergebnisse, verbleibende Grenzen und offene Aufgaben im Repository. Fehlende Testumgebungen und ausstehende Praxisabnahmen werden ausgewiesen.

Die drei Prüfaufträge werden in Sitzungen mit verfügbaren Subagenten tatsächlich delegiert. Die jeweils geprüfte Version, die Ergebnisse und der Status der Gegenprüfung stehen im Prüfbericht.

## Durchlauf dev.3 auf ed3f10a

| Bereich | Ergebnis der Gegenprüfung |
|---|---|
| Qualität und Wechsel | Der Agent reproduzierte den erneuten Wechsel nach Rückkehr auf drei Originalständen. Er identifizierte außerdem zwei Fehler bei widersprüchlichen Libero-Meldungen in Altdaten. Nach der Reparatur durch die Integration prüfte er Migration und Undo erneut. |
| Volleyball | Der Agent implementierte Spielunfähigkeit und prüfte die Strafrotation der Integration in Kombination mit Ausfall, Pflicht-Rückkehr, Reload und dreifachem Undo. Die Integration prüfte die beiden Teams separat per Touch. |
| Gegnerstatistik | Der Agent erfasste Aktionen über die Spieler-ID und prüfte die Aufschlagzuordnung nach einer Strafe. Der unabhängige Browserprüfer fand eine veraltete Nummer im Annahmevorschlag aus dem Setup. Nach der Korrektur bestätigte er die durchgängige Zuordnung beider Annahmen zur selben ID. |
| Browserprüfung | Der Agent bestätigte die fehlende WebKit-Laufzeit und den gesperrten Download. Die unabhängige Gegenprüfung erfolgte in Chromium. |
| Integration | Der Hauptagent vereinheitlichte das Speicherformat, trennte Strafpunkt und Korrektur, ergänzte EVV-Wechsel-Undo und prüfte die zusammengeführten Änderungen mit dem [Gesamtlauf](ENTWICKLUNGSFORTSCHRITT.md). |

## Durchlauf dev.4 auf 37ef140

- Funktion reproduzierte den verlorenen Tastaturfokus in Chromium. Der Agent reparierte den Dialogablauf und ergänzte Prüfungen für den Wechsel und die Libero-Ersetzung.
- Qualität prüfte Spielstand, Satzwechsel, Backup und Undo. Beim Wiederholen mit unvollständigen Altdaten reproduzierte der Agent den Abbruch am Satzende, ergänzte die Importmigration und prüfte den Übergang in Satz 2 erneut.
- Volleyball prüfte den Regeltext zu Strafpunkten und Libero-Ersetzungen. Die Integration änderte die Wartezeit und ergänzte Tests. Volleyball führte diese unabhängig aus und prüfte die Fälle für die offene Neubenennung.

## Durchlauf dev.5 auf 17659a6

- Volleyball prüfte die Neubenennung nach Regel 19.4 und testete die Wiederholung, die Übernahme auf dem Feld, den Ausfall auf der Bank und den Abstand nach einer Rückkehr.
- Qualität prüfte historische Backups und das Zusammenspiel aus Wechselhistorie, Neubenennung, Satzwechsel, Reload und Undo. Bei einer Altdatei konnte eine gespeicherte Libero-Präferenz fälschlich als Einsatz gelten. Die Integration korrigierte die Prüfung und Qualität ergänzte den Regressionstest.
