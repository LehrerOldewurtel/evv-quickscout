# Zuspiel- und Dankeball-Auswertung

Beim Erfassen eines Zuspiels ist der aktive Zuspieler vorausgewählt, sobald die Satzrolle eindeutig ist und der Spieler den ersten Kontakt in dieser Aktion nicht selbst hatte. Vor der Zielwahl kann die Auswahl auf einen anderen Feldspieler oder auf „Unbekannt“ gesetzt werden. Das Ziel bestätigt die angezeigte Person und protokolliert beides im selben Zuspielereignis. Vorhandene Ereignisse ohne Spieler-ID bleiben unter „Unbekannt“ auswertbar.

Die Auswertung folgt der gewählten Satz- oder Matchansicht. Die Filter „Zuspieler“ und „Rallyestart“ wirken gemeinsam. K1 und K2 beschreiben das Aufschlagrecht zu Beginn der Rallye. Zuvor gespeicherte Rallyes ohne dieses Feld können dafür ihre ausdrücklich protokollierte Phase verwenden.

| Kennzahl | Zähler | Nenner |
|---|---|---|
| Passverteilung | Dokumentierte Zuspiele je Ziel IV, III, II und Hinterfeld | Zuspiele mit dokumentiertem Ziel im gewählten Filter |
| Mitte nach Annahme | Erste dokumentierte Zuspiele auf III innerhalb der Annahmeaktion | Erste dokumentierte Zuspiele aller Ziele derselben Annahmequalität. Eine neue Ballbesitzphase beendet die Zuordnung zur vorherigen Annahme. |
| Angriffspunkte | KILL und BLOCK_OUT aus dem direkt zugehörigen dokumentierten Angriff je Ziel | Zugehörige Angriffe mit ausdrücklich dokumentiertem Ergebnis |
| Angriffsfehler | ERROR und BLOCKED aus dem direkt zugehörigen dokumentierten Angriff je Ziel | Zugehörige Angriffe mit ausdrücklich dokumentiertem Ergebnis |
| Organisierter Erstangriff nach Dankeball | Chancen, bei denen der erste Angriff dieser Ballbesitzphase einem dokumentierten Zuspiel folgt | Alle ausdrücklich dokumentierten gegnerischen Dankebälle |
| Direkter Angriffspunkt nach Dankeball | Organisierte Erstangriffe mit sofortigem Angriffspunkt | Alle ausdrücklich dokumentierten gegnerischen Dankebälle |
| Späterer Rallyegewinn | Chancen ohne direkten Angriffspunkt, deren Rallye später EVV gewinnt | Alle ausdrücklich dokumentierten gegnerischen Dankebälle |
| Rallye gewonnen | Chancen in Rallyes, die EVV gewinnt | Alle ausdrücklich dokumentierten gegnerischen Dankebälle |

Die Anzeigestufen leiten sich aus der Abstufung im bestehenden Scouting ab. A3 steht für A+, A2 für A~ und A1 für A−. A0 beendet die Annahme mit direktem Fehler und kommt in den Zuspiel-Nennern nicht vor. Die Treffer- und Fehlerquoten enthalten das dokumentierte Angriffsergebnis. Eine Einstufung der technischen Zuspielqualität ist daraus nicht ableitbar.

Ein gegnerischer Notball (`CUT`) und ein vom EVV übers Netz gespielter Dankeball sind keine gegnerischen Dankeball-Chancen für EVV. Gewinnquoten sind chancenbezogen, sodass zwei Chancen desselben Ballwechsels bei einem EVV-Gewinn beide in den Gewinnzähler eingehen. Ein direkter Punkt gehört nur zu der Chance, aus deren Ballbesitzphase der zugeordnete erste Angriff stammt.

Bei D0 kann ein direkter Abwehrfehler oder eine fortgesetzte Rallye dokumentiert werden. Der direkte Fehler enthält das Abwehrereignis und das tatsächliche Rallyeergebnis. So entsteht kein zusätzlicher Angriffsversuch. `Undo` nimmt die ohnehin gemeinsam gespeicherte Rallye mitsamt den daraus abgeleiteten Kennzahlen zurück.

Die [Node-Tests](../tests/scouting-analysis.test.js) prüfen die Zähler, Nenner, Auswirkung späterer Ballbesitzphasen, einzelne Spieler, fehlende Angaben und Altspielstände. Der Matchplan verwendet dieselben Kennzahlen aus `EVV_SCOUTING.summarize()`.

## Gegnerstatistik

- Die Spielerzeilen folgen der gespeicherten `playerId`. Nach einer Trikotkorrektur zeigt die Statistik die aktuelle Nummer. Die bei der Aktion erfasste Nummer bleibt im Protokoll erhalten. Bei gleichzeitigen Korrekturen werden die Annahme-, Zuspiel- und Liberoangaben aus dem Setup in einem Schritt aktualisiert.
- Aktionen ohne ID bleiben nach der damals erfassten Nummer gruppiert. Eine zufällige Übereinstimmung mit einer heutigen Trikotnummer reicht für eine nachträgliche Zuordnung nicht aus. Aktionen ohne Nummer und ID fließen nur in die Mannschaftswerte ein.
- Die positive Annahmequote teilt A2 und A3 durch alle mit A0 bis A3 bewerteten Annahmen. Ohne Bewertung erscheint „–“. Der Verlauf zeigt die gewonnenen unter den letzten maximal fünf entschiedenen Rallyes. Vor der ersten Rallye erscheint „–“.
- Ein erfasster Gegnerangriff zählt auch bei Abwehr oder Blockberührung. In älteren Rallyes ohne Angriffsaktion zählen ausdrücklich protokollierte abgewehrte Angriffe und ein möglicher abschließender Gegnerangriff. Ein Zuspielziel belegt keine Spieleridentität.
- „Gegner AF“ protokolliert einen Aufschlagfehler des Gegners auf P1. Quick-Punkte erzeugen keine Aufschlagaktion. Strafpunkte und reine Spielstandkorrekturen erzeugen keine Rallye und beeinflussen weder die Annahmequote noch die K1- und K2-Stichproben.

Die [Browserprüfungen](../tests/browser.test.cjs) decken Nummernkorrektur und -tausch, Reload, Undo, alte und unvollständige Aktionen, kurze Verläufe, mehrfache Angriffe und die Zuordnung des Aufschlags nach einem Strafpunkt ab.
