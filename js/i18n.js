// Translations. English text is the key; t() returns the German version when
// the language is 'de'. Placeholders {0}, {1}, ... are filled from arguments.
RCM.I18N = (function () {
  var lang = 'en';
  try {
    var saved = localStorage.getItem('rcm_lang');
    if (saved) lang = saved;
    else if (typeof navigator !== 'undefined' && /^de/i.test(navigator.language || '')) lang = 'de';
  } catch (e) { /* ignore */ }

  var DE = {
    // ----- general / title -----
    'From Soapbox to the Stars': 'Von der Seifenkiste zu den Sternen',
    'CONTINUE': 'WEITER',
    'NEW CAREER': 'NEUE KARRIERE',
    'LEGACY ({0} pts)': 'VERMÄCHTNIS ({0} P.)',
    'HOW TO PLAY': 'SPIELANLEITUNG',
    'SETTINGS': 'EINSTELLUNGEN',
    'New season, new tricks from the rivals: {0} of your top-level car parts dropped a level.': 'Neue Saison, neue Tricks der Konkurrenz: {0} deiner Top-Fahrzeugteile sind eine Stufe gefallen.',
    'Tap to skip': 'Tippen zum Überspringen',
    '17 classes · Soapboxes to Galactic Racers': '17 Klassen · von der Seifenkiste bis zum Galaxie-Renner',
    'Red': 'Rot', 'Blue': 'Blau', 'Yellow': 'Gelb', 'Green': 'Grün', 'Purple': 'Lila', 'Orange': 'Orange',
    'Cyan': 'Türkis', 'Pink': 'Pink', 'Grey': 'Grau', 'Brown': 'Braun', 'White': 'Weiß', 'Indigo': 'Indigo',
    '"I\'d run the {0} around <b>{1}–{2}</b>."': '„Ich würde {0} auf etwa <b>{1}–{2}</b> stellen.“',
    'ballast and wheel setup': 'Ballast und Räder', 'gearing': 'die Übersetzung', 'downforce': 'den Abtrieb',
    'LIGHT / LOW DRAG': 'LEICHT / WENIG WIDERSTAND', 'HEAVY / MORE GRIP': 'SCHWER / MEHR GRIP',
    'LONG GEARS': 'LANGE GÄNGE', 'SHORT GEARS': 'KURZE GÄNGE',
    '17 classes · Go-Karts to Galactic Racers': '17 Klassen · vom Go-Kart bis zum Galaxie-Renner',
    'Team name': 'Teamname',
    'Main colour': 'Hauptfarbe',
    'Accent colour': 'Akzentfarbe',
    'Legacy perks active: {0}': 'Aktive Vermächtnis-Boni: {0}',
    'START CAREER': 'KARRIERE STARTEN',
    'BACK': 'ZURÜCK',
    'HQ': 'HQ', 'TEAM': 'TEAM', 'CAR': 'AUTO', 'OFFICE': 'BÜRO', 'SEASON': 'SAISON',
    'LANGUAGE: ENGLISH': 'SPRACHE: DEUTSCH',
    'SOUND: ON': 'SOUND: AN', 'SOUND: OFF': 'SOUND: AUS',
    'MUSIC: ON': 'MUSIK: AN', 'MUSIC: OFF': 'MUSIK: AUS',
    'DELETE SAVE': 'SPIELSTAND LÖSCHEN',
    'Your progress is saved automatically on this device.': 'Dein Fortschritt wird automatisch auf diesem Gerät gespeichert.',
    'CLOSE': 'SCHLIESSEN',
    'MENU': 'MENÜ',
    'SAVE & QUIT TO TITLE': 'SPEICHERN & ZUM TITEL',
    'ARE YOU SURE?': 'BIST DU SICHER?',
    'CANCEL': 'ABBRECHEN',
    'GOT IT': 'VERSTANDEN',
    'Not enough money.': 'Nicht genug Geld.',

    // ----- tips -----
    'Welcome, boss! You run a tiny soapbox team with two kids from the neighbourhood. Tap <b>RACE WEEKEND</b> to start your first race.':
      'Willkommen, Chef! Du leitest ein winziges Seifenkisten-Team mit zwei Kindern aus der Nachbarschaft. Tippe auf <b>RENNWOCHENENDE</b>, um dein erstes Rennen zu starten.',
    'Prize money and sponsors pay the bills. Visit the <b>OFFICE</b> tab and sign a sponsor deal.':
      'Preisgeld und Sponsoren bezahlen die Rechnungen. Geh ins <b>BÜRO</b> und unterschreib einen Sponsorenvertrag.',
    'In the <b>CAR</b> tab you can upgrade parts. The size of your Workshop limits how far you can go.':
      'Unter <b>AUTO</b> kannst du Teile verbessern. Die Größe deiner Werkstatt begrenzt, wie weit das geht.',
    'In the <b>TEAM</b> tab you can hire better drivers and staff. Young drivers with high potential get better every race.':
      'Unter <b>TEAM</b> kannst du bessere Fahrer und Mitarbeiter einstellen. Junge Fahrer mit hohem Potenzial werden mit jedem Rennen besser.',
    'Finish in the <b>top 3 of the team championship</b> to get an invitation to the next class. There are 17 classes, from soapbox to space!':
      'Beende die Saison <b>unter den Top 3 der Teamwertung</b>, um in die nächste Klasse eingeladen zu werden. Es gibt 17 Klassen, von der Seifenkiste bis ins All!',
    'During races, use <b>PUSH</b> to attack, <b>SAVE</b> to protect tyres and battery, and <b>PIT</b> to change tyres when it rains.':
      'Im Rennen: <b>PUSHEN</b> zum Angreifen, <b>SCHONEN</b> für Reifen und Batterie, <b>BOX</b> zum Reifenwechsel, wenn es regnet.',

    // ----- HQ -----
    'SEASON COMPLETE': 'SAISON BEENDET',
    'The {0} {1} season is over. Time for the verdict!': 'Die Saison {0} der {1} ist vorbei. Zeit für die Bilanz!',
    'SEASON REVIEW': 'SAISONBILANZ',
    'ROUND {0}/{1}': 'RUNDE {0}/{1}',
    '{0} laps': '{0} Runden',
    'Rain {0}%': 'Regen {0}%',
    'Dry': 'Trocken',
    'Night': 'Nacht',
    'RACE WEEKEND': 'RENNWOCHENENDE',
    'HIRE 2 DRIVERS FIRST': 'ERST 2 FAHRER EINSTELLEN',
    'TEAM STANDING': 'TEAMWERTUNG',
    '{0} pts · top 3 = promotion': '{0} Pkt. · Top 3 = Aufstieg',
    'PER RACE': 'PRO RENNEN',
    'before prize money': 'vor Preisgeld',
    'CAREER LADDER': 'KARRIERELEITER',
    'Class {0} of {1}: {2}': 'Klasse {0} von {1}: {2}',
    'NEWS': 'NEUIGKEITEN',
    'Technical': 'Technisch', 'High speed': 'Highspeed', 'Balanced': 'Ausgewogen',
    'Tyre wear': 'Reifenverschleiß', 'Recharge lane': 'Ladespur', 'Pit stops': 'Boxenstopps', 'Weather': 'Wetter',
    'Battery': 'Batterie', 'Boost': 'Boost', 'Shields': 'Schilde', 'Gravel': 'Schotter', 'Bikes': 'Motorräder',
    'Solar flares': 'Sonnenstürme', 'Contact': 'Kontakt', 'Pure racing': 'Pures Racing',

    // ----- team -----
    'DRIVERS': 'FAHRER',
    'SEAT {0}: EMPTY': 'COCKPIT {0}: LEER',
    'Hire a driver from the market below.': 'Stell unten auf dem Fahrermarkt jemanden ein.',
    'Age {0}': 'Alter {0}', '{0} starts': '{0} Starts', '{0} wins': '{0} Siege', '{0} titles': '{0} Titel',
    'Pace': 'Tempo', 'Consist.': 'Konstanz', 'Racecraft': 'Zweikampf', 'Tyres': 'Reifen',
    'Potential': 'Potenzial', 'Mood': 'Laune',
    'Salary {0}/race': 'Gehalt {0}/Rennen',
    'Contract: {0} season': 'Vertrag: {0} Saison', 'Contract: {0} seasons': 'Vertrag: {0} Saisons',
    'EXTEND +2 ({0})': '+2 VERLÄNGERN ({0})',
    'RELEASE ({0})': 'ENTLASSEN ({0})',
    'The marker on each bar shows the class average.': 'Der Strich auf jedem Balken zeigt den Klassendurchschnitt.',
    'STAFF': 'STAB',
    'Chief Engineer': 'Chefingenieur', 'Pit Crew Chief': 'Boxencrew-Chef', 'Commercial Director': 'Marketingchef',
    'Better setups and cheaper upgrades': 'Bessere Setups und günstigere Upgrades',
    'Faster pit stops, fewer breakdowns': 'Schnellere Boxenstopps, weniger Defekte',
    'Higher sponsor income': 'Mehr Sponsoreneinnahmen',
    '{0}/race': '{0}/Rennen',
    'fee {0}': 'Ablöse {0}',
    'CANDIDATES': 'KANDIDATEN',
    'HIRE': 'EINSTELLEN',
    'DRIVER MARKET': 'FAHRERMARKT',
    'Pot': 'Pot.',
    'PAC': 'TMP', 'CON': 'KON', 'RAC': 'ZWK', 'TYR': 'RFN',
    'Fee {0}': 'Ablöse {0}',
    '{0}y': '{0} J.',
    'HIRE → SEAT 1': 'ZU COCKPIT 1', 'HIRE → SEAT 2': 'ZU COCKPIT 2',
    'Replace {0}? A release fee of {1} will be paid.': '{0} ersetzen? Es wird eine Abfindung von {1} fällig.',
    'REPLACE': 'ERSETZEN',
    'Release {0} for {1}?': '{0} für {1} entlassen?',
    'RELEASE': 'ENTLASSEN',
    'Driver signed!': 'Fahrer verpflichtet!',
    'Driver released.': 'Fahrer entlassen.',
    'Contract extended!': 'Vertrag verlängert!',
    'Welcome aboard!': 'Willkommen an Bord!',

    // ----- car -----
    '{0} machine': 'Fahrzeug der {0}',
    'UPGRADES': 'UPGRADES',
    'Engine': 'Motor', 'Chassis': 'Fahrwerk', 'Aerodynamics': 'Aerodynamik', 'Reliability': 'Zuverlässigkeit',
    'Top speed and acceleration': 'Höchstgeschwindigkeit und Beschleunigung',
    'Cornering grip and braking': 'Kurvenhaftung und Bremsen',
    'High-speed cornering, less drag': 'Schnelle Kurven, weniger Luftwiderstand',
    'Fewer breakdowns, less tyre/shield wear': 'Weniger Defekte, weniger Reifen-/Schildverschleiß',
    'Level {0}/{1}': 'Stufe {0}/{1}',
    'MAXED': 'MAXIMUM',
    'Upgrade Workshop': 'Werkstatt ausbauen',
    'UPGRADE {0}': 'VERBESSERN {0}',
    'CAR PERFORMANCE VS FIELD': 'AUTO IM VERGLEICH ZUM FELD',
    'Estimate from scouting reports. Drivers and setup matter too!': 'Schätzung aus Späherberichten. Fahrer und Setup zählen auch!',
    'FACILITIES': 'EINRICHTUNGEN',
    'Facilities stay with you in every class.': 'Einrichtungen behältst du in jeder Klasse.',
    'Workshop': 'Werkstatt', 'R&D Centre': 'Entwicklungszentrum', 'Simulator': 'Simulator', 'Marketing Office': 'Marketingbüro', 'Pit Garage': 'Boxengarage',
    'Raises the max upgrade level for car parts.': 'Erhöht die maximale Upgrade-Stufe der Teile.',
    'Cheaper upgrades. Keeps know-how when you move up a class.': 'Günstigere Upgrades. Know-how bleibt beim Aufstieg erhalten.',
    'Drivers improve faster between races.': 'Fahrer verbessern sich schneller zwischen den Rennen.',
    'More sponsor slots and better deals.': 'Mehr Sponsorplätze und bessere Verträge.',
    'Faster pit stops and better race-day repairs.': 'Schnellere Boxenstopps und bessere Reparaturen.',
    'BUILD {0}': 'BAUEN {0}',
    ' · parts up to {0}': ' · Teile bis Stufe {0}',
    ' · -{0}% cost, keep {1} lvl': ' · -{0}% Kosten, {1} Stufen bleiben',
    ' · +{0}% growth': ' · +{0}% Entwicklung',
    ' · {0} sponsor slots': ' · {0} Sponsorplätze',
    ' · -{0}% stop time': ' · -{0}% Standzeit',
    'Upgrade installed!': 'Upgrade eingebaut!',
    'Construction complete!': 'Ausbau fertig!',

    // ----- office -----
    'FINANCES PER RACE': 'FINANZEN PRO RENNEN',
    'Sponsors': 'Sponsoren',
    'Prize money (P1 → P12)': 'Preisgeld (P1 → P12)',
    'Driver salaries': 'Fahrergehälter',
    'Staff salaries': 'Gehälter Stab',
    'Facility upkeep': 'Unterhalt Einrichtungen',
    'Upkeep & running costs': 'Unterhalt & Betriebskosten',
    'Net before prizes': 'Netto vor Preisgeld',
    'REPUTATION': 'RUF',
    '{0}/100 · Better results attract richer sponsors.': '{0}/100 · Bessere Ergebnisse locken reichere Sponsoren an.',
    'SPONSORS ({0}/{1})': 'SPONSOREN ({0}/{1})',
    'No sponsors yet. Sign one below!': 'Noch keine Sponsoren. Unterschreib unten einen Vertrag!',
    'Bonus {0} for top {1}': 'Bonus {0} für Top {1}',
    '{0} races left': 'noch {0} Rennen',
    'END DEAL': 'BEENDEN',
    'OFFERS': 'ANGEBOTE',
    'No offers right now. New offers arrive every couple of races.': 'Gerade keine Angebote. Alle paar Rennen kommen neue.',
    'Bonus {0} if a car finishes top {1}': 'Bonus {0}, wenn ein Auto in die Top {1} fährt',
    'Signing bonus {0}': 'Antrittsprämie {0}',
    '{0} season': '{0} Saison', '{0} seasons': '{0} Saisons',
    'SIGN DEAL': 'UNTERSCHREIBEN',
    'Deal signed!': 'Vertrag unterschrieben!',
    'End this sponsor deal? No more payments from them.': 'Diesen Sponsorenvertrag beenden? Dann zahlt er nichts mehr.',

    // ----- season -----
    'CALENDAR': 'KALENDER', 'TEAMS': 'TEAMS', 'LADDER': 'LEITER', 'HISTORY': 'HISTORIE',
    'Won by {0}': 'Sieger: {0}',
    'NEXT': 'NÄCHSTES',
    'night': 'Nacht',
    'Top 3 teams receive a promotion offer.': 'Die Top-3-Teams bekommen ein Aufstiegsangebot.',
    'No completed seasons yet.': 'Noch keine abgeschlossene Saison.',
    'Team: {0} ({1} pts)': 'Team: {0} ({1} Pkt.)',
    'Driver champion: {0}': 'Fahrermeister: {0}',
    'CAREER STATS': 'KARRIERE-STATISTIK',
    'Races': 'Rennen', 'Wins': 'Siege', 'Podiums': 'Podien', 'Team titles': 'Teamtitel', 'Promotions': 'Aufstiege',

    // ----- weekend -----
    'ROUND {0} · PRACTICE': 'RUNDE {0} · TRAINING',
    '{0} track': 'Strecke: {0}',
    'Rain chance {0}%': 'Regenwahrscheinlichkeit {0}%',
    'Always dry': 'Immer trocken',
    'Race into the night': 'Rennen in die Nacht',
    'Engineer': 'Ingenieur',
    '"I\'d run the downforce around <b>{0}–{1}</b>."': '„Ich würde den Abtrieb auf etwa <b>{0}–{1}</b> stellen.“',
    'Setup: ': 'Setup: ',
    '(low = faster on straights, high = more grip)': '(niedrig = schneller auf Geraden, hoch = mehr Grip)',
    'LOW DF': 'WENIG ABTRIEB', 'HIGH DF': 'VIEL ABTRIEB',
    'QUALIFYING': 'QUALIFYING',
    'BACK TO HQ': 'ZURÜCK INS HQ',
    'QUALIFYING RESULT': 'QUALIFYING-ERGEBNIS',
    'Dry race expected.': 'Trockenes Rennen erwartet.',
    'WET race! Wet tyres recommended.': 'NASSES Rennen! Regenreifen empfohlen.',
    'Dry start, but rain is coming...': 'Trockener Start, aber Regen zieht auf...',
    'Wet start, track will dry out.': 'Nasser Start, die Strecke trocknet ab.',
    'Perfect conditions.': 'Perfekte Bedingungen.',
    'Starting tyres': 'Startreifen',
    'Soft = fastest, wears quickly. Hard = slow but lasts. Wet = for rain. You can pit during the race.':
      'Weich = am schnellsten, verschleißt schnell. Hart = langsamer, hält lange. Regen = für Nässe. Du kannst im Rennen an die Box.',
    'No pit stops in this class! Soft tyres may not last the race. Use SAVE mode to protect them.':
      'In dieser Klasse gibt es keine Boxenstopps! Weiche Reifen halten evtl. nicht durch. Nutze SCHONEN.',
    'START RACE': 'RENNEN STARTEN',
    'Soft': 'Weich', 'Medium': 'Mittel', 'Hard': 'Hart', 'Wet': 'Regen',
    'RACE RESULT': 'RENNERGEBNIS',
    'PAYDAY': 'ZAHLTAG',
    'Prize money': 'Preisgeld',
    'Sponsor bonuses': 'Sponsorenboni',
    'Salaries & upkeep': 'Gehälter & Unterhalt',
    'Net': 'Netto',
    'Reputation': 'Ruf',
    '{0} bonus (top {1}): +{2}': '{0}-Bonus (Top {1}): +{2}',

    // ----- legacy -----
    'LEGACY': 'VERMÄCHTNIS',
    'Legends completed: <b>{0}</b>': 'Abgeschlossene Legenden: <b>{0}</b>',
    ' · last: {0}': ' · zuletzt: {0}',
    '{0} LEGACY POINTS': '{0} VERMÄCHTNIS-PUNKTE',
    'Win the Ultimate League to earn more. Perks apply to every new career.': 'Gewinne die Ultimate League für mehr Punkte. Boni gelten für jede neue Karriere.',
    'BUY {0} pts': 'KAUFEN {0} P.',
    'Perk unlocked!': 'Bonus freigeschaltet!',
    'Old Money': 'Altes Geld', 'Know-How': 'Know-how', 'Old Friends': 'Alte Freunde', 'Famous Name': 'Berühmter Name', 'Talent Scout': 'Talentscout', 'Head Start': 'Vorsprung',
    '+75% starting cash and +10% prize money per level.': '+75% Startgeld und +10% Preisgeld pro Stufe.',
    'Start every new class with +1 level on all parts per level.': 'Jede neue Klasse mit +1 Stufe auf allen Teilen pro Stufe starten.',
    'Start with better staff (+1 rating per level).': 'Mit besserem Stab starten (+1 Wertung pro Stufe).',
    '+10 starting reputation per level. Better sponsors.': '+10 Startruf pro Stufe. Bessere Sponsoren.',
    'Better drivers appear on the market.': 'Bessere Fahrer auf dem Markt.',
    'All facilities start one level higher per level.': 'Alle Einrichtungen starten pro Stufe eine Stufe höher.',

    // ----- season end -----
    '{0} SEASON REVIEW': 'SAISONBILANZ {0}',
    '{0} team championship': 'Teamwertung {0}',
    'Driver champion': 'Fahrermeister',
    'Championship prize': 'Meisterschaftsprämie',
    'ULTIMATE CHAMPIONS!': 'ULTIMATIVE CHAMPIONS!',
    'You took a soapbox team all the way to the top of the galaxy.': 'Du hast ein Seifenkisten-Team bis an die Spitze der Galaxie geführt.',
    'Become a <b>Legend</b> to restart with <b>{0} legacy points</b> for permanent bonuses, or keep defending your crown.':
      'Werde zur <b>Legende</b> und starte neu mit <b>{0} Vermächtnis-Punkten</b> für dauerhafte Boni, oder verteidige weiter deine Krone.',
    'BECOME A LEGEND': 'ZUR LEGENDE WERDEN',
    'KEEP PLAYING': 'WEITERSPIELEN',
    'PROMOTION OFFER!': 'AUFSTIEGSANGEBOT!',
    'The <b>{0}</b> wants you.': 'Die <b>{0}</b> will dich haben.',
    'Entry fee: <b>{0}</b>': 'Startgebühr: <b>{0}</b>',
    'Your car parts reset (R&D keeps some know-how). Sponsors end. Facilities, staff and drivers stay.':
      'Deine Autoteile werden zurückgesetzt (Entwicklung behält etwas Know-how). Sponsoren enden. Einrichtungen, Stab und Fahrer bleiben.',
    'MOVE UP!': 'AUFSTEIGEN!',
    'NOT ENOUGH MONEY': 'NICHT GENUG GELD',
    'STAY ANOTHER SEASON': 'NOCH EINE SAISON BLEIBEN',
    'Win the title to become a legend.': 'Gewinne den Titel, um zur Legende zu werden.',
    'Finish in the top 3 to earn a promotion.': 'Komm unter die Top 3, um aufzusteigen.',
    'Next year we go again!': 'Nächstes Jahr greifen wir wieder an!',
    'NEXT SEASON': 'NÄCHSTE SAISON',
    'Contract ending: {0}. Extend in TEAM before continuing or they leave!': 'Vertrag läuft aus: {0}. Verlängere unter TEAM, sonst gehen sie!',
    'GO TO TEAM': 'ZUM TEAM',
    'Not enough money for the entry fee.': 'Nicht genug Geld für die Startgebühr.',
    'WELCOME TO THE': 'WILLKOMMEN IN DER',
    'Your car starts from scratch. Upgrade it, sign new sponsors and check the driver market!': 'Dein Auto fängt bei null an. Rüste es auf, hol neue Sponsoren und schau auf den Fahrermarkt!',
    'LET\'S GO!': 'LOS GEHT\'S!',
    'Become a Legend? This career ends and you start fresh with legacy points.': 'Zur Legende werden? Diese Karriere endet und du startest neu mit Vermächtnis-Punkten.',
    'BECOME LEGEND': 'LEGENDE WERDEN',
    'Start a new career? Your current save will be overwritten.': 'Neue Karriere starten? Dein aktueller Spielstand wird überschrieben.',
    'Delete your career save? Legacy points are kept.': 'Karriere-Spielstand löschen? Vermächtnis-Punkte bleiben erhalten.',
    'DELETE': 'LÖSCHEN',

    // ----- help -----
    'HELP_HTML': '<p><b>Ziel:</b> Führe dein Team von der Seifenkisten-Liga durch 17 Klassen bis in die Ultimate League im Weltall.</p>' +
      '<p><b>Aufstieg:</b> Beende die Teamwertung unter den Top 3, dann bekommst du ein Angebot für die nächste Klasse. Der Aufstieg kostet eine Startgebühr.</p>' +
      '<p><b>Rennwochenende:</b> Setup wählen (frag deinen Ingenieur), Qualifying fahren, Reifen wählen, dann das Rennen verfolgen und Befehle geben.</p>' +
      '<p><b>Befehle:</b> SCHONEN schützt Reifen und Batterie, ist aber langsamer. PUSHEN ist schneller, verschleißt aber die Reifen und führt eher zu Fehlern. BOX wechselt die Reifen (in Zukunftsklassen: Schilde laden). BOOST/ANGRIFF gibt einen Geschwindigkeitsschub.</p>' +
      '<p><b>Geld:</b> Preisgeld + Sponsoren − Gehälter und Unterhalt. Investiere in Teile, Einrichtungen, Fahrer und Stab.</p>' +
      '<p><b>Fahrer:</b> Junge Fahrer mit hohem Potenzial werden besser, ältere lassen nach. Achte auf die Verträge!</p>' +
      '<p><b>Vermächtnis:</b> Gewinne die Ultimate League, werde zur Legende und starte mit dauerhaften Boni neu.</p>',

    // ----- race view -----
    'LAP {0}/{1}': 'RUNDE {0}/{1}',
    'FINISH': 'ZIEL',
    'MAP': 'KARTE', 'CAM': 'KAMERA',
    'SKIP?': 'SPRUNG?',
    'Tap SKIP? again to jump to the finish. Your drivers keep their current orders.': 'Tippe nochmal auf SPRUNG?, um zum Ziel zu springen. Deine Fahrer behalten ihre Befehle.',
    'Drivers, start your engines!': 'Fahrer, startet eure Motoren!',
    'LIGHTS OUT AND AWAY WE GO!': 'LICHTER AUS UND LOS GEHT\'S!',
    'SAVE': 'SCHONEN', 'NORM': 'NORMAL', 'PUSH': 'PUSHEN',
    'PIT': 'BOX', 'RECHARGE': 'LADEN', 'IN PIT': 'IN BOX', 'BOXING': 'KOMMT', 'BOX {0}': 'BOX {0}',
    'ATTACK': 'ANGRIFF', 'BOOST': 'BOOST',
    'FINISHED': 'IM ZIEL',
    'Tyre': 'Reifen', 'Shield': 'Schild', 'Batt LOW': 'Batt. LEER',
    'Leader': 'Führung', 'DNF': 'AUS', '+{0} LAP': '+{0} RUNDE',
    'WET': 'NASS', 'DAMP': 'FEUCHT', 'DRY': 'TROCKEN', 'SC': 'SC', 'DRONES': 'DROHNEN', 'FLARE': 'STURM',
    'VICTORY!': 'SIEG!', 'PODIUM!': 'PODIUM!',
    'RESULTS': 'ERGEBNIS',
    'Crash': 'Unfall', 'Mechanical': 'Defekt', 'Destroyed': 'Zerstört',
    '[RADIO] {0}: {1}': '[FUNK] {0}: {1}',
    'These tyres are finished! Box?': 'Die Reifen sind hinüber! Box?',
    'Tyres are cooked. Should I take it easy?': 'Die Reifen sind durch. Soll ich es ruhiger angehen?',
    'It\'s raining! I need wets!': 'Es regnet! Ich brauche Regenreifen!',
    'Track is drying, wets are melting!': 'Die Strecke trocknet, die Regenreifen schmelzen!',
    'Shield critical! Recharge?': 'Schild kritisch! Aufladen?',
    'Battery won\'t last! Switch to SAVE!': 'Die Batterie reicht nicht! Auf SCHONEN schalten!',

    // ----- game.js messages -----
    'Workshop too small. Upgrade the Workshop first.': 'Werkstatt zu klein. Erst die Werkstatt ausbauen.',
    'Already at max level.': 'Schon auf Maximalstufe.',
    '{0} upgraded to level {1}.': '{0} auf Stufe {1} ausgebaut.',
    'Driver not found.': 'Fahrer nicht gefunden.',
    'Not enough money ({0} needed).': 'Nicht genug Geld ({0} nötig).',
    '{0} has been released.': '{0} wurde entlassen.',
    '{0} signs for {1}!': '{0} unterschreibt bei {1}!',
    'Not enough money to pay the release fee.': 'Nicht genug Geld für die Abfindung.',
    '{0} extends the contract by 2 seasons.': '{0} verlängert den Vertrag um 2 Saisons.',
    'Not found.': 'Nicht gefunden.',
    '{0} joins as {1}.': '{0} kommt als {1}.',
    'No free sponsor slot. Upgrade the Marketing Office.': 'Kein freier Sponsorplatz. Baue das Marketingbüro aus.',
    'Offer expired.': 'Angebot abgelaufen.',
    '{0} is now sponsoring the team! Signing bonus {1}.': '{0} sponsert jetzt das Team! Antrittsprämie {1}.',
    'Sponsor deal with {0} has ended.': 'Der Sponsorenvertrag mit {0} ist ausgelaufen.',
    'a double DNF': 'einen Doppelausfall',
    'Race {0} at {1}: best finish {2}, {3} pts.': 'Rennen {0} in {1}: bestes Ergebnis {2}, {3} Pkt.',
    '{0} {1}: {2} in the team championship.': '{0} {1}: {2} in der Teamwertung.',
    ' CHAMPIONS!': ' MEISTER!',
    '{0}\'s contract has expired. They leave the team.': 'Der Vertrag von {0} ist ausgelaufen. Abschied aus dem Team.',
    '{0} retires at {1}. Thanks for the memories!': '{0} beendet mit {1} die Karriere. Danke für alles!',
    'PROMOTED to the {0}! {1}': 'AUFGESTIEGEN in die {0}! {1}',
    'Welcome to {0}! First stop: the {1}. Mum says we have to be home for dinner.': 'Willkommen bei {0}! Erste Station: das {1}. Mama sagt, zum Abendessen sind wir zu Hause.',
    'Max level.': 'Maximalstufe.',
    'Not enough legacy points.': 'Nicht genug Vermächtnis-Punkte.',

    // ----- class descriptions -----
    'Wooden crates, pram wheels and zero horsepower. Gravity is your engine.': 'Holzkisten, Kinderwagenräder und null PS. Die Schwerkraft ist dein Motor.',
    'Lawnmower engines and tyre walls. Where every legend starts.': 'Rasenmähermotoren und Reifenstapel. Hier fängt jede Legende an.',
    'Karts with gearboxes and fairings. Terrifyingly low to the ground.': 'Karts mit Schaltgetriebe und Verkleidung. Erschreckend tief über dem Boden.',
    'Two wheels, lots of lean. Crashes are frequent and spectacular.': 'Zwei Räder, viel Schräglage. Stürze sind häufig und spektakulär.',
    'First real single-seaters. Pit stops! Strategy! Tears!': 'Die ersten echten Formelautos. Boxenstopps! Strategie! Tränen!',
    'Family saloons with roll cages. Rubbing is racing.': 'Familienlimousinen mit Überrollkäfig. Rempeln gehört dazu.',
    'Gravel, jumps and mud. Grip is a rumour.': 'Schotter, Sprünge und Schlamm. Grip ist nur ein Gerücht.',
    '200 horsepower strapped to a bicycle. What could go wrong?': '200 PS an ein Fahrrad geschnallt. Was soll schon schiefgehen?',
    'Shiny supercars, rich sponsors, even richer egos.': 'Glänzende Supersportwagen, reiche Sponsoren, noch größere Egos.',
    'The final step before the big league. Everyone is fast. Everyone.': 'Der letzte Schritt vor der großen Liga. Alle sind schnell. Wirklich alle.',
    'Day turns to night. Machines and nerves are pushed to the limit.': 'Aus Tag wird Nacht. Maschinen und Nerven am Limit.',
    'The pinnacle of motorsport. Supposedly.': 'Die Königsklasse des Motorsports. Angeblich.',
    'Silent but violent. Manage the battery or coast home in shame.': 'Leise, aber brutal. Teil dir die Batterie ein oder roll beschämt nach Hause.',
    'Wheels are so last century. Skim the track on a cushion of air.': 'Räder sind so letztes Jahrhundert. Gleite auf einem Luftkissen über die Strecke.',
    'Magnetic tracks, boost pads and pilots with questionable life choices.': 'Magnetstrecken, Boost-Pads und Piloten mit fragwürdigen Lebensentscheidungen.',
    'Racing on rings around Saturn. Solar flares included at no extra cost.': 'Rennen auf den Ringen des Saturn. Sonnenstürme ohne Aufpreis inklusive.',
    'The best teams in the galaxy. Win this and you are a legend forever.': 'Die besten Teams der Galaxie. Gewinn das hier und du bist für immer eine Legende.'
  };

  // Race commentary in German (same keys as RCM.Sim LINES).
  var LINES_DE = {
    overtake: ['{a} sticht an {b} vorbei!', '{a} bringt das Manöver gegen {b} durch.', 'Schöner Zug von {a} gegen {b}.', '{a} schickt es rein! {b} verliert den Platz.',
      '{a} geht außen an {b} vorbei. Mutig!', '{b} hat die Tür offen gelassen, {a} sagt danke.'],
    mistake: ['{a} kommt von der Linie ab.', '{a} hat einen Moment!', '{a} verbremst sich in der Kurve.', '{a} macht einen Abstecher ins Grüne.', '{a} touchiert den Randstein und schlingert.'],
    spin: ['{a} DREHT SICH! Rund und rund...', '{a} macht einen 360er. Stilnote: 10. Rundenzeit: eher nicht.', '{a} steht falsch herum!'],
    crash: ['GROSSER UNFALL für {a}! Rennen vorbei.', '{a} steckt in der Mauer. Die Mauer hat gewonnen.', '{a} hat ihn weggeworfen. Das war\'s.',
      '{a} fliegt ab und bleibt draußen. Rennen vorbei.'],
    bikeCrash: ['{a} HIGHSIDER! Fahrer okay, Motorrad weniger.', '{a} rutscht ins Kiesbett. Aus!', '{a} und das Motorrad gehen getrennte Wege. Ausfall.'],
    failure: ['Rauch bei {a}! Motorschaden.', '{a} rollt aus. Technischer Defekt.', 'Oh nein, das Auto von {a} hat keine Lust mehr.',
      '{a} stellt ab. Irgendwas hat geknallt.'],
    powerLoss: ['{a} meldet Leistungsverlust.', '{a} humpelt. Irgendwas stimmt nicht.', 'Getriebeprobleme bei {a}.'],
    pit: ['{a} kommt rein für {t}-Reifen.', '{a} biegt in die Boxengasse ab. {t}-Reifen kommen drauf.'],
    pitFast: ['Blitzstopp für {a}! {s} s.', 'Rasante Crew-Arbeit bei {a}: {s} s.'],
    pitSlow: ['Langsamer Stopp für {a}! Drama an der Radmutter. {s} s.', 'Die Crew vermasselt den Stopp von {a}. {s} s.'],
    recharge: ['{a} fliegt durch die Ladespur.'],
    sc: ['SAFETY-CAR auf der Strecke. Das Feld rückt zusammen.', 'Das Safety-Car ist draußen. Zeit für eine Tasse Tee.'],
    drone: ['BERGUNGSDROHNEN im Einsatz. Tempolimit!', 'Drohnen räumen Trümmer weg. Position halten!'],
    scEnd: ['Das Safety-Car kommt rein. GRÜN GRÜN GRÜN!', 'Das Rennen läuft wieder!'],
    rain: ['Es fängt an zu regnen! Wer pokert mit Regenreifen?', 'Regen setzt ein. Die Strecke wird rutschig.'],
    dry: ['Die Strecke trocknet ab! Slicks sind bald schneller.', 'Die Sonne kommt raus. Eine trockene Linie bildet sich.'],
    flare: ['SONNENSTURM! Schilde und Booster gestört!', 'Ein Sonnensturm trifft das Feld! Systeme flackern!'],
    lastLap: ['LETZTE RUNDE!', 'Weiße Flagge! Noch eine Runde!'],
    contact: ['Berührung zwischen {a} und {b}!', '{a} und {b} tauschen Lack aus!', 'Rempeln gehört dazu! {a} stupst {b} an.'],
    shieldDown: ['Der Schild von {a} bricht zusammen! Fahrzeug zerstört!', '{a} ist explodiert. Keine Sorge, dem Piloten geht es gut. Vermutlich.'],
    battery: ['{a} hat keine Batterie mehr!', 'Die Batterie von {a} ist leer. Rollt aus...'],
    fastest: ['Schnellste Runde für {a}!', 'Lila Sektor! Schnellste Runde: {a}.'],
    win: ['{a} GEWINNT!', 'Zielflagge! {a} holt den Sieg!']
  };

  function t(str) {
    var out = (lang === 'de' && DE[str] != null) ? DE[str] : str;
    for (var i = 1; i < arguments.length; i++) out = out.split('{' + (i - 1) + '}').join(arguments[i]);
    return out;
  }

  function setLang(l) {
    lang = l;
    try { localStorage.setItem('rcm_lang', l); } catch (e) { /* ignore */ }
    if (typeof document !== 'undefined') document.documentElement.lang = l;
  }

  function ordinal(n) { return lang === 'de' ? n + '.' : RCM.U.ordinal(n); }

  return {
    t: t, setLang: setLang, ordinal: ordinal, DE: DE,
    get lang() { return lang; },
    lines: function () { return lang === 'de' ? LINES_DE : null; }
  };
})();
RCM.t = RCM.I18N.t;
