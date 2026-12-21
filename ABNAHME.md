# QuickScout 2.0 – Abnahme des Entwicklungsstands

## Entwicklungszweig dev/agent14-tipps · Coaching-Tipps (Version unverändert 7.19.1-qs2-dev.13.1)

Logik in [coaching.js](coaching.js) (reine Funktionen, Node und Browser), Anzeige in [app.js](app.js). Tipps erscheinen **live** als genau eine Zeile zwischen den Ballwechseln (K1-/K2-Startansicht, nie in einer offenen Rallye), in der **Auszeit** oben mit höchstens vier Zeilen und in der **Satzpause**. Schalter **Mehr → Coaching-Tipps: an/aus** (Standard an, pro Gerät `qs.coachTips`). Jede Aussage nennt ihren Nenner, `·n` markiert Stichproben unter `SMALL_SAMPLE` (5).

| Tipp | Datenbasis | Schwelle (`THRESHOLDS`) |
|---|---|---|
| Aufschlagziel jetzt | `servePlan` des laufenden Satzes, Gegner-Rotation jetzt; Plan aus `resolveServePlan` mit `serveTargetStats` | Empfehlung ab 2 bewerteten Aufschlägen, dazu mind. 2 Druckaufschläge und ≥ 50 % Druck. „Plan prüfen“ wie bisher (`check`), mit Alternative aus den Daten. „Nicht auf …“ ab 2 bewerteten Annahmen mit A3 |
| Schwächste Annahme-Rotation | `receivePlan` je EVV-Rotation, Annehmer je Rotation | ab 3 K1-Ballwechseln und Sideout < 50 %. Nennt den Annehmer mit den meisten A0/A1 oder „Annahme sauber“ plus „nach A3/A2 nur x/y → Erstangriff klären“ (ab 2) |
| Gegnerangriff | `opponentAttacks`, Spieler mit Nummer, sonst Angriffsweg (ältere Stände: Zuspielziel) | ab 3 Punkten und ≥ 30 % der Versuche. Landezone (Rallye, sonst Feldmarkierungen `killZones`) ab 2 Punkten, häufigste Zone mit ≥ der Hälfte → Position I/V/VI tiefer/besetzen, Zone 1–3 „Abwehr hinter dem Block vorziehen“ |
| Wer wackelt | letzte Aktionen je Spieler bzw. Angriffsweg (ganzes Spiel) | Annahme: letzte 5, mind. 3, davon ≥ 3 A0/A1 · Angriff: letzte 5, mind. 4, Fehler+geblockt ≥ 2 und > Punkte (je Spieler, sonst je Weg) · Aufschlag: letzte 4, mind. 3, ≥ 2 Fehler; Team letzte 6 mit ≥ 3 Fehlern · live/Auszeit nur, wenn die letzte Aktion höchstens 8 Ballwechsel zurückliegt |
| Übergang K2/K3 | `transitionStats`: K2 = erster EVV-Angriff nach eigenem Aufschlag, K3 = jeder weitere Angriff der Rallye; direkter Punkt = KILL/BLOCK_OUT | ab 5 Angriffen und Quote < 35 %, schwächster Weg ab 3 |
| Mitte III | `middleStats`: gesamt, letzte 5, nach Qualität vor dem Zuspiel (A3/D3, A2/D2, A1/A0/D1/D0, offen) | ab 5 Angriffen und Kill-Quote < 30 %, oder nach A2 oder schlechter ab 3 Angriffen < 25 % |
| Außen gegen Block | `blockSituationStats`: IV/II nach `oppBlock` | je Weg und Blocksituation ab 3 Angriffen und Punktquote < 25 % |

**Priorität** (höher zuerst): 300+ Wer wackelt · 200+ Lage-Tipp (Aufschlagziel, wenn EVV als Nächstes aufschlägt; Annahme, wenn EVV jetzt in der schwachen Rotation annimmt) · 150+ Gegnerangriff, Übergang, Mitte, Außen gegen Block · 100+ schwächste Annahme-Rotation · 80+ Aufschlagziel. Innerhalb der Klasse entscheidet die Deutlichkeit. Auszeit/Satzpause: zuerst je Tippart der wichtigste, höchstens 4. **Live** wechselt der Tipp nur bei neuer Lage (Satz, Aufschlagrecht, EVV- oder Gegner-Rotation), wenn der bisherige Tipp entfällt oder ein neu aufgetretener Tipp wichtiger ist. Satzpause: „Wer wackelt“ aus dem Satz ohne Aktualitätsgrenze.

**Blocksituation (optional).** Beim EVV-Angriffsergebnis „Block: kein / Einer / Doppel“ und danach „Linie zu / Diagonal zu“ (Touch ≥ 48 px, kein Pflichtschritt, erneutes Antippen hebt auf). Gespeichert am EVV-Attack-Kontakt als `oppBlock: {count: 0|1|2, closed: "line"|"cross"|null}`; alte Daten ohne Feld zählen als „ohne Angabe“. Video-Nacherfassung: `0/1/2` und `L/D`. Auswertung unter **Analyse → Übergang** (Übergang K2/K3, Mitte III, Außen gegen Block).

| Prüfpunkt | Nachweis |
|---|---|
| Unit-Tests | 11 in [tests/coaching.test.js](tests/coaching.test.js): alle Tipparten, Schwellen, Priorisierung, Live-Wechselregel, keine Tipps ohne Daten, Satz-1-Export Schmidt (lokal, nicht im Repository) |
| Browser | [tests/coaching.browser.cjs](tests/coaching.browser.cjs): Live-Zeile nach Rallyes und nicht in offener Rallye, Blocksituation am Angriff, Auszeit oben ≤ 4, Schalter mit Reload, Satzpause, Analyse; quer 1180 × 820 und hoch 820 × 1180 (Touch); Video-Kürzel |
| Regression | 144 Node-Tests, 528 Migrationen, 72 Wechselabläufe, fünf Prüfscripte, 97 Chromium-Tests. **NICHT GETESTET:** WebKit und physisches iPad |
| Screenshots | `docs/qa/screenshots/dev14-tipps-{live,auszeit,satzpause}-{quer,hoch}.png` |

## Version dev.14a · Gegner-Aufstellungskarte

Anlass: Gegen Würselen (19.12.) war die Gegnereingabe vor dem Spiel zu langsam. Ziel: Gegner in unter 30 Sekunden, höchstens 16 Tipps, ohne Bildschirmtastatur.

| Prüfpunkt | Nachweis |
|---|---|
| Standardweg im Setup | **Gegner-Aufstellungskarte** direkt im Setup vor Aufschlagwahl und Satzstart. Eigener Nummernblock (0–9, ⌫, „weiter“), keine Eingabefelder. Zweistellige Nummern springen selbst weiter, einstellige mit „weiter“. Fokus I → II → … → VI → Libero → „Zuspieler antippen“. Zellen jederzeit antippbar. Werte stehen sofort in den Setup-Feldern (Entwurf übersteht Reload). Gemessen im Browsertest: 6 Nummern (8, 26, 20, 14, 10, 12) + Libero 2 + Zuspieler = **15 Tipps**. |
| Raster | Aus EVV-Sicht über das Netz, wie `mirrorOpponent` im Live-Feld: hinten **I · VI · V** (Gegner-P1 oben links), vorne **II · III · IV**, Netz unten. Jede Zelle trägt I–VI groß. |
| Rollen aus dem Zuspieler | 5-1: Z → AA → MB → D → AA → MB in Aufschlagreihenfolge, 4-2: Z → AA → MB → Z → AA → MB (`rolesFromSetter`, `setterFromRoles` in scouting-analysis.js). Für alle sechs Zuspielerpositionen geprüft, Abwehrpositionen daraus ohne Doppelbelegung. „Rollen anpassen“ für Ausnahmen, „Gegner schnell erfassen“ bleibt für Abwehr je Spieler und Texteingabe. [Unit-Tests](tests/gegner-karte.test.js) |
| Libero | Ein Feld, „+ 2. Libero“ optional. Libero-Automatik greift beim Satzstart sofort für den hinteren MB. |
| Ohne Gegnerdaten | Start mit leerer Karte (opp-1…6 ohne Nummer/Rolle), Annahme über `orp|Position`, Angriff über die Position. Im Spiel jeden Platz der Gegnersechs antippen → Karte mit Nummernblock → Speichern (**4 Tipps** für eine zweistellige Nummer). Gleiche Spieler-ID: Annahme- und Angriffsanalyse zeigen die Nummer rückwirkend. Zuspieler im Spiel antippen setzt alle Rollen. Speichern als `opponentQuickEntry`, Undo nimmt es zurück. |
| Ab Satz 2 | „Satz N vorbereiten“ zeigt die Karte mit Satzstartaufstellung, Rollen und Libero des Vorsatzes. Eine bekannte Nummer wählt diesen Spieler (Tausch), eine neue Nummer auf einem besetzten Platz ist ein neuer Spieler, ein nachgemeldeter Libero wird gemeldet. Die bisherige Spielerauswahl liegt aufklappbar darunter. |
| Bestehende Wege | Setup-Felder `ssOppNumber*`, Gegnerfeld `[data-opp-player]`, „Gegner schnell erfassen“ unverändert. Zwei bestehende Browsertests öffnen vor der Spielerauswahl im Satzwechsel den neuen Aufklappbereich. |
| Touch | Nummernblock, Systemumschalter und Zellen ≥ 56 px bei 1180 × 820 und 820 × 1180, kein horizontales Scrollen. Screenshots `docs/qa/screenshots/dev14-karte-*.png`. |
| Chromium | 138 Node-Tests (5 neu), 97 Chromium-Tests (3 neu), 528 Migrationen, 72 Wechselabläufe, fünf Prüfscripte, `git diff --check`. |
| WebKit | **NICHT GETESTET.** Keine WebKit-Engine in der Prüfumgebung. |
| Physisches iPad | **NICHT GETESTET.** Offen: Zeit unter 30 Sekunden in der Halle, Treffsicherheit der Zellen mit dem Finger. |

## Version dev.13 · Nachtrag Libero pro Spiel

| Prüfpunkt | Nachweis |
|---|---|
| Libero frei wählbar | Vor dem Start entscheidet die Meldung in Libero 1/2, nicht die Grundrolle: Ein Stamm-Libero (z. B. Anmol) kann Außenangreifer spielen, ein Außenangreifer (z. B. Felix) Libero sein. Angriffsliste und Libero-Ersatzauswahl folgen der Meldung des Spiels. [Browsertest](tests/libero-wahl.browser.cjs) |
| Regression | 133 Node-Tests, 92 Chromium-Tests, fünf Prüfscripte. **NICHT GETESTET:** WebKit und physisches iPad. |

## Version dev.13 · Kader, Matchplan-Soll und Update

| Prüfpunkt | Nachweis |
|---|---|
| Kader | Geräteweiter Kader für EVV und Gegner (`qs.kader.v1`), Einfügen aus SAMS-Spielberichten mit Vorschau, Aufstellen per Antippen, Bank im Spiel, Kader im JSON-Export und -Import. Die Kaderrolle „L“ ist nur die Vorbelegung für neue Spiele. Im Spiel gilt die Libero-Meldung des Spielstands, deshalb kann je Spiel ein anderer Spieler mit eigener Nummer Libero sein. [Unit-Tests](tests/roster.test.js), [Browsertest](tests/roster.browser.cjs) |
| Matchplan-Soll | Soll-Vorgaben je Gegner-Rotation und Aufschläger (Annahmespieler, Zone, Art), Live-Planzeile, Soll/Ist mit Nennern, Hinweis „Plan prüfen“, Auszeit, Wiederverwendung je Gegner. Asse mit erfasster A0-Annahme zählen auf den getroffenen Spieler. [Unit-Tests](tests/matchplan-soll.test.js), [Browsertest](tests/matchplan-soll.browser.cjs), [Beschreibung](docs/MATCHPLAN_PRUEFUNG.md) |
| Update | Seiten zuerst aus dem Netz, neue Seite nur mit vollständig geladenen Dateien ihrer Version, Installation über versionierte Adressen, Hinweis „Neue Version verfügbar“ ohne automatisches Neuladen. [Beschreibung](docs/UPDATE.md), [Browsertests](tests/update-strategy.browser.cjs), [404-Fall](tests/update-staging.browser.cjs) |
| Chromium | 128 Node-Tests, 528 Migrationen, 72 Wechselabläufe, fünf Prüfscripte und 86 Chromium-Tests (einschließlich der Prüftests) bestanden. |
| WebKit | **NICHT GETESTET.** In der Prüfumgebung war keine WebKit-Engine installiert. |
| Physisches iPad | **NICHT GETESTET.** Besonders offen: Update als Home-Bildschirm-App und bei langsamem Hallen-WLAN. |

**Unabhängige Prüfung dev.13** (Prüftests aus `dev/agent-review13`, [Node](tests/review-dev13.test.js), [Browser](tests/review-dev13-update.browser.cjs)). Alle Befunde behoben, die Prüftests blieben unverändert:

| Befund | Behebung |
|---|---|
| Kritisch: Kaderrolle „L“ machte gespeicherte Spiele unlesbar | `validLineup` prüft gespeicherte Aufstellungen nur noch auf Struktur und bekannte Spieler. Wer Libero ist, steht in `liberoIds`, `teams.EVV.liberos` und den Neubenennungen. `guardMatchRoles` gibt Feldspielern des laufenden Spiels mit Kaderrolle „L“ für die Sitzung ihre Rolle aus Spielstand oder fester Liste zurück. In Aufstellungs-, Wechsel- und Plan-Dialogen zählt im laufenden Spiel die Libero-Meldung des Spiels (`fieldEligible`). Rettungsweg: Ein dev.13-Spielstand mit „L“ im Spielstand selbst lädt wieder. [Tests](tests/kader-libero-rescue.test.js) |
| Langsames Netz: neue Seite mit altem `app.js` | Der Service Worker lädt die Dateien einer neueren `index.html` vorab in einen Zwischen-Cache. Fehlt eine, gilt die installierte Seite. Kein Zeitlimit-Rückgriff auf Dateien einer anderen Version. 404 bei Seiten und Dateien führt zur installierten Fassung. |
| Ass auf den geplanten Annahmespieler zählte nicht | `evvServeRows` nimmt bei `ACE` die A0-Annahme als Empfänger, `receiverHit` wertet Asse. Asse stehen im Nenner von „Plan prüfen“. |
| Gleiche Vornamen beim SAMS-Import zusammengelegt | `mergeEvvPlayers` ordnet über den Namen nur eindeutig zu, sonst über die Nummer oder legt den Spieler neu an. Die Vorschau zeigt „Name nicht eindeutig“ mit der Zuordnung. |
| Installation prüfte nur `version.js` | Installation lädt mit `?v=<Kennzeichen>`, prüft `version.js` und das Kennzeichen in `index.html` und schreibt erst danach den Cache. Eine fehlgeschlagene Installation löscht keinen aktiven Cache mehr. |
| Spielstände neuerer Versionen | Unbekannte Felder in Spielstand-Kern, Teams, Rallyes, Gegnerdaten und Rahmen bleiben beim Speichern erhalten. Grenze in [docs/UPDATE.md](docs/UPDATE.md). |
| Nebenbefunde | Plan-Editor ohne inaktive Kaderspieler (außer aufgestellt oder mit Vorgabe). `playerInAnyGame` durchsucht auch `evvQuickScoutV77`. Der Backup-Import behält einen neueren gespeicherten Plan desselben Gegners und fragt vor dem Ersetzen eines älteren. |

Angepasst wurde nur `TEST_V792_ROLLEN.js`: Das Prüfscript lädt einzelne Funktionen aus `app.js` und braucht die neue Hilfsfunktion `fieldEligible` in seiner Liste.

## Version dev.13 · Gegner schnell erfassen

| Prüfpunkt | Nachweis |
|---|---|
| Ein Bildschirm | **Gegner schnell erfassen** im Setup, im Gegner-Tab, unter **Mehr** und im Dialog Abwehrpositionen. Gegnerfeld gespiegelt wie im Live-Feld (P1 oben links, Netz unten), Libero L1/L2, Ziffernblock und Rollen-Chips Z/D/AA/MB/L. Nach OK oder nach der Rolle springt der Fokus in Aufschlagreihenfolge P1 → P6 → L1. Schnelleingabe `8Z 26AA 20MB 14D 10AA 12MB L2` (`parseLineupShortcut`). [Browsertest](tests/gegner-schnell.browser.cjs) |
| Abwehr je Spieler | Hinten I/VI/V und vorne II/III/IV aus der Rolle vorbelegt, pro Spieler änderbar. Format `defenseMap.Gegner.players = { "opp-5": { back: "V" } }` (ebenso `defenseMap.EVV.players`, im Dialog Abwehrpositionen). Ohne Ausnahme fehlt der Schlüssel, alte Spielstände bleiben unverändert. Rallye-Snapshot, Export/Import und Reload. [Unit-Tests](tests/gegner-schnell.test.js) |
| Mini-Feld | Wer steht auf I/VI/V und II/III/IV, Libero für den hinteren MB eingerechnet, Rotation vor/zurück, Doppelbelegung markiert (`rotationAssignment`). |
| Im Spiel | Speichern als Ereignis `opponentQuickEntry` (Spieler, Liberos, Libero-Austausch, Zuordnung vorher/nachher). Ein neu gemeldeter Libero kommt per Automatik sofort für den hinteren MB. Undo stellt alles gemeinsam zurück. |
| Analyse | `defensePositionFor(role, position, map, playerId)` nutzt die Ausnahme. `defenseByPosition`, Gegnerabwehr-Zuordnung über die Zone und `attackPlacement` (auch über Regelplatz ohne Zone) verwenden sie. |
| Regression | 122 Node-Tests (davon 5 neu), 86 Chromium-Testdateien/-Tests (davon 4 neu), fünf Prüfscripte. **NICHT GETESTET:** WebKit und physisches iPad. |
| Screenshots | `docs/qa/screenshots/dev13-gegner-*.png` bei 1180 × 820 und 820 × 1180. |

## Version dev.12.1 · Hallenkorrekturen vom Trainer

| Prüfpunkt | Nachweis |
|---|---|
| Gegner gespiegelt | Live-, Aufstellungs- und Taktikfeld zeichnen den Gegner aus seiner Blickrichtung: Gegner-P1 (hinten rechts aus Gegnersicht) steht oben links im Bild. Vorher stand der aufschlagende Gegner-Zuspieler fälschlich auf V. [Browsertest](tests/court-orientation.browser.cjs) |
| Aufschläger markiert | P1 des aufschlagenden Teams trägt im Feld ein „A“, auch im Screenreader-Text. |
| Läufer wählbar | „Satzaufstellung korrigieren“ beschriftet die Rotationen mit Zuspielerposition und Läufer (z. B. „R6 · Zuspieler P2 · Läufer II“). |
| Regression | 101 Node-Tests, 74 Chromium-Tests, fünf Prüfscripte. **NICHT GETESTET:** WebKit und physisches iPad. |

## Version dev.12 · Analyse als Matchplan

| Prüfpunkt | Nachweis |
|---|---|
| Annahmematrix | `receivePlan` in [scouting-analysis.js](scouting-analysis.js): Sideout je EVV-Rotation, Annahmeverteilung je Spieler, Gegner-Aufschläger × Art × Zone mit Druck gegen uns, Sideout nach A3/A2 getrennt nach Erstangriff-Punkt, Erstangriff-Fehler und Verlust im Gegenangriff. Hinweise in Worten mit Nennern. [Unit-Tests](tests/receive-plan.test.js) |
| Satzvergleich | `setComparison`: Sideout, Breakpoint, Druck, Druck gegen uns und Fehlerpunkte je Satz und je Rotation über Satzarchiv und `rally.set`. |
| Auszeit und Matchplan | Sofort-Zeilen oben: Aufschlagziel jetzt, schwächste K1-Rotation, Gegner-Topangreifer, Angriffs-Zielzone, schwache Abwehrposition. Bestehende Abschnitte darunter. Live-Hinweise nennen „laufender Satz“. Eine Schwelle `SMALL_SAMPLE` = 5. [Browsertest](tests/receive-plan.browser.cjs) |
| Angriff · Platzierung | `attackPlacement`: Kill, Druck (Gegnerabwehr D1/D0), zu einfach (D3/D2), Fehler, geblockt je Angreifer, Weg, Annahmequalität, Rasterzone 1–9 und Gegnerposition I–VI. Zielzone im Matchplan einstellbar (Standard Zone 5). Optionale Zonenwahl im Schritt Gegnerabwehr (`placementZone`). |
| Abwehrpositionen | Zuordnung je Rolle für EVV und Gegner (Standard MB/L → V, AA → VI, Z/D → I; vorne MB III, AA IV, Z/D II) im Setup und unter **Mehr**. Änderung im Spiel als Ereignis mit Undo, jede Rallye speichert `defenseMap`. Neue Kontakte speichern `position` und `defensePosition`. [Unit-Tests](tests/defense-placement.test.js) |
| Alte Spielstände | Ein echter dev.6-Export (Satz 1) wurde lokal ohne Fehler ausgewertet (nicht im Repository). Positionen ohne Regelplatz werden aus `evvRoles` und Hinterfeld-Zuordnung abgeleitet und als abgeleitet ausgewiesen. |
| Regression | 101 Node-Tests, 72 Chromium-Tests (einschließlich Prüftests), 528 Migrationen, 72 Wechselabläufe, fünf Prüfscripte. **NICHT GETESTET:** WebKit und physisches iPad. |
| Screenshots | `docs/qa/screenshots/dev12-*.png` bei 1180 × 820 und 820 × 1180. |

**Unabhängige Prüfung dev.12** (Prüftests aus `dev/agent-review12`, [Node](tests/review-dev12.test.js), [Browser](tests/review-dev12.browser.cjs)). Alle sieben Befunde behoben:

| Befund | Behebung |
|---|---|
| „Zu einfach“ doppelt gezählt nach Blockberührung mit eigener Absicherung | Gegnerabwehr nur bis zum nächsten eigenen Kontakt (außer AttackResult). Satz 1: 14/18 statt 15/19. |
| Abwehrposition alter Kontakte immer aus der Hinterfeld-Zuordnung | Regelplatz aus Startsechs, Startrotation und App-Rotation (`rulePositionFromStart`), Rolle aus `evvRoles`, Libero auf dem Platz des fehlenden MB. Hilfsregel MB vorne → III bei Libero auf dem Feld. Sonst „Position unbekannt“. |
| Fehlerpunkte zählten gutgeschriebene Angriffspunkte und A0 | Ist der vorangehende Angriff des Gewinners KILL/BLOCK_OUT, kein Eigenfehler. A0 zählt als Gegner-Ass (Legende ergänzt). Satz 1: EVV 7/26, Gegner 4. |
| Zonenraster unter den D-Tasten | Raster steht über D3–D0. Die Zone lässt sich im Folgeschritt (2. Ball) nachtragen und landet am EVV-Angriff und an der Gegnerabwehr. |
| Zuordnungsänderung im Rallye-Entwurf | Zuordnung wird zu Rallyebeginn festgehalten. Die laufende Rallye behält sie. |
| Erstangriff nach Freeball/Gegnerangriff | Suche endet beim ersten Gegnerkontakt. |
| Eigene Absicherung nach Blockberührung | Zählt nicht als Abwehrkontakt. Nach Blockberührung ins Gegnerfeld wird das Zonenraster angeboten. |

Der Browser-Prüftest zur Zone hielt den fehlerhaften Ist-Zustand fest (D3 über dem Raster). Er prüft jetzt das Raster über den D-Tasten und zusätzlich die gespeicherte nachgetragene Zone.

## Version dev.11 · Nacherfassung, Bedienung und Design

| Prüfpunkt | Nachweis |
|---|---|
| Video-Nacherfassung | Tastaturmodus unter **Mehr**, Kürzel nur in der Live-Erfassung, keine Wiederholung bei gehaltener Taste, Videozeit je Rallye (Feld wird nach dem Speichern geleert). [Browsertest](tests/video-entry.browser.cjs) |
| Live-Bedienung | K1-Schritt mit großen Annahme-Buttons und Gegner-Aufschlagdetails, schlanke Kopfzeile im Fokus-Modus, Hochformat ohne horizontales Scrollen, Trefferflächen ab 48 px. [Browsertest](tests/live-ux.browser.cjs) |
| Design | Tokens und Qualitätsskala A3–A0/D3–D0 in [quickscout-theme.css](quickscout-theme.css), Kontrast mindestens WCAG AA. |
| Unabhängige Prüfung | 7 Befunde, davon 3 wichtig, alle behoben oder entschieden: Aufschlagfolge mit Libero-Automatik, Undo im Rallye-Entwurf nimmt nur den letzten Schritt zurück, Autorepeat, vorbelegte Aufschlagart gekennzeichnet (`serveKindPrefilled`), Empfänger nach Nummer zusammengeführt, Videozeit nicht wiederholt. Eine sofortige manuelle Korrektur der Libero-Automatik bleibt erlaubt. [Prüftests](tests/review-dev11.browser.cjs), [bestätigte Abläufe](tests/review-dev11-checks.browser.cjs) |
| Regression | 83 Node-Tests, 62 Chromium-Tests, 528 Migrationen, 72 Wechselabläufe, fünf Prüfscripte. **NICHT GETESTET:** WebKit und physisches iPad. |
| Offen | Automatik wählt bei zwei Liberos immer den ersten gemeldeten. Live-Hinweise des Aufschlagplans beziehen sich auf den laufenden Satz. |

## Version dev.10 · Aufschlag-Matchplan

| Prüfpunkt | Nachweis |
|---|---|
| Aufschlag-Matchplan | Gruppierung nach Gegner-Rotation, Empfänger (ID, Nummer oder Regelplatz), Aufschlagart und Zone. Druck, Breakpoint, bestes Ziel, Meiden, Satzfilter und fehlende Angaben. [Unit-Tests](tests/serve-plan.test.js) |
| Erfassung nach dem Aufschlag | Zone und Art im Annahmeschritt, Vorbelegung der Art pro Aufschläger, Empfänger über Regelplatz ohne Nummer. Speicherung am Aufschlagkontakt. [Browsertest](tests/serve-plan.browser.cjs) |
| Gegner-Libero-Automatik | Eintritt für den hinteren MB nach der Rallye, Rückkehr bei Rotation nach vorn, Undo über den Spielstand-Snapshot. Ohne Libero-Nummer oder zwei MB-Rollen bleibt der manuelle Ablauf aktiv. [Browsertest](tests/serve-plan.browser.cjs) |
| Fokus-Modus | Standard an. Taktikfeld und Rallyliste ausgeblendet, Navigation nur mit Symbolen, Matchplan-Zeile bleibt. Unter **Mehr** schaltbar. Die klassische Ansicht prüft weiterhin [ipad-live-ux](tests/ipad-live-ux.test.cjs). |
| Regression | 83 Node-Tests, 43 Chromium-Tests, 528 Migrationen, 72 Wechselabläufe und die fünf Prüfscripte im Projektstamm bestanden. **NICHT GETESTET:** WebKit und physisches iPad für dev.10. |

## iPad-Version dev.9.3

| Prüfpunkt | Nachweis |
|---|---|
| Schmidt in Satz 2 | Der leere Spielstand zeigt beide Sechsen vor der Aufschlagwahl. R2 ist änderbar. 24:26 wird auf Bestätigung als Satz-1-Endergebnis übernommen. Aufschlagfolge, Start bei 0:0, Sideout und Undo sind am gestarteten Satz prüfbar. [Hallenablauf im Browser](tests/schmidt-entry.browser.cjs) |
| Spielauswahl und Entwurf | Ein gespeichertes Aachen-Spiel, ein ungestarteter Schmidt-Entwurf und der gestartete Schmidt-Satz lassen sich getrennt öffnen. Ein zweiter, veralteter Setup-Tab kann den aktiven Satz nicht ersetzen. [Browsertest](tests/schmidt-entry.browser.cjs) |
| Analyse und Training | Erfasste Annahmen fließen mit Rotation und Regelplatz in K1 ein. Aufschlagfehler und bewertete Zielannahmen, Gegnerangriffe und Abwehrdaten sind nach Satz oder Match prüfbar. Ein nachgetragenes Satzresultat erzeugt keine Rallyes. [Scouting-Tests](tests/scouting-analysis.test.js) |
| Startlink | Der Test installiert das veröffentlichte dev.9.1 und speichert ein synthetisches Spiel. Der neue Startlink lädt dev.9.3 beim ersten Aufruf und öffnet anschließend auch offline den richtigen Spielstand. [Update-Test](tests/launch-upgrade.browser.cjs) |
| Hallentest auf physischem iPad | **NICHT GETESTET.** Der Browserlauf verwendet simulierte iPad-Viewports und Touch-Eingaben. [iPad- und Pi-Anleitung](docs/HALLENABLAUF_DEV9.md) |

## Frühere Abnahme für dev.8

App-Version `7.19.1-qs2-dev.8`, Produktstand `f184a33`. Der [Entwicklungs-PR](https://github.com/LehrerOldewurtel/evv-quickscout/pull/7) und das [iPad-Paket für den Raspberry Pi](https://github.com/LehrerOldewurtel/evv-quickscout/blob/fa5d40d/delivery/START-IPAD.md) enthalten dieselben App-Dateien.

| Prüfpunkt | Ergebnis |
|---|---|
| EVV-Trikotnummern | **PASS.** Bearbeiten vor und im Spiel, Tausch zweier Nummern in einem Speichervorgang, Dublettenprüfung, erstmalige Nummer für Reinhold, Spielerbezug über JSON-Import und Offline-Reload. [Browsertest](tests/browser.test.cjs) und [Nummerndialog](docs/qa/screenshots/dev8-trikotnummern.png). |
| Läufer und Rotation | **PASS.** Bei freiem Start in R4 mit Zuspieler auf P3 zeigt der nächste eigene Sideout R5 und P2. Analyse und Druck verwenden die beim Ballwechsel gespeicherte Regelposition. [Browsertest](tests/browser.test.cjs). |
| Taktikboard | **PASS.** EVV-Vornamen und erfasste Gegnerrollen stehen an den Nummern. Die Rollen folgen den Spielern bei Rotation sowie Wechsel und Rückwechsel. [Taktikansicht mit Testdaten](docs/qa/screenshots/dev8-taktik.png). |
| Matchplan und K3 | **PASS.** Der Live-Hinweis zeigt dokumentierte Angriffspunkte und Versuche von Spielern der aktuellen Gegner-Sechs. Die Rotationsstichprobe ist satzbezogen. Ein direkter gegnerischer Abwehrfehler nach EVV-Gegenangriff zählt für K3. [Analyseprüfungen](tests/scouting-analysis.test.js) und [iPad-Live-Prüfung](tests/ipad-live-ux.test.cjs). |
| Physisches iPad und Halleneinsatz | **NICHT GETESTET** für dev.8. Die dokumentierten Gerätelayouts wurden im Browser bei 1280 × 740 und 768 × 1024 geprüft. |

63 Node-Tests, 31 Chromium-Tests und 31 Playwright-WebKit-Tests bestanden. Die fünf Prüfscripte im Projektstamm, die Übernahme von 528 früheren Spielständen und 72 Wechselabläufe mit Rückwechsel, Undo und Reload bestanden ebenfalls. [Prüfergebnisse](docs/qa/dev8-checks.json) · [WebKit-Lauf](https://github.com/LehrerOldewurtel/evv-quickscout/actions/runs/50157477968)

## Frühere Abnahme für dev.6

Der Entwicklungsstand `7.19.1-qs2-dev.6` wurde über [PR #6](https://github.com/LehrerOldewurtel/evv-quickscout/pull/6) veröffentlicht. Die ursprüngliche App-Basis ist `7.19.0-k1-auto-mb` (`f6b316b`). Die Entwicklungsstände `4aedd4e` und `ed3f10a` sind auf `backup/quickscout-2.0-dev1` und `backup/quickscout-2.0-dev2` gesichert. `37ef140`, `17659a6` und `ff69747` liegen auf `backup/quickscout-2.0-dev3` bis `backup/quickscout-2.0-dev5`. Die Tabelle enthält die Anforderungen aus dem [Masterprompt](MASTERPROMPT.md). `FAIL` bedeutet, dass mindestens ein verpflichtender Teil offen ist. `PASS` bezeichnet die aufgeführten geprüften Abläufe.

| Anforderung | Status im Entwicklungszweig | Nachweis oder offene Abnahme |
|---|---|---|
| §0–1 Versionsbasis, Masterprompt, Orchestrator und technische Prüfung | **PASS.** App aus der freigegebenen Linie weiterentwickelt. Regelprüfung, Erfassung unbekannter Gegner-Ersatzspieler, Gegenprüfung und WebKit wurden parallel bearbeitet. | [AGENTS.md](AGENTS.md), [Entwicklungsfortschritt](docs/ENTWICKLUNGSFORTSCHRITT.md). |
| §1–2 Spielstand, Punktkorrektur, Undo, Reload und Backup | **PASS** für protokollierte Punktkorrektur, Rally-Undo, atomare Zielmarkierung, alten Spielstand und Offline-Reload. | [Zustandstest](tests/match-state.test.js) und [Chromium](tests/browser.test.cjs). Eine ältere Rally lässt sich nach späteren bestätigten Spielereignissen nicht direkt zurücknehmen. Neue reguläre Wechsel, Rückwechsel, Libero-Einträge und Strafpunkte sind für beide Teams einzeln rückgängig zu machen. |
| §2 Rotation, Aufschlagrecht, Satzarchiv und EVV-Wechsel | **PASS** für unabhängige Sideouts, sechs Positionen, Aufschlagserien, Satzstart, Wechselpaarung, Limit, Entscheidungs- und Verlängerungssatz. | [Satzwechsel](TEST_SATZWECHSEL.js), [Spielerwechsel](TEST_WECHSEL_V791.js), [Zustandstest](tests/match-state.test.js). |
| §2 Kanonischer TeamState und Koordinatenebenen | **PASS** für ein Teamformat pro Mannschaft in neuen Spielständen, Backups und Satzarchiven. Regelpositionen, Aufschlagstellung und Taktik bleiben getrennt. | [Migration](docs/ENTWICKLUNGSFORTSCHRITT.md), [528 Übernahmen und 72 Wechselabläufe](docs/qa/regressions-dev4.txt). In der Live-Ansicht bedient ein Adapter die bisherigen EVV-Felder. Ältere Satzarchive bleiben unverändert. |
| §3 K1 in sechs Läufern und Overlap-Prüfung | **PASS** für sechs automatisch abgeleitete Läufer, zwei bis drei Annahmespieler, Vor-/Nach-Aufschlag-Stellung, Laufwege, editierbare Overrides und gespeicherte Teamvorlagen. | [Formationen](docs/K1_K2_FORMATIONEN.md), [Datentests](tests/formationen.test.js), [sechs Screenshots](docs/qa/screenshots/). Markermittelpunkte bilden die Aufstellungsreihenfolge ab. Fußpositionen und Hallenpraxis sind offen. |
| §4 Gegner am Board, Wechsel, Rückwechsel und Satzstart | **PASS** für Nummer und Rolle, unbekannte Angaben, stabile IDs und Statistik über Nummernkorrekturen, Rotation, reguläre Wechsel, Rückwechsel, Undo und optionale Wahl der Startsechs im nächsten Satz. | [Gegneraufstellung](docs/GEGNER_AUFSTELLUNG.md), [Chromium](tests/browser.test.cjs). |
| §5 Libero-Ersatz | **PASS** für beide Teams mit bis zu zwei Liberos, Partnerbindung, Hinterfeld, Aufschlag, Pflicht-Rückkehr, Ballwechselabstand, Strafrotation auf P4, Spielunfähigkeit, Reload und Undo. | **PASS** für die satzweise Hinausstellung mit sofortiger Rückkehr oder Übernahme und die bestätigte Neubenennung eines bisher unbekannten Gegner-Ersatzspielers. Die Neubenennung bei zwei satzweisen Hinausstellungen bleibt fachlich offen. [Regeln und Sonderfälle](docs/LIBERO_ROTATION_PRUEFUNG.md), [Zustandstest](tests/libero-injury.test.js), [Gegnerbank](tests/opponent-libero-redesignation.test.js). |
| §6 Gemeinsames Feld, Live und Editor | **PASS** für dieselbe SVG-Engine in Live, Aufstellung beider Teams, K1/K2, Rotationsvorschau, Taktikeditor und Auszeit. | [Chromium](tests/browser.test.cjs). Vorhandene separate Zielkarten, Gegner-Killzonen und Coach-Skizzen sind aus Kompatibilitätsgründen weiter erreichbar. |
| §7 Pfeile und Zeichenwerkzeuge | **PASS** für fünf Typen, mehrere Pfeile, Auswahl, Griffe, Ganzpfeil-Drag, Löschen, Undo/Redo, Reload, Backup und Touch. | [Komponententest](tests/court-board.browser.cjs) und [App-Test](tests/browser.test.cjs). |
| §8 K2-Abwehrvorlagen | **PASS** für editierbare IV-, II-, III- und Hinterfeld-I-Staffelungen mit konfigurierbaren Teamvorlagen. | [K2-Staffelung](docs/K1_K2_FORMATIONEN.md), [Datentests](tests/formationen.test.js), [Hinterfeld I](docs/qa/screenshots/k2-hinterfeld.png). |
| §9 Kader und Satzrollen | **PASS** für die sieben Stammdatensätze ohne doppelte IDs, getrennte Satzrollen und Rollen-Snapshot in neu protokollierten Rallyes. | [Kader und Zustandsübergänge](app.js). Alte Rallyes ohne Rollen-Snapshot behalten ihre ursprünglich verfügbaren Angaben. |
| §10 Zuspieler-Cockpit | **PASS** für Zuordnung je Zuspiel, Zielverteilung, Annahmequalität, Mitte, Satz-/Matchfilter und tatsächliche Angriffsnenner. | [Scouting-Analyse](docs/SCOUTING_ANALYSE.md), [Unit-Tests](tests/scouting-analysis.test.js) und [Chromium](tests/browser.test.cjs). Technische Zuspielbewertung ist optional und wurde nicht als Pflichtschritt eingeführt. |
| §11 Dankeball und Scouting | **PASS** für erfasste Chancen, direkten Kill, späteren Rallyegewinn und getrennte Nenner. | [Scouting-Analyse](docs/SCOUTING_ANALYSE.md), [Chromium](tests/browser.test.cjs). |
| §12 Matchplan und Live-Pacer | **PASS** für Trainerziele, Zielkurve, Startphase, Entscheidungssatz und Verlängerung, Mitte-Soll, KPI-Details und neutrale kleine Stichproben. | [Matchplan-Bericht](docs/MATCHPLAN_PRUEFUNG.md), [Unit-Tests](tests/matchplan.test.js) und [Chromium](tests/browser.test.cjs). |
| §13 Dunkles Design, Icons, Touch und Tastatur | **PASS** für Dark Glassmorphism, lokale Lucide-SVGs, untere Navigation und überprüfte Tastatur-/Touchpfade in Chromium. **NICHT GETESTET** auf physischem iPad Safari. | Der physische iPad-Test wird auf Wunsch für diese Abnahme übersprungen. [Navigation und Fokus](tests/browser.test.cjs) bei 390, 768 und 1280 px. [Lizenzierung der Icons](docs/THIRD_PARTY_NOTICES.md). |
| §14–16 Integration, Test, Belege und Lieferobjekte | **PASS** für Draft-PR, Testprotokolle, Formationsdaten, Screenshots und die Browser-Suites in Chromium und Playwright-WebKit. | WebKit prüft Gesten am Feldeditor mit simulierten Zeigerereignissen. Praktische Rückmeldungen zu den Formationen in der Halle können beim Einsatz gesammelt werden. [WebKit-Lauf](https://github.com/LehrerOldewurtel/evv-quickscout/actions/runs/50046940465), [iPad-Anleitung](docs/IPAD_HALLENTEST.md), [Hallenablauf im Test](docs/qa/ipad-halle-dev6.txt). |
