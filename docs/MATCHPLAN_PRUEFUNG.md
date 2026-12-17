# Matchplan und Live-Pacer

Die Startwerte sind bearbeitbare Trainer-Vorschläge. Gespeicherte Ziele bleiben beim Satzwechsel und Neustart erhalten und sind im Match-Backup enthalten. Die Live-Leiste öffnet die Details zu Punktestand, K1, K2, Mitte bei A+, Dankeball oder aktueller Rotation. Der Matchplan zeigt den dokumentierten Zähler und Nenner je Quote. Die Mitte-Anzeige verwendet die Zahl eindeutig zugeordneter Zuspiele nach A+ und berechnet daraus die angestrebte Zahl an Mitte-Zuspielen.

## Berechnung

- Die Zielkurve ordnet Gegnerpunkten Sollpunkte für EVV zu. Sie beginnt bei null Gegnerpunkten, die Stützstellen müssen in beiden Achsen geordnet sein. Dazwischen interpoliert QuickScout linear und rundet auf ganze Punkte. Jenseits des letzten Stützpunkts gilt dessen Sollwert bis zur Aussetzung im Satzballbereich.
- Im 15er-Satz werden die Eingangs- und Zielachse proportional von 25 auf 15 Punkte umgerechnet. Bei 24 Gegnerpunkten im Normsatz beziehungsweise 14 im Entscheidungssatz endet der Sollvergleich. Bei beidseitigem Erreichen dieser Grenze erscheint „Verlängerung“. Die Punktzahl bleibt sichtbar.
- Der Startphasenvergleich verwendet den ersten in der Rallyehistorie gespeicherten Stand, an dem eine Mannschaft den einstellbaren Punktwert erreicht. Das Satzgewinnziel liest das Ergebnis des ersten Satzes. Eine Punktkorrektur pflegt den Spielstand und erzeugt keinen zusätzlichen Ballwechsel für die historische Startphasenmessung.
- Matchquoten beziehen sich auf die dokumentierten Ereignisse. Die Rotationsampel betrachtet die aktuelle EVV-Rotation im laufenden Satz und setzt eine ausreichende Stichprobe in beiden Aufschlagphasen voraus. Vor der einstellbaren Mindeststichprobe bleiben Kennzahlen neutral. Dankeball bewertet dokumentierte direkte Kills aus erfassten Chancen.

## Prüfung

`node --test tests/matchplan.test.js` deckt sechs Fälle ab. Geprüft sind Zielkurve und Validierung, Interpolation, Tie-Break-Skalierung und Verlängerung, Startphase und archivierter erster Satz, Mitte-Soll mit kleinen oder leeren Stichproben sowie der K1/K2-Nenner der aktuellen Rotation.

Der Chromium-Touchtest `node --test tests/matchplan-browser.test.cjs` prüft den Leisten-Detailpfad, den Fokus der geöffneten Kennzahl, die Formularvalidierung sowie die Weitergabe und sichtbare Anwendung der gespeicherten Trainerziele.

Der integrierte [Chromium-Test](../tests/browser.test.cjs) prüft in der App, dass eine geänderte Kurve sofort im Live-Pacer wirkt und mit einem Zielwert für Mitte A+ den Reload übersteht. Ein exportiertes Backup stellt die vorherige Kurve wieder her.
