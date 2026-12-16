# Multi-Agent-Steuerung

Der Hauptagent prüft Repository, Versionsangabe und Basis-Commit, legt den Entwicklungszweig an und hält den freigegebenen [Masterprompt](master-playbook/MASTER_PLAYBOOK_CODEX_V8.md) als Anforderungsquelle fest.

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
