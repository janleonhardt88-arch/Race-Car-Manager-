# Übergabe: Stand und Vorgehen

Diese Datei ist für die Sitzung, die am Projekt weiterarbeitet. Sie beschreibt, was zuletzt gebaut wurde, wie gearbeitet wurde und was offen ist.

## Stand holen

```
git fetch origin ccr-603551c1-u7sf7m
git checkout ccr-603551c1-u7sf7m
git pull --ff-only origin ccr-603551c1-u7sf7m
```

Alles liegt im Branch `ccr-603551c1-u7sf7m`. Es gibt keine offenen, nicht gepushten Änderungen. Die Ein-Datei-Versionen in `dist/` entsprechen dem letzten Commit (`node tools/build.js` erzeugt sie neu).

## Wünsche des Auftraggebers (gelten weiter)

- Sprache der Antworten: Deutsch. Das Spiel selbst ist zweisprachig (Deutsch/Englisch, umschaltbar).
- Handy zuerst, Hochformat. Hobbyprojekt, Monetarisierung vielleicht später. Eine echte App (Play Store) ist ausdrücklich **noch nicht** gewünscht.
- Die Rennen sollen spannend sein: viele Überholmanöver, breite Strecken.
- Selbst fahren: kein Drehen der Autos, keine Bremshilfe, Windschatten wird belohnt und mit Effekten gezeigt. Es ist in Ordnung, wenn man beim Selberfahren eher gewinnt.
- Arbeitsweise: Umsetzung durch günstigere Unter-Agenten mit klaren Aufträgen; die Hauptsitzung schreibt die Aufträge, prüft und pusht. Siehe unten.

## Was in dieser Runde dazukam (in Reihenfolge der Commits)

| Commit | Inhalt | Wo im Spiel | Test |
|---|---|---|---|
| `da72033` | Sonderrennen (6 Arten), Ereignisse zwischen Rennen, Spielstand sichern/laden, breitere Strecken und mehr Überholmanöver | HQ-Rennkarte, nach Rennen, Einstellungen | `tools/featuretest.js` |
| `da8e179`, `1ff449e`, `0dde764` | Selbst fahren: Vollbild, Lenken/Bremsen, Windschatten mit Schwung, großer Turbo-Knopf; HD-Autos in allen Menüs | „WER FÄHRT?“ vor dem Start | `tools/drivetest.js` |
| `7b69dc3` | 3D-Ansicht: Autos als Körper statt flach | Kamera 3D, Selbstfahr-Modus | `tools/cam3dtest.js` |
| `cf23b42` | Zeitfahren mit Geist und Bestzeiten, Qualifying selbst fahren, Boxenstopp-Spiel, Lenken durch Neigen | HQ „ZEITFAHREN“, Qualifying, Fahrbildschirm | `tools/driveextratest.js` |
| `63b71d5` | Fahrer-Eigenschaften (13), Erzrivale mit Karte, News, Ereignissen | Fahrerkarten, Markt, HQ, Wertung | `tools/rivaltest.js` |
| `54cb37b`, `a225350` | Vorstandsziele, 34 Erfolge, Pokalvitrine, Ruhmeshalle | HQ, SAISON → POKALE, Titelbildschirm | `tools/goalstest.js` |
| `9dd14a8`, `8d0a9de` | Schaden/Reparatur, Fans und Fanartikel, Bieten/Abwerben/Herauskaufen, Teamorder mit Folgen, Juniorteam | Ergebnis, AUTO, BÜRO, TEAM | `tools/mgmttest.js` |
| `90ddaa2` | Highlights nach dem Rennen, Wetterradar, Sprünge/Tunnel/Abkürzungen, Fotomodus mit Album | Rennansicht, Strategie, SAISON → POKALE | `tools/racelifetest.js` |
| `aae4265` | Tägliche Herausforderung, Schwierigkeitsgrade (Leicht/Normal/Schwer) | Titel, HQ, Neue Karriere, Einstellungen | `tools/dailytest.js`, `tools/dailygen.js` |

Neue Dateien seit der ersten Version: `js/events.js`, `js/goals.js`, `js/mgmt.js`, `js/racelife.js`, `js/daily.js`. Übersicht aller Dateien und Regeln: `docs/AGENT_BRIEF.md`.

## Vorgehen (so wurde gearbeitet, so bitte weitermachen)

1. **Pakete schneiden.** Wünsche zu Arbeitspaketen bündeln, die fachlich zusammengehören.
2. **Nacheinander, nicht parallel.** Fast jedes Paket fasst `js/ui.js`, `js/game.js`, `js/sim.js` und `js/i18n.js` an. Parallele Agenten überschreiben sich gegenseitig. Auch Tests nicht starten, während ein Agent Dateien ändert: das hat hier einmal zu falschen Fehlermeldungen geführt.
3. **Auftrag = `docs/AGENT_BRIEF.md` + paketspezifischer Teil.** Der paketspezifische Teil nennt: welche Stellen im Code der Agent zuerst lesen soll, was genau gebaut wird, was nicht kaputtgehen darf (Balance, alte Spielstände), welcher neue Test verlangt ist, und was im Bericht stehen muss. Anspruchsvolle Pakete (Simulation, Rennansicht) an ein stärkeres Modell, Menüs und Listen an ein günstigeres.
4. **Agent committet lokal, pusht nicht.** Er meldet zurück: was gebaut wurde, geänderte Dateien, neue Spielstand-Felder, Testausgaben, offene Punkte.
5. **Prüfen durch die Hauptsitzung:** den neuen Test selbst laufen lassen, die Screenshots ansehen (Layout bei 390 px, deutsche Texte), den Bericht auf verschwiegene Vereinfachungen lesen, bei Bedarf selbst nachbessern oder den Agenten nachbessern lassen. Erst dann pushen und den Spiel-Link neu veröffentlichen.
6. **Dem Auftraggeber berichten:** kurz, auf Deutsch, mit dem, was er im Spiel findet, und ehrlich mit Einschränkungen.

## Tests

Voraussetzung für Browsertests: ein Server im Projektordner auf Port 8765 (`python3 -m http.server 8765`). Playwright mit Chromium muss vorhanden sein.

| Befehl | Prüft |
|---|---|
| `node tools/simtest.js` | Balance ohne Browser, Bot-Karriere bis zum Finale. Endet mit `LEGEND after N seasons`. Normal liegt bei etwa 19–25 Saisons. `DIFF=easy` bzw. `DIFF=hard` für die anderen Stufen (zuletzt etwa 18 bzw. 27). |
| `node tools/uitest.js <ordner>` | Menüs und ein Rennen |
| `node tools/featuretest.js <ordner>` | Sonderrennen, Ereignisse, Sicherung |
| `node tools/drivetest.js <ordner>` | Selbst fahren, Windschatten |
| `node tools/driveextratest.js <ordner>` | Zeitfahren, Quali-Runde, Boxenstopp-Spiel, Neigen |
| `node tools/rivaltest.js <ordner>` | Eigenschaften, Erzrivale |
| `node tools/goalstest.js <ordner>` | Ziele, Erfolge, Vitrine, Ruhmeshalle |
| `node tools/mgmttest.js <ordner>` | Schaden, Fans, Markt, Teamorder, Juniorteam |
| `node tools/racelifetest.js <ordner>` | Highlights, Radar, Streckenbesonderheiten, Fotomodus |
| `node tools/dailytest.js <ordner>` | Tagesaufgabe, Schwierigkeit |
| `node tools/dailygen.js` | 60 Tagesaufgaben erzeugen und durchsimulieren |
| `node tools/cam3dtest.js <ordner>` | Screenshots der 3D-Ansicht |
| `node tools/pkgctest.js <ordner>` | 3D-Szene: Himmel, aufrechte Kulisse, Autos mit Seiten-/Heckansicht, Tunnel, Sprünge, Regen, Fotomodus, Bildzeit 2D/3D |

Jeder Browsertest endet mit `NO ERRORS` oder listet die Fehler. `tools/flow.js` enthält gemeinsame Helfer.

## Offene Punkte und bekannte Einschränkungen

Selbst fahren
- Die Steuerung wurde nur automatisiert getestet, nicht mit echten Fingern. Lenkgeschwindigkeit, Bremsverhalten und Stärke des Schwungs nach Rückmeldung justieren.
- Lenken durch Neigen ist auf keinem echten Gerät getestet (Richtung im Querformat geraten). Im veröffentlichten Spiel-Link sind Bewegungssensoren voraussichtlich gesperrt.
- Zeitfahren und die selbst gefahrene Quali-Runde sind immer trocken auf Medium-Reifen. Eine Abkürzung gibt in der Quali-Runde einen kleinen Vorteil.
- Das Boxenstopp-Spiel hat ein kurzes Zeitfenster und bestraft einen Fehlversuch deutlich.

Rennen
- 3D-Szene (Himmel, aufrechte Kulisse, Autos als Kasten aus Dach-, Seiten- und Heckbild): Autos von vorn (z. B. beim Dreher) bekommen seit `rcm-v29` ein Frontbild aus `art/race/cars-front-hd.webp` (gleiches Raster wie das Heckbild, `python tools/prep-race-art-3d.py front`); fehlt die Datei, bleiben die alten abgedunkelten Wände. Die Frontbilder 8–14 (proto bis ultimate) sind als SVG gezeichnet, nicht gemalt. Die Kulissenbilder werden mit `python tools/prep-race-art-3d.py` aus `art/src/hd2/` geschnitten.
- Der Himmel ist eine Kulisse über der Bodenkante, keine echte Perspektive: Kulisse und Horizont passen nur ungefähr zusammen, und der Himmelsstreifen wird beim Drehen gespiegelt wiederholt.

Wirtschaft und Balance
- Sponsorenangebote wurden um 3–13 % gesenkt, damit Fanartikel die Wirtschaft nicht aufblähen.
- Der Balance-Bot nutzt Juniorteam, Bieten, Herauskaufen und Fanartikel-Preise nicht. Ob sich das ausnutzen lässt, ist ungetestet.
- Schwierigkeit „Schwer“ verlängert die Bot-Karriere um etwa 5 Saisons. Falls zu hart: zuerst Sponsoren, Preisgeld oder Startgebühr lockern, nicht die Rivalenstärke.

Tagesaufgabe
- Im Schnitt passt die Schwierigkeit (Bot schafft etwa 40 %), aber sie schwankt stark von Tag zu Tag: nur etwa 4 von 10 Tagen liegen im Zielbereich von 15–60 %, an einzelnen Tagen ist das Ziel für reine Zuschauer kaum zu schaffen.

Sonstiges
- „ALS DATEI SPEICHERN“ bei der Spielstand-Sicherung funktioniert im veröffentlichten Spiel-Link nicht (Downloads sind dort gesperrt). „CODE KOPIEREN“ funktioniert.
- Die deutschen Texte stammen von den Agenten und wurden nur stichprobenartig gegengelesen.
- Erfolge für Schwung-Manöver, selbst gefahrenen Sieg und perfekten Boxenstopp wurden nur mit künstlichen Renndaten getestet.

## Ideen, die noch nicht gebaut sind

- Echte App (Android/Play Store): zurückgestellt.
- Tagesaufgabe gleichmäßiger machen (Stärke des vorgegebenen Autos pro Tag an einer Probesimulation ausrichten).

## Paket D: gemalte Porträts und Titelbild

- `tools/prep-portraits.py` schneidet `art/src/hd2/portraits-hd.jpg` (4x4) in `art/ui/portraits-hd.webp` (160-px-Zellen, Index = Zeile*4 + Spalte) und `art/src/hd2/title-hd.jpg` in `art/ui/title-hd.jpg` (900 px). Zuordnung: 0-3 Kinder, 4-7 Teenager, 8-11 erwachsene Fahrer, 12/13 ältere Mitarbeiter, 14 Sci-Fi-Pilot (nur Erwachsene ab Klasse 13), 15 Teamchefin.
- `portrait()` in `js/ui.js` wählt das Gesicht per Hash aus der Fahrer-/Mitarbeiter-ID und dem Alter (kein neuer Spielstand). Die zwei eigenen Fahrer bekommen nie dasselbe Gesicht. Schlägt das Laden der Bilddatei fehl, wird neu gerendert und der alte Pixelstreifen (`art/portraits.jpg`) benutzt.
- Titelbild: `art/ui/title-hd.jpg` mit Logo darüber (Verlauf unten); `tools/build.js` bettet jetzt auch `art/ui/*.webp` ein. Cache `rcm-v26`.
- Rennansicht: Abkürzungs-Reihe (6 Tasten) mit größerer Schrift in der Abk.-Taste, kleinere Schrift bei den Modus-Tasten; Wettertext in der Kopfzeile fällt auf das reine Symbol zurück, wenn der Platz nicht reicht.
- Test: `node tools/pkgdtest.js <ordner>`.
- Offen: Mitarbeiter haben nur 5 Gesichter, bei vier Kandidaten kommen Doppelte vor. Die Porträts sind nicht nach Geschlecht des Namens gewählt.

## Paket E: Porträts passend zum Vornamen

- Zwei neue gemalte Bögen (4x4, Zeile 0 Kinder, 1 Teenager, 2 Erwachsene, 3 ältere Mitarbeiter): `art/src/hd2/portraits-f.jpg` (16 Frauen/Mädchen) und `portraits-m.jpg` (16 Männer/Jungs), mit Gemini erzeugt (art/src ist nicht im Git). `tools/prep-portraits.py` schneidet sie zu `art/ui/portraits-f.webp` und `portraits-m.webp` (160-px-Zellen). Beim F-Bogen werden die schwachen Kachelhintergründe per Flood-Fill auf die Hintergrundfarbe gesetzt.
- Die 16 alten Gesichter sind nach Geschlecht/Alter getaggt und bleiben im Pool (`FACES` in `js/ui.js`); der Sci-Fi-Pilot nur für Erwachsene (18-44) ab Klasse 13.
- `D.FIRST_GENDER` (js/data.js) ordnet jeden Vornamen aus `FIRST` f/m/n zu (n: Kai, Yuki, Juno, Wren nehmen je nach ID-Hash einen der beiden Pools). `portrait(key, size, age, staff, first)` wählt Geschlechts-Pool + Altersband (<14, <18, <45, älter; Mitarbeiter immer älteres Band) + ID-Hash. Kein neuer Spielstand. Die zwei eigenen Fahrer teilen nie ein Gesicht. Schlägt eines der drei Bilder fehl, wird der alte Pixelstreifen genutzt.
- Cache `rcm-v27`. Test: `node tools/pkgetest.js <ordner>`.
- Offen: keine Vermeidung gleicher Nachbargesichter in Listen (würde das Gesicht von der Listenposition abhängig machen). Der Männer-Bogen hat wenig Hauttonvielfalt und sehr ähnliche Teenager; F-Bogen Zeile 3 Spalte 1 hat einen kleinen Helmrest am oberen Rand.

## Paket F: Selbst fahren – warum das Auto rausgetragen wird

Befund (Code + Fahrten mit simulierter Eingabe in Klasse 0, 4, 9 und im Regen):
- Mitten in einer langen Kurve beschleunigte das Auto immer weiter bis über die Haftgrenze und wurde dann sofort mit mindestens 1,5 Spurbreiten/s nach außen geschoben (Lenken schafft 2,2/s). Der Hinweis kam erst bei 6 % bzw. 7 % über der Grenze, das Rutschen aber schon ab 4 %: ein Großteil des Rutschens lief ohne jeden Hinweis.
- Die Haftgrenze des eigenen Autos schwankte unsichtbar mit der Tagesform/dem Zufallsrauschen des KI-Fahrers (etwa ±2–3 %).
- Der Bremshinweis rechnete ohne Reaktionszeit; die Bremse nahm bei einem kurzen Tippen (0,3 s) etwa die halbe Geschwindigkeit weg.
- Der alte Hinweis „BREMSEN!“/„ZU SCHNELL!“ war ein blinkender Kasten mitten über der Fahrbahn: 195 × 57 px (zweizeilig), 4,8 % der Rennansicht.

Änderungen (nur für das selbst gefahrene Auto, `car.e.manual`; KI unverändert, `simtest` LEGEND nach 23 Saisons):
- `MAN` in `js/sim.js`: Traktion (das Auto beschleunigt in Kurven nur bis 98,5 % der Grenze), Quietschen ab 100 %, Untersteuern ab 103 % mit sanftem Schub (0,15 + 8 × Überschuss pro s, kleine Überschüsse sind mit Lenken/Bremsen zu retten), danach kurzes Nachrutschen bis 93 % (Rutschen kostet Zeit), weichere Bremse (60 %), Grenze ohne Zufallsrauschen.
- Bremshinweis jetzt ein kleines Schild unter der Geschwindigkeit (`.dh-cue`): gelb „KURVE“ etwa 1,1 s vorher, rot „BREMSEN“ mit 0,5 s Reaktionsvorlauf (`car.advY`, `car.advL`). Etwa 93 × 16 px, 0,6 % der Ansicht, verdeckt nie Auto oder Fahrbahn.
- Grund-Schild über dem Auto (ersetzt kurz „DU“, 1,5 s, verblasst): Zu schnell, Zu schnell: Turbo/Windschatten, Nasse Strecke, Zu schnell für die Nässe, Reifen abgefahren, Regenreifen im Trockenen, Berührung, Neben der Strecke, Schiefe Landung. Dazu Reifenquietschen, Bremsspuren und Rauch ab der Grenze, kurzes Vibrieren.
- Erklärtexte („WER FÄHRT?“, Ziel-Hinweis) erwähnen das Schild. Cache `rcm-v28`.
- Test: `node tools/pkgftest.js <ordner>`. Deterministisch: `Math.random` der Seite ist geseedet (`PKGF_SEED`, Standard 1), die Rennansicht wird angehalten (`race._hold`) und der Test rechnet die Simulation selbst in festen 1/60-s-Schritten. Seed 1, weil nicht jede Zeitfahr-Strecke eine Kurve hat, aus der man ohne Eingabe rausfliegt.
- Neben der Strecke wird jetzt in jedem Schritt markiert, solange das Auto im Gras ist (vorher nur beim Überfahren der Kante; ein kurz davor gesetzter anderer Grund verschluckte es).
- Offen: nie mit echten Fingern getestet (Lesbarkeit des Schilds bei Sonne, Reaktionsvorlauf 0,5 s, Bremsstärke). Wer gar nicht bremst und sich durch die Kurven schieben lässt, ist auf freier Strecke weiterhin einige Prozent schneller als perfektes Bremsen (war vorher genauso, etwas stärker); das wäre eine eigene Balance-Entscheidung. Auf Strecken mit nur langgezogenen, allmählich enger werdenden Kurven fliegt man selbst mit 1,8-facher Grenzgeschwindigkeit ohne Eingabe nicht raus: das Rutschen bremst das Auto dort nur ab. Die Fahransicht nutzt immer die Verfolgerkamera (3D); in 2D (nur im Fotomodus) gibt es kein Grund-Schild.
