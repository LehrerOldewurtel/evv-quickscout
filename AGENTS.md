# EVV QuickScout – Multi-Agent Development Orchestrator

## Verbindliche Grundlage

- [PROJEKT.md](PROJEKT.md) bündelt den aktuellen Einstieg und die fachlichen Leitplanken für die Zusammenarbeit mit unterschiedlichen KI-Modellen.
- [MASTERPROMPT.md](MASTERPROMPT.md) enthält den Produktauftrag und seine Abnahmekriterien. [ABNAHME.md](ABNAHME.md) hält den nachgewiesenen Umsetzungsstand fest.
- Der freigegebene Ausgangspunkt ist `7.19.0-k1-auto-mb` (`f6b316bfbbcf30d4758fc954ef006bff59a1fc9e`). Prüfe zu Beginn den aktuellen Commit und dessen `version.js` im zugehörigen Entwicklungsbranch. Verwende bereits geprüfte Änderungen dieser Entwicklungslinie weiter und bewahre existierende lokale Änderungen.
- Sichere den letzten geprüften Stand vor einer größeren Phase als Git-Ref. Änderungen gehören in den Entwicklungszweig. Merge und produktive Bereitstellung brauchen eine gesonderte Freigabe.
- Bestehende Bedienpfade und ältere Spielstände erhalten. Rotation und Aufschlag folgen der Spielhistorie. K1/K2 als Startphase der Rallye bleiben auch bei einer Transition erhalten. Teste mit synthetischen Daten und einem eigenen Browserkontext.

## Zuständigkeiten und unabhängige Prüfung

| Rolle | Umsetzung | Gegenprüfung |
|---|---|---|
| Technik | Spielzustand, Migration, Ereignisse und Undo | Fachlogik und Reproduzierbarkeit |
| Volleyball | Rotation, Libero, Vor-Aufschlag-Regeln und K1/K2-Formationen | Wechsel und Aufstellung |
| Funktion und Qualität | Bedienpfade, Gegnererfassung, Feldeditor, Browser- und Touch-Regressionen | Spielzustand und Persistenz |
| Analyse und Matchplan | Ereignisbasierte Statistik, Ziele und Pacer | Nenner, kleine Stichproben und versionsübergreifende Daten |
| Hauptagent | Eigentümer der Integration, Abnahme, Git-Lieferung und Dokumentation | Gesamtpfade, ungelöste Befunde und Funktionsstand |

## Ablauf in Codex

1. Der Hauptagent vergibt getrennte Arbeitsbereiche an die verfügbaren Codex-Subagenten. Jeder Prüfer benennt zunächst Basis-Commit, Einstiegspunkt, reproduzierbaren Befund und fehlenden Test. Delegierte Aufgaben und Schnittstellen werden direkt zwischen den betroffenen Agenten abgestimmt.
   Parallel zur Bestandsaufnahme prüft ein Agent am selben Commit den Browserstart und einen synthetischen Kernablauf in Chromium und WebKit. Fehlende Laufzeiten werden sofort mit Fehlerursache und Verantwortlichkeit erfasst. Unabhängige Pakete laufen weiter.
2. Jeder Implementierer liefert gezielte Änderungen, Tests und beobachtete Ergebnisse. Ein anderer Agent prüft Regelverhalten, Rückwärtskompatibilität und Diff. Bestätigte Befunde werden repariert und erneut geprüft. Bei gemeinsam genutzten Dateien werden nur die zugeteilten Abschnitte bearbeitet.
   Widerlegt ein Befund eine Annahme, aktualisiert der Hauptagent den betroffenen Arbeitsauftrag und das Prüfkriterium sofort. Weitere Analyse folgt den nachgewiesenen Abhängigkeiten. Nur Pakete mit ungeklärter Voraussetzung pausieren.
3. Der Hauptagent konsolidiert, führt Integrations- und Browserprüfungen durch und dokumentiert Commit, Version, Testbefehle, Ergebnisse, Einschränkungen und offene Abnahmen. Die statische App hat keine Produktionsabhängigkeiten. Die Testbefehle stehen im [Prüfbericht](docs/PRUEFBERICHT_QUICKSCOUT_2.md).
   Die Abnahme weist Chromium, WebKit und physisches iPad getrennt aus. Die Browserfreigabe für den Release-Kandidaten erfordert die geforderten Chromium- und WebKit-Läufe auf dem integrierten Stand.
4. Nutze verfügbare native Agentenfunktionen und dokumentiere die tatsächlich eingesetzten Rollen. Fehlt eine Laufzeitfunktion, erfolgt die fachliche Gegenprüfung im vorhandenen Umfeld und die verbleibende Grenze wird ausdrücklich ausgewiesen. [Kommunikation und bisherige Gegenprüfungen](docs/MULTI_AGENT.md).
