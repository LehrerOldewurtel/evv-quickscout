# Updates auf dem iPad

## So kommt eine neue Version an

Ab dev.12.1 (Update-Strategie aus `dev/agent13-update`) holt der Service Worker `index.html`, `start.html` und `spiel.html` zuerst aus dem Netz. Antwortet das Netz nicht innerhalb von 3 Sekunden oder gar nicht, liefert er die installierte Fassung aus dem Cache. Die übrigen Dateien kommen aus dem Versions-Cache, solange ihr Versionskennzeichen (`?v=…`) zum Service Worker passt. Eine neuere `index.html` fordert neue Kennzeichen an und bekommt ihre Dateien deshalb aus dem Netz. Der Cache wird nur bei der Installation einer Version befüllt. Offline passen Seite und Dateien also immer zusammen.

Beim Start und bei jeder Rückkehr in den Vordergrund prüft die App, ob eine neue Version veröffentlicht ist. Ist eine da, erscheint oben der Hinweis **Neue Version verfügbar – jetzt laden**. Die App lädt nie von selbst neu. Während einer offenen Rallye lehnt der Button das Neuladen ab und bittet, die Rallye erst abzuschließen. Spielstände im Browser-Speicher bleiben bei jedem Update erhalten.

Unter **Mehr → Nach Update suchen** steht die installierte Version mit dem Ergebnis: „aktuell“, „neue Version … wird geladen – jetzt laden“ oder „keine Verbindung“.

## Ältere Geräte (dev.9.1 bis dev.12.1)

Bis dev.12.1 lieferte der Service Worker `index.html` immer aus dem Cache. Bei jedem Online-Aufruf prüft der Browser aber das registrierte `sw.js?v=…`. GitHub Pages und der Pi ignorieren den Parameter und liefern die aktuelle `sw.js`. Der neue Service Worker wird dadurch installiert und übernimmt. Der Aufruf selbst zeigt noch die alte Version, der nächste Aufruf die neue. In Chromium ist das mit `tests/update-strategy.browser.cjs` für dev.9.1 und dev.12.1 geprüft. Safari führt diese Prüfung nicht in jedem Fall sofort aus.

## Notweg, wenn die alte Version bleibt

1. Am iPad online gehen (Hallen-WLAN mit Pi oder Mobilfunk).
2. In Safari `…/evv-quickscout/start.html` öffnen, für Schmidt zum Beispiel `start.html?spiel=tus-schmidt&gegner=TUS%20Schmidt&satz=2`. Für Chrome gilt dieselbe Adresse.
3. `start.html` liegt in keinem alten Cache. Die Seite registriert den neuen Service Worker, wartet auf die Übernahme und öffnet dann die App. Im Spielkopf steht die neue Version.
4. Bleibt die Seite länger als 10 Sekunden stehen, erscheint ein Link zur geladenen Version. Dann die Verbindung prüfen und den Aufruf wiederholen.

Hilft auch das nicht: Vorher unter **Mehr → Export** ein Backup sichern. Danach in den iPad-Einstellungen unter Safari → Erweitert → Website-Daten nur die Daten dieser Adresse löschen. Dabei gehen die lokalen Spielstände dieser Adresse verloren. Das Backup lässt sich danach über **Mehr → Import** zurückholen.

## Nicht lokal geprüft

WebKit und das physische iPad sind nicht getestet. Offen sind vor allem diese Safari-Besonderheiten:

- Ob Safari bei jeder Navigation sofort nach einem neuen Service Worker sucht. Die App ruft deshalb zusätzlich `registration.update()` und vergleicht `version.js` direkt mit dem Server.
- Die 24-Stunden-Regel für den HTTP-Cache von `sw.js`. Die Registrierung nutzt `updateViaCache: "none"`, GitHub Pages sendet `max-age=600`.
- Das Verhalten als Home-Bildschirm-App und nach einem Neustart aus dem Hintergrund (`visibilitychange`).
- Die CDN-Verzögerung von GitHub Pages bis etwa 10 Minuten. Passt `version.js` nicht zu `sw.js`, bricht die Installation ab und der Browser versucht es später erneut.
