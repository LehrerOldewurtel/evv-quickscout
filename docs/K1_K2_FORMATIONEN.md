# K1- und K2-Formationen

Die Vorlagen sind aus den 5:1-Regelpositionen und Blockaufgaben des [Masterplaybook-Seeds](../data/formationen_5_1.seed.json) abgeleitet. Die [ausgearbeiteten Vorlagen](../data/formationen_5_1.json) enthalten die sechs K1-Läufer in der kanonischen 5:1-Rollenfolge sowie die vier K2-Staffelungen. Alle Feldkoordinaten liegen im Intervall 0 bis 1. Von der eigenen Grundlinie aus gesehen steht `x = 0` für die linke Seitenlinie. `y = 0` liegt am Netz.

## Läufer und Annahme

Die Läuferbezeichnung folgt der **aktuellen Regelposition des Zuspielers** von I = P1 bis VI = P6. Die App-Rotation R1 bis R6 beschreibt den Drehschritt relativ zur Startaufstellung. Läufer und App-Rotation können deshalb unterschiedliche Werte anzeigen. Die Vorlagenlogik erhält die aktuellen Satzrollen pro Regelposition. Eine Teamaufstellung muss für diese Berechnung nicht dupliziert werden.

Die Annahme wird um die beiden Außenangreifer und einen dritten geeigneten Hinterfeldspieler gestaffelt. Ein tatsächlich eingesetzter Libero hat Vorrang. Die Positionsvorschau erfasst dabei keinen Libero-Einsatz. Ohne Libero wird in der Regel der Hinterfeld-Mittelblocker eingesetzt. Vorder- und Hinterreihe werden gestaffelt und der Zuspieler wird aus dem Annahmekorridor zum Zuspielziel geführt. Die Zielstellung für Zuspiel und Angriff ist eine zweite Koordinatenebene. Die Anwendung der Vorlage verändert keine Rotation oder Spielerzuordnung.

Die Overlap-Prüfung prüft in der Annahme die Links-Rechts-Reihenfolge P4/P3/P2 und P5/P6/P1 sowie P4 vor P5, P3 vor P6 und P2 vor P1. Sie prüft auch den gültigen Koordinatenbereich. Maßstab sind normierte Markermittelpunkte. Reale Fußpositionen zum Aufschlagkontakt und wettbewerbsspezifische Ausnahmen werden damit nicht abgebildet. Die Vorlagen sind eigene Trainerentwürfe und brauchen vor dem Halleneinsatz eine Praxisprüfung.

## K2 gegen vier Angriffswege

| Angriff des Gegners | Block | Nahsicherung | Hinterfeld |
|---|---|---|---|
| IV | P2 und P3 | P4 | P1 Linie, P5 Diagonale, P6 tief |
| II | P3 und P4 | P2 | P5 Linie, P1 Diagonale, P6 tief |
| III | P3 | P2 und P4 | P1 und P5 beidseitig, P6 tief |
| Hinterfeld I | P3 und P4 | P2 | P1, P5 und P6 als Feldabwehr |

Die K2-Staffelungen sind editierbare Trainerpräferenzen für Regelpositionen. Die reale Zuordnung folgt der aktuellen Rotation und Aufstellung. Der Validator wird für die Vor-Aufschlag-Stellung eingesetzt. K2 und die K1-Zielstellung nach dem Aufschlag unterliegen dieser Vorlageprüfung nicht.

## Testnachweis

`node --test tests/formationen.test.js` bestätigt vor dem UI-Einbau alle sechs Läufer einschließlich Annahmestaffelung und getrenntem Zuspielweg. Geprüft werden auch der tatsächliche Hinterfeld-Libero, fehlerhafte Overlap-Beispiele und die Übereinstimmung der vier K2-Blockzuordnungen mit dem Seed. Die Tests vergleichen die JSON-Vorlagen mit den Laufzeitfunktionen. `node --test tests/formation-seed.test.js` prüft zusätzlich die ursprüngliche Rollenrotation und deren konservative Startkoordinaten.
