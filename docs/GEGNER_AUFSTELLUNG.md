# Gegneraufstellung und Wechsel

Die Gegneraufstellung nutzt sechs feste Startplätze, eine davon abgeleitete aktuelle Feldbesetzung und stabile Spieler-IDs. Trikotnummern und Rollen lassen sich am Spieler korrigieren. Ist eine Nummer noch unbekannt, bleibt der Platz trotzdem in der Rotationsfolge erhalten. Ein eigener Sideout des Gegners verschiebt alle Plätze um eine Regelposition. Punktkorrektur verändert die Positionen nicht.

## Erfassung

- Unter **Aufstellung** einen Gegner-Kreis wählen oder das Gegnerfeld öffnen. In **Nummer / Rolle** können Angaben direkt auf dem Feld ergänzt werden.
- **Regulärer Wechsel** erfasst den Ersatzspieler mit Trikotnummer und vorgeschlagener Rolle. Ein Rückwechsel führt ausschließlich zum Startspieler desselben Wechselpaares. Pro Mannschaft gelten sechs reguläre Wechsel pro Satz. Bei aktiver Libero-Ersetzung ist zuerst die Rückkehr des Feldspielers zu bestätigen.
- **Libero verwalten** bietet bis zu zwei Meldungen. Bei der Auswahl eines Ersatzpartners stehen berechtigte Hinterfeldpositionen zur Verfügung. Mittelblocker werden im Vorschlag bevorzugt. P1 ist bei eigenem Aufschlag für den regulären Aufschläger reserviert. Eintritt, Rückkehr und Wechsel zwischen den beiden Liberos werden mit Satz, Spielstand, Position und Spieler-ID dokumentiert. Zwischen Ersetzungen ist ein abgeschlossener Ballwechsel erforderlich. Wenn die Position nach einer Rallye unzulässig wird, fordert die App vor der nächsten Rallye die Rückkehr an.
- Satzwechsel archivieren Besetzung, Wechsel und Libero-Ereignisse. Die bisherige Gegner-Startsechs ist vorausgewählt und kann im Abschnitt „Gegner-Startsechs anpassen“ mit bekannten Feldspielern neu zusammengestellt werden. Trikotnummern und Rollen können zwischen Rallyes weiter korrigiert werden.

Alte Daten werden anhand ihrer Positionsnummern und Rollen geladen. Übernommene Trikotnummern werden an die bisherigen Startplätze gebunden. Meldungen, deren Trikotnummer bereits einem Feldspieler zugeordnet ist, bleiben als Altangabe vorhanden und müssen im Libero-Dialog geklärt werden. Die App erzeugt keine nachträglichen Ersetzungen für Vorgänge, die im Backup fehlen. Sonderfälle wie eine durch Strafe ausgelöste Rotation und Ausnahmen wegen Spielunfähigkeit benötigen weiterhin eine wettbewerbsspezifische Umsetzung.

[Browser-Regressionsfall](../tests/browser.test.cjs) prüft in Chromium stabilen Wechselpartner über Sideout und Reload, L1→L2 nach Rallye, erzwungene Rückkehr und Undo des auslösenden Sideouts. Das Undo des letzten Gegnerwechsels und der letzten Ersetzung erhält spätere Trikotnummernkorrekturen am Kader. Der Lauf der [Zustandsregressionen](../tests/match-state.test.js) prüft unter anderem die Migration älterer Spielstände.
