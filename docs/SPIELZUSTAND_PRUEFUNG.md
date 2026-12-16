# Prüfung von Spielzustand und Persistenz

Ausgangsstand ist Git-Commit `f6b316b` mit QuickScout `7.19.0-k1-auto-mb`.

## Reparierte Fehler

| Reproduktion im Ausgangsstand | Verhalten auf dem Entwicklungsbranch |
|---|---|
| Nach einer Rally den Spielstand korrigieren, anschließend Undo drücken. Die Korrektur hatte keinen eigenen Historieneintrag. | Eine manuelle Punktkorrektur erhält beide Rotationen, Aufschlagrecht und Rallystatistik. Sie erzeugt ein Korrekturereignis mit altem und neuem Spielstand und kann über Undo zurückgenommen werden. Der Satzabschluss wird neu berechnet. |
| Nach einer Rally eine Auszeit oder einen Wechsel erfassen, anschließend Undo drücken. Der alte Rally-Snapshot konnte das spätere Ereignis und weitere Änderungen zurücksetzen. | Das Undo setzt den Spielstand, die betroffenen Rally-/Zonendaten und den vorherigen Liberozustand zurück. Ein späteres bestätigtes Spielereignis sperrt das Undo der älteren Rally. Eine Punktkorrektur bleibt möglich. Coach-Notizen und taktische Einstellungen werden vom Rally-Undo nicht zurückgesetzt. |
| Eine Rally mit Zielzone erfassen oder Sprach-Undo in historischer Ansicht bestätigen. | Rally und Zielmarkierung werden gemeinsam gespeichert und rückgängig gemacht. Sprach- und Tasten-Undo verwenden dieselbe LIVE-Prüfung. Das Schließen der Zielzonenauswahl verwirft die ausstehende Markierung. |
| Der Gegner gewinnt einen Ballwechsel bei EVV-Aufschlag. Der Ausgangsstand zählte nur die EVV-Rotation. | Beide Teams haben einen eigenen Rotationsstand. Nur das Team, das durch Punktgewinn das Aufschlagrecht übernimmt, rotiert. Beim Satzwechsel beginnt der Gegner wieder auf R1. |
| Viele Rallyes erfassen, anschließend lokalen Stand oder Backup speichern. Jeder Undo-Eintrag hielt eine Kopie der bisherigen Rallyhistorie und weiterer Daten. | Undo speichert den Zustand vor der Aktion und die Längen der betroffenen Protokolle. Speicherbedarf und Dateigröße der Undo-Historie wachsen linear mit der Zahl der Aktionen. |
| Einen alten oder fehlerhaften Spielstand laden. Lokaler Stand und Backup hatten unterschiedliche Prüfungen. | Beide Wege prüfen und migrieren denselben Spielstand. Die aktuelle Position alter Gegnernummern bleibt beim Laden erhalten. Ein nicht lesbarer lokaler Stand bleibt bis zu einem bestätigten Neustart oder gültigen bestätigten Import gespeichert. |

## Nachweis

- `node --test tests/match-state.test.js` bestand mit neun Tests. Erfasst sind Sideout und R6/R1, atomare Zielmarkierung, Rücknahme einer Punktkorrektur, Auszeit als spätere Undo-Grenze, Wiederöffnung eines Satzes, Migration eines alten Undo-Eintrags, fehlerhafter Import und beschädigte lokale Daten sowie Backup und Reload.
- Die funktionale Gegenprüfung erzeugte den alten Spielstand mit der unveränderten App aus `f6b316b`. Drei Rallyes mit Wechsel des Aufschlagrechts führten nach Laden und Undo auf dem Entwicklungsbranch wieder zu R2 und zum ursprünglichen aktiven Dirk-Ersatz.
- `git diff --check` meldete bei Abschluss der technischen Prüfung keine Formatfehler.

## Offen

- Die Zeitfolge späterer realer Ereignisse lässt sich aus einem nachträglich korrigierten Rally-Sieger nicht sicher ableiten. Deshalb bleibt eine ältere Rally nach einer späteren Auszeit, einem Wechsel oder einer Libero-Ersetzung gegen Undo gesperrt. Rücknahme und Neubewertung ganzer Ereignisfolgen brauchen einen eigenen Eingabefluss.
- Ein älteres Backup ohne Gegnerrotation beginnt mit R1 als Referenz für die damals eingetragenen Positionen. Frühere gegnerische Startaufstellungen lassen sich aus diesen Daten nicht sicher rekonstruieren.
- Die fachliche Validierung der Sprachbefehle übernimmt weiterhin nicht alle Prüfungen des Detailflusses. Insbesondere Aufschlagphase und erlaubter Angriffsweg müssen dort noch mit der regulären Erfassung abgeglichen werden.
