# EVV QuickScout dev.9.1 für die Halle

## Am iPad über den Raspberry Pi öffnen

1. Entpacke das dev.9.1-ZIP auf dem Pi in einen eigenen Ordner. Öffne dort ein Terminal. `index.html` muss in diesem Ordner liegen.
2. Starte `python3 -m http.server 8789 --bind 0.0.0.0`. Mit `hostname -I` siehst du die lokale IP des Pi.
3. Öffne am iPad im selben WLAN `http://<IP-des-Pi>:8789/`. Im Spielkopf steht **V7.19.1-qs2-dev.9.1**. Lass den Pi während der Erfassung laufen. Eine HTTPS-Adresse ermöglicht den Offline-Start per Service Worker.

## Satz 2 gegen Schmidt eingeben

Der Direktlink öffnet auf demselben iPad einen eigenen Spielstand für TUS Schmidt. Im Hauptlink ist das bisherige Spiel weiterhin erreichbar. Im Direktlink führt **Mehr → Bisheriges Spiel** dorthin zurück. [TUS Schmidt · Satz 2 vorbereiten](https://lehreroldewurtel.github.io/evv-quickscout/spiel.html?spiel=tus-schmidt&gegner=TUS%20Schmidt&satz=2)

Der Einstieg in Satz 2 funktioniert auch bei 0:0 mit offenem ersten Satz. Trage ein bekanntes Endergebnis von Satz 1 im Bereich **Satz 1 · nur Ergebnis** ein, wenn du es in der Satzwertung brauchst. Den vollständigen ersten Satz übernimmst du über **Mehr → Import** mit deinem Schmidt-Export.

1. Wenn du Satz 1 bereits erfasst hast, exportiere den Spielstand vom bisherigen iPad-Browser über **Mehr → Export**. Öffne diese JSON-Datei in dev.9 über **Mehr → Import**.
2. Tippe am Satzende auf **Nächsten Satz vorbereiten**. Die Startsechs aus Satz 1 ist der Vorschlag. Stelle Spieler und Rotation ein und wähle den ersten Aufschlag. Bei R2 zeigen die Plätze am Feld direkt die gewählte Rotation. In der Vorschau stehen Aufschläger und P1 der eröffnenden Mannschaft sowie P2 der annehmenden Mannschaft.
3. Tippe **Satz starten**. Reguläre Wechsel und Auszeiten bleiben direkt erreichbar. Die Libero-Automatik erfasst bei eindeutiger Aufstellung den Ein- und Austritt zusammen mit dem Ballwechsel. **Undo** nimmt diese Buchung gemeinsam zurück.
4. Bei einer falschen Aufstellung hilft **Mehr → Satzaufstellung korrigieren**. Für eine aus der Spielhistorie eindeutig ableitbare Aufschlagfolge steht dort eine Vorschau zur rückwirkenden Korrektur bereit.
5. Über **Mehr → Export** sicherst du das Spiel in „Dateien“.

## Scouting und Training

- **Annahme.** Der gewählte Spieler bringt seine offizielle Regelposition, Rotation und Rolle zum Zeitpunkt des Ballwechsels mit. Die tatsächliche Kontaktzone und eine beobachtete Naht kannst du bei Bedarf am Feld markieren. A0–A3 lassen sich direkt erfassen.
- **Aufschlag und Eigenfehler.** Aus und Netz sind für beide Teams direkt erfassbar. Ein bewusst erfasster Eigenfehler am Angriff oder über **Mehr → Eigenfehler** erscheint für das betroffene Team im Bericht. Quick-Punkte und A0 ohne weitere Einordnung zählen als Fälle mit fehlender Ursache.
- **Abwehr.** Unter **Taktik → Abwehrschema** wird die Sechs für den gewählten Angriffsort aufgestellt. Vorne stehen D oder Z auf II, MB auf III und AA auf IV. Spieler lassen sich ziehen. **AA ↔ L** tauscht ihre Abwehrpositionen im Hinterfeld. Speichere eine brauchbare Variante für denselben Angriffsort. Aus dem laufenden Scouting kannst du eine beobachtete Formation vormerken und zur Erfassung zurückkehren.
- **Block und tiefe VI.** Unter **Abwehroptionen** wählst du den Doppelblock auf II oder IV sowie den Einerblock. Die automatische Variante folgt dem gegnerischen Angriffsort. Legst du einen Linien- oder Diagonalblock fest, verschiebt sich die Feldabwehr in Richtung der offenen Schlagseite. Die Sechs startet tief und lässt sich weiter am Feld ziehen.
- **Analyse.** Wähle **Satz 2**. In der Annahme findest du A0–A3, dokumentierte Sideouts und Beobachtungen zu Kontaktzone und Naht. Die Auszeit ordnet Aufschlag, verlorene Punkte und Abwehr nach der gerade erfassten Spielsituation. **Block** öffnet die Statistik des ausgewählten Spiels und Satzes. **Mehr → Bericht** verwendet denselben Auswertungsbereich.

Ein Satzresultat allein liefert den Punktestand. Für Trainingsentscheidungen brauchst du auch die beobachteten Ballwechsel. Vergleiche die belegten Fälle pro Spieler, Rotation und Aufschläger. Kleinen Stichproben gibt die App ihren tatsächlichen Umfang.
