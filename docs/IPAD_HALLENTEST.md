# QuickScout 2.0 auf dem iPad

Testversion `7.19.1-qs2-dev.6`, App-Stand `a3002e7`. Der Spielstand liegt im Browser auf dem iPad. Mit **Export** speicherst du eine JSON-Kopie in „Dateien“.

## In der Halle vorbereiten

1. Öffne die Testadresse in Safari, solange das iPad online ist. Prüfe, dass oben `7.19.1-qs2-dev.6` steht. Für den schnellen Start kannst du über **Teilen → Zum Home-Bildschirm** ein Symbol anlegen.
2. Öffne die App über das Symbol, falls du es in der Halle verwenden willst. Prüfe den Start in genau dieser Ansicht mit einem Probespiel. Falls die untere Navigation den Startknopf teilweise überdeckt, scrolle ein Stück weiter. Erfasse einen Punkt, lade neu und kontrolliere den Spielstand. Bei einer HTTPS-Testadresse schalte anschließend kurz den Flugmodus ein und öffne die App erneut. Starte die echte Erfassung erst, wenn der geplante Bedienweg auf deinem Gerät klappt.
3. Exportiere nach der Eingabe eine JSON-Sicherung. Prüfe in „Dateien“, dass sie vorhanden ist. Falls **Export** schmal ausgeblendet ist, öffne **Mehr ⋯**.

## Spiel gegen Schmidt nachtragen

1. Wähle **Neues Spiel**. Wenn bereits ein Spiel offen ist, sichere es vorher über **Export**.
2. Gib unter **Spiel einrichten → Gegner** `Schmidt` ein. Wähle die tatsächliche EVV-Startsechs, Startrotation und den ersten Aufschlag. Unbekannte Gegnernummern kannst du leer lassen.
3. Mit vorhandener Ballwechselreihenfolge kannst du **Quick EVV**, **Quick Gegner** oder die Detailaktionen verwenden. Mit **Satz +** wechselst du nach einem abgeschlossenen Satz zum nächsten. Wenn du nur Satzergebnisse hast, nutze **± Punkt** für die bekannten Punkte und erfasse die Seite mit den wenigeren Punkten zuerst. Punktkorrekturen erzeugen keine Rallyes und damit keine Scoutingstatistik.
4. Lege für das Sonntagsspiel nach **Export** einen eindeutigen Dateinamen mit dem tatsächlichen Spieldatum fest. QuickScout verwendet im Standarddateinamen das Exportdatum.

## ZIP im eigenen WLAN öffnen

Entpacke das ZIP auf einem Mac oder Rechner mit Python 3. Öffne ein Terminal im entpackten Ordner und starte `python3 -m http.server 8765 --bind 0.0.0.0`. Öffne auf dem iPad im selben WLAN `http://<IP-des-Rechners>:8765/`. Lass den Rechner während der Eingabe laufen. Dieser HTTP-Weg im WLAN bietet keinen Service-Worker-Offlinebetrieb. Exportiere von derselben Safari-Adresse, an der du das Spiel eingegeben hast.

[ZIP herunterladen](https://raw.githubusercontent.com/LehrerOldewurtel/evv-quickscout/cc0fd20/delivery/QuickScout-dev6-iPad-Halle.zip)
