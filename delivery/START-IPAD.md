# EVV QuickScout dev.8 auf dem iPad

## Über den Raspberry Pi öffnen

1. Entpacke `QuickScout-dev8-iPad-Halle.zip` auf dem Pi in einen eigenen Ordner. Öffne dort ein Terminal. Die Datei `index.html` muss in diesem Ordner liegen.
2. Starte `python3 -m http.server 8788 --bind 0.0.0.0`. Mit `hostname -I` siehst du die lokale IP-Adresse des Pi.
3. Öffne in Safari auf dem iPad im selben WLAN `http://<IP-des-Pi>:8788/`. Im Spielkopf steht **V7.19.1-qs2-dev.8**. Lass den Pi während des Spiels laufen. Der Offline-Start per Service Worker erfordert HTTPS.

## Ein Spiel übernehmen

Über **Mehr → Import** kannst du eine vorhandene QuickScout-JSON öffnen. Für ein neues Spiel gibst du Gegner, Aufstellung und Aufschlag ein. Unter **EVV-Trikotnummern** kannst du vor dem ersten Aufschlag die Nummern korrigieren. Während des Spiels findest du denselben Dialog in **Aufstellung**. Sichere das Spiel über **Mehr → Export** in „Dateien“.

**EVV R** ist die Rotation der Mannschaft im Satz. **Läufer** gibt die Regelposition des Zuspielers an. Die Taktikansicht zeigt die EVV-Namen in Blau und die gegnerischen Rollen bei den roten Trikotnummern. **Live** zeigt für einen erfassten Gegnerangreifer seine Angriffspunkte, Versuche und den erfolgreichsten beobachteten Weg.
