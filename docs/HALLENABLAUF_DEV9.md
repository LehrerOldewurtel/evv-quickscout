# EVV QuickScout dev.9.3 für die Halle

## Am iPad über den Raspberry Pi öffnen

1. Entpacke das dev.9.3-ZIP auf dem Pi in einen eigenen Ordner. Öffne dort ein Terminal. `index.html` liegt direkt in diesem Ordner.
2. Starte `python3 -m http.server 8789 --bind 0.0.0.0`. Mit `hostname -I` siehst du die lokale IP des Pi.
3. Öffne am iPad im selben WLAN `http://<IP-des-Pi>:8789/`. Im Spielkopf steht **V7.19.1-qs2-dev.9.3**. Lass den Pi während der Erfassung laufen. Eine HTTPS-Adresse ermöglicht den Offline-Start. Spielstände und Entwürfe gehören zum Browser und zur geöffneten Adresse.

Zeigt das iPad nach einer Veröffentlichung noch die alte Version, hilft der Aufruf von `start.html` online. Der Ablauf steht in [UPDATE.md](UPDATE.md).

## Satz 2 gegen Schmidt eingeben

Tippe im Spielkopf auf **Spiele → TUS Schmidt**. Die Auswahl zeigt den Satz, den Spielstand und den Status jedes lokalen Spiels. Von dort lässt sich auch der bisherige Spielstand öffnen. Der direkte Einstieg hat auf jeder dev.9.3-Installation die Route `start.html?spiel=tus-schmidt&gegner=TUS%20Schmidt&satz=2`.

1. **R2** ist der Vorschlag für EVV im leeren Schmidt-Spiel. Prüfe die sechs Startplätze P1–P6 für beide Teams, passe die Spieler und Trikotnummern an und wähle das erste Aufschlagrecht. Die Vorschau zeigt P1 des eröffnenden Teams und P2 des annehmenden Teams für dessen ersten Sideout.
2. Du kannst **24:26 als Satz-1-Ergebnis übernehmen** oder einen anderen bestätigten Endstand eingeben. Satz 2 startet bei 0:0. Auswertbar sind die erfassten Ballwechsel. Deine Eingaben für Satz 2 werden beim Wechsel zu einem anderen Spiel und beim Neuladen als Entwurf wieder geöffnet.
3. Tippe **Satz 2 starten**. Die Libero-Automatik erfasst bei eindeutiger Aufstellung den Ein- und Austritt mit dem Ballwechsel. **Undo** nimmt diese Buchung gemeinsam zurück. **Auszeit** und **Wechsel** sind während des Satzes direkt erreichbar.
4. Über **Mehr → Satzaufstellung korrigieren** kannst du eine fehlerhafte Aufstellung korrigieren. Über **Mehr → Export** sicherst du den Spielstand in „Dateien“.

Mit einem vollständigen Schmidt-Backup kannst du über **Mehr → Import** auch Satz 1 samt Rallyes übernehmen. Nach einem abgeschlossenen Satz bietet **Nächsten Satz vorbereiten** dessen Startsechs zur Anpassung an.

## Scouting und Training

- **Annahme.** Der gewählte Spieler bringt seine offizielle Regelposition, Rotation und Rolle zum Zeitpunkt des Ballwechsels mit. Die tatsächliche Kontaktzone und eine beobachtete Naht kannst du bei Bedarf am Feld markieren. A0–A3 lassen sich direkt erfassen.
- **Aufschlag und Eigenfehler.** Aus und Netz sind für beide Teams direkt erfassbar. Ein bewusst erfasster Eigenfehler am Angriff oder über **Mehr → Eigenfehler** erscheint für das betroffene Team im Bericht. Quick-Punkte und A0 ohne weitere Einordnung zählen als Fälle mit fehlender Ursache.
- **Abwehr.** Unter **Taktik → Abwehrschema** wird die Sechs für den gewählten Angriffsort aufgestellt. Vorne stehen D oder Z auf II, MB auf III und AA auf IV. Spieler lassen sich ziehen. **AA ↔ L** tauscht ihre Abwehrpositionen im Hinterfeld. Speichere eine brauchbare Variante für denselben Angriffsort. Aus dem laufenden Scouting kannst du eine beobachtete Formation vormerken und zur Erfassung zurückkehren.
- **Block und tiefe VI.** Unter **Abwehroptionen** wählst du den Doppelblock auf II oder IV sowie den Einerblock. Die automatische Variante folgt dem gegnerischen Angriffsort. Legst du einen Linien- oder Diagonalblock fest, verschiebt sich die Feldabwehr in Richtung der offenen Schlagseite. Die Sechs startet tief und lässt sich weiter am Feld ziehen.
- **Analyse.** Wähle **Satz 2** oder **Match**. Oben zeigt **Training aus dem Spiel** die dokumentierten K1-Verluste nach Rotation und Zuspielerposition, Aufschlagfehler und bewertete Zielannahmen sowie gegnerische Angriffswege mit Block- und Abwehrkontakten. Öffne einen erfassten Angriffsort für die zugehörige Abwehrvariante. Der Druckbericht übernimmt die ausgewählte Stichprobe.

Ein Satzresultat allein liefert den Punktestand. Für Trainingsentscheidungen brauchst du auch die beobachteten Ballwechsel. Vergleiche die belegten Fälle pro Spieler, Rotation und Aufschläger. Kleinen Stichproben gibt die App ihren tatsächlichen Umfang.
