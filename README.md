# Race Car Manager

Ein Rennteam-Manager fürs Handy im Pixel-Art-Stil. Du führst ein kleines Seifenkisten-Team durch 17 Rennklassen bis hinauf zur „Ultimate League“ im Weltall.

## Spielen

- **Am PC:** `dist/race-car-manager.html` doppelklicken. Das ist eine einzelne Datei, die offline funktioniert.
- **Am Handy:** Die Seite über einen Webserver öffnen, z. B. GitHub Pages, und dann im Browser „Zum Home-Bildschirm hinzufügen“ wählen. Das Spiel läuft danach wie eine App im Vollbild und auch offline.
- **Lokal mit Server:** im Projektordner `python -m http.server 8000` starten und `http://localhost:8000` öffnen.

Der Spielstand wird automatisch im Browser des jeweiligen Geräts gespeichert.

## Inhalt

- **17 Klassen:** Soapbox Derby, Go-Kart, Superkart, Moto 250, Formula Junior, Touring Cars, Rallycross, Superbike, GT Masters, Formula Pro, Endurance Prototypes, Formula Apex, E-Formula, Hover Series, Anti-Grav League, Orbital Grand Prix und The Ultimate League
- **Eigene Regeln pro Klasse:** Reifenverschleiß, Boxenstopps, Regen, Nachtrennen, Schotter, Motorräder mit hohem Sturzrisiko, Batteriemanagement mit Attack-Mode, Schilde, Boost und Boost-Pads, Sonnenstürme
- **Echte Rennen in etwa 1 Minute:** Draufsicht mit Kamera, Streckenübersicht, Live-Rangliste, Überholmanövern, Fehlern, Unfällen, Safety-Car und Kommentaren
- **Live-Befehle:** SAVE, NORM, PUSH, Boxenstopp mit Reifenwahl, BOOST bzw. ATTACK. Die Fahrer melden sich per Funk.
- **Management:** 2 Fahrer mit Werten, Alter, Potenzial, Laune und Verträgen; 3 Stab-Positionen; 4 Fahrzeugteile; 5 Einrichtungen; Sponsoren mit Zielprämien; Ruf
- **Saisons und Aufstieg:** Wer in der Team-Wertung unter die Top 3 kommt, bekommt ein Aufstiegsangebot (gegen Startgebühr).
- **Legacy:** Nach dem Titel in der Ultimate League startest du als „Legende“ neu und bekommst dauerhafte Boni.
- Pixel-Art und Sound (Effekte, Motor, Chiptune-Musik) werden komplett im Code erzeugt.

## Entwicklung

Reines HTML/CSS/JavaScript ohne Abhängigkeiten.

| Datei | Inhalt |
|---|---|
| `js/data.js` | Klassen, Namen, Reifen, Einrichtungen, Perks |
| `js/track.js` | Prozedurale Streckengenerierung |
| `js/sim.js` | Rennsimulation (ohne DOM, auch in Node testbar) |
| `js/game.js` | Spielstand, Wirtschaft, Saison, Aufstieg, Legacy |
| `js/mgmt.js` | Schäden, Fans, Transfers, Stallorder, Juniorteam |
| `js/daily.js` | Tagesaufgabe: Szenario aus dem Datum, Ziele, Medaillen, Serie |
| `js/sprites.js` | Pixel-Sprites und Streckengrafik |
| `js/raceview.js` | Rennbildschirm |
| `js/ui.js` | Alle Menüs |
| `js/audio.js` | Soundeffekte und Musik |

Werkzeuge:

- `node tools/simtest.js`: Simulation und Balance testen (inklusive Bot-Karriere bis zum Finale)
- `node tools/build.js`: erzeugt `dist/race-car-manager.html`
- `node tools/uitest.js out` und `node tools/classtest.js out`: Browser-Screenshots (benötigen Playwright und einen Server auf Port 8765)
- `node tools/make-icons.js`: erzeugt die App-Icons

## Neu: Sonderrennen, Ereignisse, Sicherung

- **Sonderrennen** (1–2 pro Saison): Nachtgala, Regenmeister, umgekehrte Startaufstellung, Langstrecken-Klassiker (doppelte Rundenzahl), Ausscheidungsrennen (Letzter fliegt jede Runde raus) und All-Star-Rennen. Sie zählen nicht zur Meisterschaft, bringen aber mehr Preisgeld, Ruf und Pokale.
- **Ereignisse zwischen den Rennen:** 15 kleine Geschichten mit Entscheidungen (Interview, Sponsorenauftritt, Krach im Team, Abwerbeversuch, Talent, Investor ...).
- **Spielstand sichern und laden:** Unter Einstellungen gibt es einen Code zum Kopieren oder eine Datei; damit lässt sich der Spielstand auf jedes Gerät übertragen.
- **Mehr Überholmanöver:** 50 % breitere Strecken, 2–3 Autos nebeneinander, Lückensuche, Verteidigen, stärkerer Windschatten.

Test: `node tools/featuretest.js out` (Sonderrennen, Ereignisse, Sicherung).

## Neu: Selbst fahren

Vor dem Start (Qualifying- oder Strategiebildschirm) unter **WER FÄHRT?** einen der beiden Fahrer wählen. Das Rennen läuft dann im Vollbild mit Verfolgerkamera:
- ◀ / ▶ lenken, BREMSE bremst, sonst Vollgas
- Zu schnell in der Kurve: Das Auto schiebt nach außen, neben der Strecke wird es langsam
- Kein Drehen: Wer zu schnell ist, rutscht nur nach außen und verliert Tempo. Gebremst wird immer selbst.
- **Windschatten:** Direkt hinter einem Auto ist man deutlich schneller und lädt einen Balken auf. Beim Ausscheren gibt es dann einen kurzen Extra-Schub („Schwung“).
- BOX, TURBO bzw. BOOST direkt im Fahrbildschirm; Tastatur: Pfeiltasten und Leertaste
- Autoteile und Setup zählen weiter, das zweite Auto fährt sein Fahrer

Test: `node tools/drivetest.js out`.


## Neu: Fahrercharaktere und Erzrivale

- **Charakterzüge:** Jeder Fahrer (eigene, Markt, Konkurrenz) hat ein oder zwei von 13 Eigenschaften, z. B. Regenkünstler (mehr Grip, weniger Fehler im Nassen), Hitzkopf (greift härter an, macht mehr Fehler), Reifenflüsterer (etwa 8 % weniger Reifenverschleiß), Spätbremser, Raketenstart, Qualifying-Ass, Kühler Kopf, Sanfter Gleiter, Bruchpilot (öfter Unfälle, dafür billiger), Publikumsliebling (extra Ruf), Teamplayer, Diva und Nachteule (Nachtrennen). Die Wirkung ist klein (wenige Prozent), Gehalt und Ablöse ändern sich leicht. Zu sehen als Abzeichen auf den Fahrerkarten, im Markt und vor dem Rennen (passende Eigenschaften leuchten, z. B. Regenkünstler bei Regen).
- **Erzrivale:** In der ersten Saison wird ein Team aus dem oberen Mittelfeld zum Erzrivalen (Karte im HQ und in der Wertung: Punkte dieser Saison, gewonnene/verlorene Saisons und Rennen). Er steigt mit auf, behält Namen und Farben und bleibt ein echter Gegner. Vor ihm zu landen bringt etwas Ruf und Laune, am Saisonende eine Prämie; dazu Sticheleien in den Nachrichten und im Rennkommentar sowie vier eigene Ereignisse (Protest, Abwerbeversuch, öffentliche Wette, nächtliche Lackierung).
- Alte Spielstände bekommen beim Laden Charakterzüge (fest aus der Fahrer-ID abgeleitet) und einen Erzrivalen.

Test: `node tools/rivaltest.js out`.

## Neu: Vorstandsziele, Erfolge, Pokalvitrine und Ruhmeshalle
- **Vorstandsziele:** Zu Saisonbeginn setzt der Vorstand 2–3 Ziele, passend zur Stärke deines Teams (Teammeisterschaft unter den Top N, Podien, Siege, Rivalen schlagen, Pokal bei einem Sonderrennen, Budget im Plus). Fortschritt als Karte im HQ, Bilanz mit Haken/Kreuz in der Saisonbilanz. Erreichte Ziele zahlen am Saisonende etwas Geld, Ruf und Forschungspunkte; wer alle verfehlt, verliert etwas Ruf. Alte Spielstände bekommen die Ziele für die laufende Saison beim Laden.
- **Erfolge:** 34 Erfolge (4 versteckt), geprüft nach jedem Rennen, am Saisonende und bei Käufen; kleine einmalige Belohnungen. Freischaltungen erscheinen als Banner (nacheinander, nie während des Rennens). Alles aus einer alten Karriere wird beim Laden still übernommen.
- **Pokalvitrine:** SAISON → POKALE mit Regalen für Meisterschaften, Sonderrennen-Pokale (Gold/Silber/Bronze), gewonnene Rivalen-Saisons, Zeitfahr-Rekorde und das Erfolge-Raster (gesperrte grau, versteckte als „???“).
- **Ruhmeshalle:** Wird mit dem Vermächtnis gespeichert (übersteht neue Karrieren und „Legende werden“, ist im Backup-Code enthalten). Pro beendeter Karriere (Legende oder durch eine neue Karriere abgebrochen, ab Saison 2): Team, Saisons, höchste Klasse, Titel, Siege, bester Fahrer; dazu Rekorde über alle Karrieren. Erreichbar über den Titelbildschirm und die Pokalvitrine.

## Neu: Schäden, Fans, Transfers, Stallorder, Juniorteam
- **Schäden und Reparaturen:** Unfall, Totalschaden, technischer Defekt oder viele harte Zweikämpfe hinterlassen Schaden am Auto (pro Auto 0–100 %). Ein beschädigtes Auto ist langsamer und fällt öfter aus, bis es repariert ist. Reparieren (voll) oder Flicken (halber Schaden, billiger) im Ergebnisbildschirm, im Reiter AUTO → UPGRADES und direkt im Training; Boxengarage und Boxenchef senken die Kosten. Warnung auf der Rennkarte im HQ und vor dem Rennen. Leichte Schäden (unter 25 %) mitzunehmen ist ein bewusstes Risiko. Konkurrenten haben nach einem Unfall höchstens ein Rennen lang einen kleinen Leistungsknick.
- **Fans und Fanartikel:** Die Fangemeinde wächst mit Ergebnissen, Siegen, Pokalen, Siegen über den Erzrivalen, Publikumslieblingen und dem Marketingbüro und schrumpft langsam nach schwachen Rennen. Fans kaufen Fanartikel (Einnahme pro Rennen, im ZAHLTAG) und verbessern die Sponsorangebote. BÜRO → FINANZEN zeigt Fans, Trend und den Preis der Fanartikel (niedrig = mehr neue Fans, hoch = mehr Geld jetzt). Das Fanfest-Ereignis bringt jetzt auch Fans.
- **Transfermarkt:** Ab der zweiten Klasse kann ein Rivale um einen begehrten Fahrer mitbieten: ein verdecktes Angebot (+15 % oder +40 % Ablöse) oder verzichten; Ruf, Klasse und ein besseres Auto erhöhen die Chance. Rivalen werben eigene Fahrer mit auslaufendem Vertrag oder schlechter Laune ab (Ereignis: besserer Vertrag, Nummer eins versprechen, sofort verkaufen oder zum Saisonende gehen lassen). Im MARKT lassen sich Fahrer der Konkurrenz mit Aufschlag herauskaufen. Ablösefreie Nachwuchsfahrer bleiben immer verfügbar.
- **Stallorder mit Folgen:** Wie oft ein Fahrer zurückstecken musste (vorbeilassen, Position halten), wird pro Saison gezählt. Einseitige Stallorder drückt die Laune (Diva doppelt, Teamplayer halb). Wer mehr Punkte hat und trotzdem ständig zurückstecken muss, fordert Gleichbehandlung; wer das ignoriert, verlängert nicht. Ein gewonnener Titel versöhnt. Die Fahrerkarte zeigt die Rolle im Team.
- **Juniorteam:** Ab Klasse 3 unter TEAM → JUNIOREN: gegen Gründungs- und laufende Kosten fahren zwei Fahrer (bis 20 Jahre, aus dem Markt oder dem Talent-Ereignis) zwei Klassen tiefer. Nach jedem eigenen Rennen gibt es eine Ergebniszeile und eine Wertung; Junioren entwickeln sich schneller, bringen etwas Preisgeld und rücken jederzeit kostenlos ins Rennteam auf. Ein Juniortitel bringt Ruf und eine Vorstandsprämie.
- Alte Spielstände laden ohne Schäden, mit einer Fangemeinde aus Ruf und bisherigen Erfolgen und ohne Juniorteam.

Test: `node tools/mgmttest.js out`.

## Neu: Tagesaufgabe und Schwierigkeitsstufen
- **Tagesaufgabe:** Pro Kalendertag (lokales Datum) gibt es ein festes Szenario, für alle gleich: Klasse, Strecke, Wetter, Sonderrennen oder nicht, Startplatz, ein vorgegebenes Auto mit zwei Fahrern samt Eigenschaften und ein Ziel („Gewinne von P12 aus im Regen“, „Mach 6 Plätze gut“, „Lande vor deinem Rivalen“ …). Sie berührt keine Karriere und ist ohne Spielstand vom Titelbildschirm und aus dem HQ spielbar (zuschauen oder selbst fahren). Medaillen Bronze/Silber/Gold je nachdem, wie deutlich das Ziel übertroffen wird; beliebig viele Versuche, das beste Ergebnis des Tages zählt. Serie (Tage in Folge mit erreichtem Ziel), Medaillen und die letzten 30 Tage liegen im Vermächtnis-Speicher (übersteht Karrieren, ist im Backup-Code). Läuft eine Karriere, zahlt das erste erreichte Ziel des Tages eine kleine Belohnung (Geld nach Klassenwirtschaft, bei Silber/Gold Forschungspunkte). Drei Erfolge dazu.
- **Schwierigkeit:** Leicht / Normal / Schwer bei der neuen Karriere, später in den Einstellungen mit Rückfrage änderbar. Alle Stellschrauben stehen in einer Tabelle (`D.DIFFS` in `js/data.js`): Rivalen-Autos und -Fahrer, ihr Fortschritt pro Saison, Preisgeld, Sponsoren, Startgeld beim Aufstieg, Fahrerentwicklung, Reparaturkosten, Fahrvorteil und Windschatten beim Selberfahren, Fehler und Defekte der eigenen Autos, Vermächtnis-Punkte. Normal entspricht dem bisherigen Spiel. Die Ruhmeshalle zeigt die Stufe; die Vermächtnis-Punkte richten sich nach der leichtesten Stufe, die in der Karriere genutzt wurde. Alte Spielstände laden als Normal. Die Tagesaufgabe ignoriert die Stufe.

Tests: `node tools/dailytest.js out` (Browser), `node tools/dailygen.js` (60 Tage simulieren), `DIFF=hard node tools/simtest.js` (Bot-Karriere pro Stufe).

