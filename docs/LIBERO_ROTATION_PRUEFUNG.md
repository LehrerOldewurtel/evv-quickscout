# Prüfung von Rotation und Libero

Ausgangspunkt ist QuickScout `7.19.0-k1-auto-mb` aus Commit `f6b316bfbbcf30d4758fc954ef006bff59a1fc9e`.

## Befunde und Änderungen

| Befund in der Basis | Änderung |
| --- | --- |
| Ein gemeldeter Libero konnte allein beim Öffnen der Annahmeansicht aufs Feld gelangen. Kopfzeile und aktive Sechs konnten dadurch zunächst voneinander abweichen. | Ansichten und Vorschläge lesen den Feldzustand. Ein Eintritt wird über die Startaufstellung oder in K1/K2 ausdrücklich erfasst. |
| Die Automatik setzte den ersten gemeldeten Libero auch bei „Kein Libero“ ein und ignorierte ausgewählte Außenangreifer. | Die Registrierung ist unabhängig vom Einsatz. Das Menü bietet berechtigte Feldspieler auf P1, P5 und P6 an und sortiert Mittelblocker zuerst. P1 bleibt beim eigenen Aufschlag für den regulären Aufschläger reserviert. |
| Eine geänderte Auswahl konnte einen Libero ohne Ersetzungshistorie auf eine andere Rotationsstelle setzen. | Erfasst werden Eintritt, Rückkehr und Wechsel zwischen L1 und L2 mit Spieler, Ersatzpartner, Satz, Spielstand, Rotation und Position. L1 und L2 können dieselbe Rotationsstelle übernehmen. Eine andere Rotationsstelle erfordert zuerst die Rückkehr des ursprünglichen Feldspielers. |
| Es gab keine Prüfung des Ballwechselabstands. | Zwischen zwei bestätigten Libero-Ersetzungen muss ein Ballwechsel liegen. Eine reine Punktkorrektur zählt dabei nicht. |
| Die Berechtigung bei einer Rotation konnte den Libero ohne dokumentierte Bestätigung wechseln. | Wird die aktuelle Rotationsstelle unzulässig, markiert die Anwendung die Rückkehr als fällig. Die nächste Rallye lässt sich nach Bestätigung erfassen. Ein auf diese Weise fälliger Vorgang ist bis zur Bestätigung kein Ereignis. |
| Die Grundrotation des EVV war korrekt. | Automatisiert geprüft sind R5 → R6 → R1 → R2 → R3 → R4 → R5 nach EVV-Sideout sowie sechs eindeutige Spieler pro Rotation. |

Die Regelgrundlage für diese Prüfung sind FIVB-Hallenvolleyballregeln 7.6 (Rotation), 15.6 (reguläre Wechsel) und 19.3 (Libero-Regeln und Ersetzungen). Die Mittelblocker-Priorisierung und die vier auswählbaren Annahmespieler beim Live-Scouting sind Mannschafts- beziehungsweise Produktentscheidungen. Die geplanten taktischen K1-Vorlagen mit zwei bis drei Annahmespielern sind ein eigener Anwendungsfall.

## Reproduzierbare Tests

- `node TEST_LIBERO_ROTATION.js` prüft alle sechs Rotationen, Hinterfeldvorschläge für beide Mittelblocker, P1 bei eigenem und gegnerischem Aufschlag, Start ohne Libero, tatsächlich bestätigte Ersetzungen, Wechsel L1 ↔ L2, Ersetzungspartner, Ballwechselabstand, Rückkehr, Undo, Reload und sechs eindeutige Spieler.
- `node TEST_V792_ROLLEN.js` prüft die freie Rollenwahl, Doppelbelegung, Angriffswege sowie die Zulässigkeit der Libero-Ersetzung auf regulären Hinterfeldpositionen.
- `node TEST_PAKET_1_2.js` prüft ergänzend Rotationsfolge, Regelpositionen, Angriff, Satzgrenzen und Grundfunktionen.

## Weiterentwicklung und offene Anforderungen

- Die zweite Entwicklungsphase ergänzt für den [Gegner](GEGNER_AUFSTELLUNG.md) zwei Liberos, bestätigte Ersetzungen und Rückkehr sowie eigene Historie und Ballwechselabstand.
- Sonderfälle des relevanten Wettbewerbs für den Ballwechselabstand, insbesondere eine durch Strafe ausgelöste Rotation des Liberos auf P4 und die Spielunfähigkeit eines aktiven Liberos, sind nicht als eigene Erfassungsvorgänge umgesetzt.
- Die taktische Feldvorschau zeigt die tatsächliche Besetzung der aktuellen Rotation. Andere Läufer sind eine Vorschau der Feldspieler, wodurch keine weiteren Libero-Ereignisse entstehen. Bestehende importierte Einsätze bleiben als aktueller Zustand erhalten, soweit sie regeltechnisch darstellbar sind. Für sie wird keine nachträgliche Ersetzungshistorie erzeugt.
