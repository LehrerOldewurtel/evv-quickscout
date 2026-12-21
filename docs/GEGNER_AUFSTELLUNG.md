# Gegneraufstellung und Wechsel

Die Gegneraufstellung nutzt sechs feste Startplätze, eine davon abgeleitete aktuelle Feldbesetzung und stabile Spieler-IDs. Trikotnummern und Rollen lassen sich am Spieler korrigieren. Ist eine Nummer noch unbekannt, bleibt der Platz trotzdem in der Rotationsfolge erhalten. Ein eigener Sideout des Gegners verschiebt alle Plätze um eine Regelposition. Punktkorrektur verändert die Positionen nicht.

## Aufstellungskarte (dev.14a)

Standardweg vor jedem Satz. Das Raster zeigt den Gegner so, wie der Coach ihn von der EVV-Seite über das Netz sieht, passend zur Spiegelung im Live-Feld (`mirrorOpponent`): hinten I · VI · V mit Gegner-P1 oben links, vorne II · III · IV, Netz unten. Die Positionen entsprechen den Plätzen I–VI der offiziellen Aufstellungskarte.

1. Nummern über den eigenen Nummernblock: zweistellige Nummern springen selbst weiter, einstellige mit „weiter“. Reihenfolge I → VI → Libero.
2. Danach den Zuspieler antippen. Im 5-1 folgen in Aufschlagreihenfolge Außen, Mitte, Diagonal (gegenüber dem Zuspieler), Außen, Mitte. Der Umschalter 4-2 setzt zwei gegenüberliegende Zuspieler. „Rollen anpassen“ ändert einzelne Rollen.
3. Abwehrpositionen ergeben sich aus den Rollen (`defenseMap`). Ausnahmen je Spieler über „Gegner schnell erfassen“.

| Zuspieler auf | P1 | P2 | P3 | P4 | P5 | P6 |
|---|---|---|---|---|---|---|
| I | Z | AA | MB | D | AA | MB |
| II | MB | Z | AA | MB | D | AA |
| III | AA | MB | Z | AA | MB | D |
| IV | D | AA | MB | Z | AA | MB |
| V | MB | D | AA | MB | Z | AA |
| VI | AA | MB | D | AA | MB | Z |

Ohne Gegnerdaten startet der Satz mit offenen Plätzen. Im Spiel öffnet jeder Platz der Gegnersechs die Karte. Eine nachgetragene Nummer gehört zur selben Spieler-ID und gilt damit für alle bisherigen Kontakte. Beim nächsten Satz ist die Karte mit der Startaufstellung, den Rollen und dem Libero des Vorsatzes vorbelegt.

## Erfassung

- Unter **Aufstellung** einen Gegner-Kreis wählen oder das Gegnerfeld öffnen. In **Nummer / Rolle** können Angaben direkt auf dem Feld ergänzt werden.
- **Regulärer Wechsel** erfasst den Ersatzspieler mit Trikotnummer und vorgeschlagener Rolle. Ein Rückwechsel führt ausschließlich zum Startspieler desselben Wechselpaares. Pro Mannschaft gelten sechs reguläre Wechsel pro Satz. Bei aktiver Libero-Ersetzung ist zuerst die Rückkehr des Feldspielers zu bestätigen.
- **Libero verwalten** bietet bis zu zwei Meldungen. Bei der Auswahl eines Ersatzpartners stehen berechtigte Hinterfeldpositionen zur Verfügung. Mittelblocker werden im Vorschlag bevorzugt. P1 ist bei eigenem Aufschlag für den regulären Aufschläger reserviert. Eintritt, Rückkehr und Wechsel zwischen den beiden Liberos werden mit Satz, Spielstand, Position und Spieler-ID dokumentiert. Zwischen freiwilligen Ersetzungen ist ein abgeschlossener Spielzug erforderlich. Ein offizieller Strafpunkt zählt dazu. Wenn die Position nach einer Rallye unzulässig wird, fordert die App vor der nächsten Rallye die Rückkehr an.
- Satzwechsel archivieren Besetzung, Wechsel und Libero-Ereignisse. Die bisherige Gegner-Startsechs ist vorausgewählt und kann im Abschnitt „Gegner-Startsechs anpassen“ mit bekannten Feldspielern neu zusammengestellt werden. Trikotnummern und Rollen können zwischen Rallyes weiter korrigiert werden.

Alte Daten werden anhand ihrer Positionsnummern und Rollen geladen. Übernommene Trikotnummern werden an die bisherigen Startplätze gebunden. Meldungen, deren Trikotnummer bereits einem Feldspieler zugeordnet ist, bleiben als Altangabe vorhanden und müssen im Libero-Dialog geklärt werden. Die App erzeugt keine nachträglichen Ersetzungen für Vorgänge, die im Backup fehlen. Die [Regelprüfung](LIBERO_ROTATION_PRUEFUNG.md) beschreibt die beiden implementierten Ausnahmen bei Strafrotation und Spielunfähigkeit sowie die verbleibenden Fachfragen. Die [Gegnerstatistik](SCOUTING_ANALYSE.md) führt Aktionen derselben Spieler-ID über Nummernkorrekturen hinweg zusammen.

[Browser-Regressionsfall](../tests/browser.test.cjs) prüft in Chromium stabilen Wechselpartner über Sideout und Reload, L1→L2 nach Rallye, erzwungene Rückkehr und Undo des auslösenden Sideouts. Das Undo des letzten Gegnerwechsels und der letzten Ersetzung erhält spätere Trikotnummernkorrekturen am Kader. Der Lauf der [Zustandsregressionen](../tests/match-state.test.js) prüft unter anderem die Migration älterer Spielstände.
