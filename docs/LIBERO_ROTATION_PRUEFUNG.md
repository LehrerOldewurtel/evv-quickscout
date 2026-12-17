# Prüfung von Rotation und Libero

Ausgangspunkt ist QuickScout `7.19.0-k1-auto-mb` aus Commit `f6b316bfbbcf30d4758fc954ef006bff59a1fc9e`.

## Befunde und Änderungen

| Befund in der Basis | Änderung |
| --- | --- |
| Ein gemeldeter Libero konnte allein beim Öffnen der Annahmeansicht aufs Feld gelangen. Kopfzeile und aktive Sechs konnten dadurch zunächst voneinander abweichen. | Ansichten und Vorschläge lesen den Feldzustand. Ein Eintritt wird über die Startaufstellung oder in K1/K2 ausdrücklich erfasst. |
| Die Automatik setzte den ersten gemeldeten Libero auch bei „Kein Libero“ ein und ignorierte ausgewählte Außenangreifer. | Die Registrierung ist unabhängig vom Einsatz. Das Menü bietet berechtigte Feldspieler auf P1, P5 und P6 an und sortiert Mittelblocker zuerst. P1 bleibt beim eigenen Aufschlag für den regulären Aufschläger reserviert. |
| Eine geänderte Auswahl konnte einen Libero ohne Ersetzungshistorie auf eine andere Rotationsstelle setzen. | Erfasst werden Eintritt, Rückkehr und Wechsel zwischen L1 und L2 mit Spieler, Ersatzpartner, Satz, Spielstand, Rotation und Position. L1 und L2 können dieselbe Rotationsstelle übernehmen. Eine andere Rotationsstelle erfordert zuerst die Rückkehr des ursprünglichen Feldspielers. |
| Es gab keine Prüfung des Ballwechselabstands. | Zwischen zwei bestätigten Libero-Ersetzungen muss ein abgeschlossener Spielzug liegen. Ein offizieller Strafpunkt erfüllt diese Bedingung, eine reine Punktkorrektur lässt sie unverändert. |
| Die Berechtigung bei einer Rotation konnte den Libero ohne dokumentierte Bestätigung wechseln. | Wird die aktuelle Rotationsstelle unzulässig, markiert die Anwendung die Rückkehr als fällig. Die nächste Rallye lässt sich nach Bestätigung erfassen. Ein auf diese Weise fälliger Vorgang ist bis zur Bestätigung kein Ereignis. |
| Die Grundrotation des EVV war korrekt. | Automatisiert geprüft sind R5 → R6 → R1 → R2 → R3 → R4 → R5 nach EVV-Sideout sowie sechs eindeutige Spieler pro Rotation. |

Die Regelgrundlage für diese Prüfung sind FIVB-Hallenvolleyballregeln 7.6 (Rotation), 15.6 (reguläre Wechsel) und 19.3 (Libero-Regeln und Ersetzungen). Die Mittelblocker-Priorisierung und die vier auswählbaren Annahmespieler beim Live-Scouting sind Mannschafts- beziehungsweise Produktentscheidungen. Die geplanten taktischen K1-Vorlagen mit zwei bis drei Annahmespielern sind ein eigener Anwendungsfall.

## Reproduzierbare Tests

- `node TEST_LIBERO_ROTATION.js` prüft alle sechs Rotationen, Hinterfeldvorschläge für beide Mittelblocker, P1 bei eigenem und gegnerischem Aufschlag, Start ohne Libero, tatsächlich bestätigte Ersetzungen, Wechsel L1 ↔ L2, Ersetzungspartner, Ballwechselabstand, Rückkehr, Undo, Reload und sechs eindeutige Spieler.
- `node TEST_V792_ROLLEN.js` prüft die freie Rollenwahl, Doppelbelegung, Angriffswege sowie die Zulässigkeit der Libero-Ersetzung auf regulären Hinterfeldpositionen.
- `node TEST_PAKET_1_2.js` prüft ergänzend Rotationsfolge, Regelpositionen, Angriff, Satzgrenzen und Grundfunktionen.

## Weiterentwicklung und offene Anforderungen

- Die zweite Entwicklungsphase ergänzt für den [Gegner](GEGNER_AUFSTELLUNG.md) zwei Liberos, bestätigte Ersetzungen und Rückkehr sowie eigene Historie und Ballwechselabstand.
- Die taktische Feldvorschau zeigt die tatsächliche Besetzung der aktuellen Rotation. Andere Läufer sind eine Vorschau der Feldspieler, wodurch keine weiteren Libero-Ereignisse entstehen. Bestehende importierte Einsätze bleiben als aktueller Zustand erhalten, soweit sie regeltechnisch darstellbar sind. Für sie wird keine nachträgliche Ersetzungshistorie erzeugt.

## Strafpunkte und Spielunfähigkeit ab dev.3

Im Menü **± Punkt** lassen die vier Korrekturtasten Aufschlag, Rotation und Ballwechselstatistik unverändert. **Strafpunkt für EVV** und **Strafpunkt für Gegner** bezeichnen die Mannschaft, die Punkt und Aufschlag erhält. Bei Aufschlagwechsel rotiert nur diese Mannschaft. Satz- und Matchende folgen dem neuen Punktestand. Im Verlauf unter „Strafpunkte und Korrekturen“ ist der Vorgang getrennt von den Rallyes sichtbar. [Touch-Ansicht](qa/screenshots/strafpunkt-touch.png)

Wird ein Libero dabei von P5 nach P4 gedreht, ist die Rückkehr seines Feldspielers sofort zulässig und vor der nächsten Rallye erforderlich. Der Strafpunkt zählt für die Wartezeit beider Mannschaften, auch bei einer freiwilligen Ersetzung. Eine bestätigte Rückkehr verbraucht für ihr Team den Abstand zur vorigen Ersetzung. Für die nächste freiwillige Ersetzung dieser Mannschaft ist ein weiterer abgeschlossener Spielzug erforderlich. Undo nimmt die Rückkehr und anschließend den Strafpunkt einzeln zurück. Eine Korrektur des Zahlenstands löst keine solche Freigabe aus.

Unter **Spielunfähigkeit erfassen** kann ein aktiver Libero sofort durch seinen Feldspieler oder den anderen verfügbaren Libero ersetzt werden. Die ausgefallene Person bleibt über Reload und Satzwechsel bis zum Spielende gesperrt. Eine irrtümliche Meldung lässt sich als letztes Ereignis mit Undo zurücknehmen. Diese Vorgänge verbrauchen keinen regulären Spielerwechsel. [Touch-Ansicht](qa/screenshots/libero-spielunfaehigkeit-touch.png)

[Automatisierte Sonderfälle](../tests/libero-injury.test.js) und [Chromium](../tests/browser.test.cjs) prüfen beide Mannschaften, auch Ausfall auf P5, anschließende Strafrotation, Pflichtrückkehr, Reload und dreifaches Undo. Maßgeblich sind 6.1.3 und 19.3.2.1 der FIVB-Hallenregeln 2025–2028, englische Ausgabe v05, gedruckte Seiten 22 und 43. Die geprüfte PDF-Ausgabe stammt aus einem öffentlichen Spiegel. [FIVB-Hallenregeln 2025–2028](https://github.com/jarkko/beach-volleyball-rules-fi/blob/22d6b8c53b9ce9e2edbb46535b56e26197f2c004/documents/english/FIVB-Volleyball_Rules2025_2028-EN-v05.pdf)

## Neubenennung ab dev.5

Der Libero-Dialog bietet für beide Teams eine Neubenennung an, wenn der einzige oder letzte verfügbare Libero dauerhaft ausfällt. Bei einem akuten Ausfall auf dem Feld kann die neue Person direkt für denselben Ersetzungspartner übernehmen. Ist der Feldspieler bereits zurück oder fällt der letzte Libero auf der Bank aus, lässt sich die Neubenennung separat erfassen. Der normale Abstand zwischen zwei bestätigten Ersetzungen gilt weiter.

Zur Auswahl stehen erfasste Feldspieler mit bekannter Trikotnummer, die derzeit auf der Bank sind. Die erfassende Person bestätigt den Eintrag im Spielbericht und die Meldung bei der Spielleitung. Die Neubenennung wird mit Spieler-ID und Trikotnummer protokolliert. Der neue Libero bleibt bis zum Spielende für reguläre Wechsel und die Startsechs gesperrt. Wiederholte Neubenennungen, Undo, Reload und Satzwechsel werden unterstützt. Frühere Wechselpaare, Satzrollen und Wechselzähler bleiben erhalten.

Ein bislang unbekannter Ersatzspieler der Gegnerbank kann direkt im Dialog zur Neubenennung erfasst werden. Die App verlangt eine bekannte, eindeutige Trikotnummer aus dem Spielbericht und die Bestätigung der Meldung. Sie vergibt eine stabile Spieler-ID. Undo nimmt bei dieser Aktion auch die neu erfasste Kaderzeile zurück.

## Hinausstellung bis Satzende

Der Libero-Dialog führt die Hinausstellung getrennt von der Spielunfähigkeit. Bei einem Libero auf der Bank bleibt das Feld unverändert. Ist der Libero auf dem Feld, kehrt der Ersetzungspartner sofort zurück oder ein verfügbarer zweiter Libero übernimmt dieselbe Position. Die Hinausstellung ändert weder Spielstand noch Aufschlagrecht oder regulären Wechselzähler. Die Satzsperre endet mit dem Satz und ist im Ereignisprotokoll nachvollziehbar.

Beim einzigen noch für das Match berechtigten Libero erlaubt der Dialog eine bestätigte Neubenennung. Diese sperrt den ersetzten Libero bis Matchende. Eine direkte Übernahme ist möglich, wenn die Position zulässig ist. Nach einer bereits protokollierten Rückkehr des Feldspielers gilt für den späteren Eintritt der reguläre Ballwechselabstand. Die Sonderkonstellation zweier lediglich satzweise hinausgestellter Liberos bleibt für die fachliche Abnahme offen. [FIVB 2025–2028, Regeln 19.3.2, 19.4, 19.5 und 21.3.2.1](https://github.com/jarkko/beach-volleyball-rules-fi/blob/22d6b8c53b9ce9e2edbb46535b56e26197f2c004/documents/english/FIVB-Volleyball_Rules2025_2028-EN-v05.pdf) · [FIVB-Casebook, Fall 5.4](https://github.com/jarkko/beach-volleyball-rules-fi/blob/22d6b8c53b9ce9e2edbb46535b56e26197f2c004/documents/english/RulesOfTheGameVolleyball-Casebook_2024.pdf)

[Dialog zur Neubenennung](qa/screenshots/libero-neubenennung.png) · [Browserprüfung für beide Mannschaften](../tests/browser.test.cjs)
