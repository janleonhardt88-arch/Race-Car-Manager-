// Random events between races: a short story with two or three choices.
// Texts are kept here in both languages; {d}/{d2} are driver names, {m}/{m2}
// money amounts, {e} the chief engineer, {s} a sponsor.
RCM.Events = (function () {
  var U = RCM.U;
  var G = function () { return RCM.Game; };
  var S = function () { return RCM.Game.state; };
  function L(o) { return (RCM.I18N.lang === 'de' && o.de) ? o.de : o.en; }

  function drivers() { return S().drivers.filter(function (d) { return d; }); }
  function addMorale(d, v) { if (d) d.morale = U.clamp(d.morale + G().moraleDelta(d, v), 5, 100); }
  // Nemesis events: only while the rival team is on the grid. {r} = their name.
  function rival() { return G().nemesisTeam(); }
  function nemSetup(c) { c.r = rival().name; }
  function addRep(v) { S().rep = U.clamp(S().rep + v, 0, 100); }
  function addMoney(v) { S().money += Math.round(v); }
  function addRP(v) { var s = S(); if (!s.rd) s.rd = { rp: 0, tree: {}, projects: [] }; s.rd.rp = Math.round((s.rd.rp + v) * 10) / 10; }
  function eco(x) { return Math.round(G().econ() * x); }
  function M() { return RCM.Mgmt; }
  function addFans(p) { if (M()) M().addFans(p); }

  // Each event: when(ctx) -> bool, setup(ctx) fills ctx, text, choices.
  // A choice: label, cost (money needed, optional), apply(ctx) -> result text.
  var EVENTS = [
    {
      id: 'interview', title: { en: 'TV interview', de: 'TV-Interview' },
      text: { en: 'A TV crew wants {d} for a live interview after the race. The reporter is known for nasty questions.', de: 'Ein TV-Team will {d} nach dem Rennen live interviewen. Der Reporter ist für fiese Fragen bekannt.' },
      choices: [
        { l: { en: 'Stay humble', de: 'Bescheiden bleiben' }, a: function (c) { addRep(2); return { en: 'Polite, boring, safe. Reputation +2.', de: 'Höflich, langweilig, sicher. Ruf +2.' }; } },
        { l: { en: 'Trash-talk the rivals', de: 'Gegen die Konkurrenz sticheln' }, a: function (c) {
          if (U.R.chance(0.6)) { addRep(5); addMorale(c.d, 10); return { en: 'The clip goes viral! Reputation +5, {d} is fired up.', de: 'Der Clip geht viral! Ruf +5, {d} ist heiß.' }; }
          addRep(-3); return { en: 'It backfires. The fans think {d} is arrogant. Reputation -3.', de: 'Das geht nach hinten los. Die Fans finden {d} arrogant. Ruf -3.' };
        } },
        { l: { en: 'Decline politely', de: 'Höflich absagen' }, a: function () { return { en: 'Nothing happens. The reporter sulks.', de: 'Nichts passiert. Der Reporter schmollt.' }; } }
      ]
    },
    {
      id: 'promo', title: { en: 'Sponsor appearance', de: 'Sponsorenauftritt' }, when: function () { return S().sponsors.length > 0; },
      setup: function (c) { c.s = U.R.pick(S().sponsors).name; c.m = eco(90); },
      text: { en: '{s} wants {d} to hand out flyers in a shopping centre all weekend. They pay {m} extra.', de: '{s} möchte, dass {d} das ganze Wochenende im Einkaufszentrum Flyer verteilt. Dafür gibt es {m} extra.' },
      choices: [
        { l: { en: 'Send {d}', de: '{d} hinschicken' }, a: function (c) { addMoney(c.mv); addMorale(c.d, -10); return { en: '+{m}. {d} is not amused.', de: '+{m}. {d} ist nicht begeistert.' }; } },
        { l: { en: 'Say no', de: 'Absagen' }, a: function () { addRep(-1); return { en: 'The sponsor is a bit grumpy. Reputation -1.', de: 'Der Sponsor ist etwas verstimmt. Ruf -1.' }; } }
      ]
    },
    {
      id: 'feud', title: { en: 'Team feud', de: 'Krach im Team' }, when: function () { return drivers().length === 2; },
      setup: function (c) { c.m = eco(60); },
      text: { en: '{d} and {d2} are shouting at each other in the garage. Both want to be the number one driver.', de: '{d} und {d2} schreien sich in der Box an. Beide wollen die Nummer eins sein.' },
      choices: [
        { l: { en: 'Back {d}', de: '{d} unterstützen' }, a: function (c) { addMorale(c.d, 15); addMorale(c.d2, -15); return { en: '{d} is happy. {d2} slams the door.', de: '{d} ist glücklich. {d2} knallt die Tür zu.' }; } },
        { l: { en: 'Back {d2}', de: '{d2} unterstützen' }, a: function (c) { addMorale(c.d2, 15); addMorale(c.d, -15); return { en: '{d2} is happy. {d} sulks.', de: '{d2} ist glücklich. {d} schmollt.' }; } },
        { l: { en: 'Team dinner ({m})', de: 'Teamessen ({m})' }, cost: true, a: function (c) { addMoney(-c.mv); addMorale(c.d, 6); addMorale(c.d2, 6); return { en: 'Pizza solves everything. Both drivers are happier.', de: 'Pizza löst alles. Beide Fahrer sind zufriedener.' }; } }
      ]
    },
    {
      id: 'poach', title: { en: 'Poaching attempt', de: 'Abwerbeversuch' }, when: function () { return S().staff.engineer && S().staff.engineer.rating >= 3; },
      setup: function (c) { c.e = S().staff.engineer.name; c.m = eco(140); },
      text: { en: 'A rival team offers {e}, your chief engineer, a much better contract.', de: 'Ein Rivale bietet deinem Chefingenieur {e} einen deutlich besseren Vertrag an.' },
      choices: [
        { l: { en: 'Match it ({m})', de: 'Mitziehen ({m})' }, cost: true, a: function (c) { addMoney(-c.mv); return { en: '{e} stays. Loyalty has a price.', de: '{e} bleibt. Loyalität hat ihren Preis.' }; } },
        { l: { en: 'Let them go', de: 'Gehen lassen' }, a: function () { var st = S().staff.engineer; st.rating = Math.max(1, st.rating - 2); st.name = U.R.pick(RCM.D.FIRST) + ' ' + U.R.pick(RCM.D.LAST); return { en: '{e} leaves. The assistant {n} takes over (rating -2).', de: '{e} geht. Assistent {n} übernimmt (Wertung -2).' }; } }
      ]
    },
    {
      id: 'tryout', title: { en: 'Young talent', de: 'Junges Talent' },
      setup: function (c) { c.m = eco(50); },
      text: { en: 'A teenager keeps hanging around the garage and claims to be "the next big thing". A test day costs {m}.', de: 'Ein Teenager hängt ständig an der Box herum und behauptet, „das nächste große Ding“ zu sein. Ein Testtag kostet {m}.' },
      choices: [
        { l: { en: 'Give them a test ({m})', de: 'Testen lassen ({m})' }, cost: true, a: function (c) {
          addMoney(-c.mv);
          var cl = G().cls();
          var d = G().genDriver(U.R, cl.tier, { bias: -2, age: U.R.int(15, 17), spread: 3 });
          d.potential = Math.min(99, G().rating(d) + U.R.int(22, 38)); d.contract = 3;
          S().market.unshift(d);
          c.n = d.first + ' ' + d.last;
          return { en: '{n} is quick! They are now on your driver market.', de: '{n} ist schnell! Jetzt auf deinem Fahrermarkt.' };
        } },
        { l: { en: 'Test for the junior team ({m})', de: 'Fürs Juniorteam testen ({m})' }, cost: true, when: function () { return M() && M().juniorFree(); }, a: function (c) {
          addMoney(-c.mv);
          var cl = RCM.D.CLASSES[M().juniorClass()];
          var d = G().genDriver(U.R, cl.tier, { bias: 2, age: U.R.int(15, 17), spread: 3 });
          d.potential = Math.min(99, G().rating(d) + U.R.int(24, 40));
          var j = M().junior();
          M().addJunior(d, j.drivers[0] ? 1 : 0);
          c.n = d.first + ' ' + d.last;
          return { en: '{n} is quick and joins the junior team straight away!', de: '{n} ist schnell und kommt sofort ins Juniorteam!' };
        } },
        { l: { en: 'Shoo them away', de: 'Wegscheuchen' }, a: function () { return { en: 'The kid wanders off. Maybe to a rival team...', de: 'Das Kind trottet davon. Vielleicht zu einem Rivalen...' }; } }
      ]
    },
    {
      id: 'fanfest', title: { en: 'Fan festival', de: 'Fanfest' },
      setup: function (c) { c.m = eco(110); },
      text: { en: 'The fan club wants a festival at your garage: bouncy castle, sausages, autographs. It costs {m}.', de: 'Der Fanclub wünscht sich ein Fest an deiner Garage: Hüpfburg, Würstchen, Autogramme. Kostet {m}.' },
      choices: [
        { l: { en: 'Throw a party ({m})', de: 'Party schmeißen ({m})' }, cost: true, a: function (c) { addMoney(-c.mv); addRep(5); addFans(0.08); drivers().forEach(function (d) { addMorale(d, 5); }); return { en: 'Legendary party! Reputation +5, lots of new fans, drivers happy.', de: 'Legendäre Party! Ruf +5, viele neue Fans, Fahrer glücklich.' }; } },
        { l: { en: 'Not this time', de: 'Diesmal nicht' }, a: function () { addRep(-1); addFans(-0.03); return { en: 'The fans are a bit disappointed. Reputation -1, some fans drift away.', de: 'Die Fans sind etwas enttäuscht. Ruf -1, ein paar Fans wenden sich ab.' }; } }
      ]
    },
    {
      id: 'supplier', title: { en: 'Bargain parts', de: 'Teile-Schnäppchen' },
      when: function () { var s = S(); return ['engine', 'chassis', 'aero', 'reliability'].some(function (p) { return s.car[p] < G().maxPartLevel(); }); },
      setup: function (c) {
        var s = S(); var parts = ['engine', 'chassis', 'aero', 'reliability'].filter(function (p) { return s.car[p] < G().maxPartLevel(); });
        c.part = U.R.pick(parts); c.mv = Math.round(G().upgradeCost(c.part) * 0.5); c.m = U.money(c.mv);
        c.p = RCM.t(RCM.D.PARTS.filter(function (x) { return x.id === c.part; })[0].name);
      },
      text: { en: 'A shady dealer offers a {p} upgrade at half price ({m}). "Fell off a lorry," he says.', de: 'Ein zwielichtiger Händler bietet ein {p}-Upgrade zum halben Preis an ({m}). „Vom Laster gefallen“, sagt er.' },
      choices: [
        { l: { en: 'Buy it ({m})', de: 'Kaufen ({m})' }, cost: true, a: function (c) {
          addMoney(-c.mv);
          if (U.R.chance(0.8)) { S().car[c.part]++; return { en: 'It works! {p} +1 level.', de: 'Es funktioniert! {p} +1 Stufe.' }; }
          return { en: 'It was a box of bricks. Money gone.', de: 'Es war eine Kiste Ziegelsteine. Geld weg.' };
        } },
        { l: { en: 'No thanks', de: 'Nein danke' }, a: function () { return { en: 'You keep your money and your conscience.', de: 'Du behältst dein Geld und dein Gewissen.' }; } }
      ]
    },
    {
      id: 'investor', title: { en: 'Mystery investor', de: 'Geheimnisvoller Investor' },
      setup: function (c) { c.m = eco(260); },
      text: { en: 'A man in sunglasses offers {m} in cash. He does not want to say where it comes from.', de: 'Ein Mann mit Sonnenbrille bietet {m} in bar. Woher das Geld kommt, will er nicht sagen.' },
      choices: [
        { l: { en: 'Take the money', de: 'Geld nehmen' }, a: function (c) { addMoney(c.mv); addRep(-4); return { en: '+{m}. The press starts asking questions. Reputation -4.', de: '+{m}. Die Presse stellt Fragen. Ruf -4.' }; } },
        { l: { en: 'Refuse', de: 'Ablehnen' }, a: function () { addRep(1); return { en: 'Clean hands. Reputation +1.', de: 'Saubere Hände. Ruf +1.' }; } }
      ]
    },
    {
      id: 'raise', title: { en: 'Pay rise', de: 'Gehaltswunsch' },
      setup: function (c) { c.m = eco(70); },
      text: { en: '{d} wants a bonus of {m}, or the mood in the cockpit will suffer.', de: '{d} will einen Bonus von {m}, sonst leidet die Stimmung im Cockpit.' },
      choices: [
        { l: { en: 'Pay the bonus ({m})', de: 'Bonus zahlen ({m})' }, cost: true, a: function (c) { addMoney(-c.mv); addMorale(c.d, 15); return { en: '{d} is delighted.', de: '{d} ist begeistert.' }; } },
        { l: { en: 'Refuse', de: 'Ablehnen' }, a: function (c) { addMorale(c.d, -15); return { en: '{d} is sulking.', de: '{d} ist beleidigt.' }; } }
      ]
    },
    {
      id: 'tunnel', title: { en: 'Wind tunnel slot', de: 'Windkanal-Termin' },
      setup: function (c) { c.m = eco(120); },
      text: { en: 'A university offers a free slot in their wind tunnel tonight. Staff overtime costs {m}.', de: 'Eine Uni bietet heute Nacht einen freien Termin im Windkanal. Die Überstunden kosten {m}.' },
      choices: [
        { l: { en: 'Book it ({m})', de: 'Buchen ({m})' }, cost: true, a: function (c) { addMoney(-c.mv); addRP(3); return { en: 'Great data! +3 research points.', de: 'Tolle Daten! +3 Forschungspunkte.' }; } },
        { l: { en: 'Everyone needs sleep', de: 'Alle brauchen Schlaf' }, a: function () { drivers().forEach(function (d) { addMorale(d, 3); }); return { en: 'A rested team is a happy team.', de: 'Ein ausgeschlafenes Team ist ein glückliches Team.' }; } }
      ]
    },
    {
      id: 'documentary', title: { en: 'Documentary', de: 'Dokumentation' },
      setup: function (c) { c.m = eco(150); },
      text: { en: 'A streaming service wants to film a documentary about your team. They pay {m}, but the cameras get everywhere.', de: 'Ein Streamingdienst will eine Doku über dein Team drehen. Er zahlt {m}, aber die Kameras sind überall.' },
      choices: [
        { l: { en: 'Lights, camera, action!', de: 'Licht, Kamera, Action!' }, a: function (c) { addMoney(c.mv); addRep(3); drivers().forEach(function (d) { addMorale(d, -6); }); return { en: '+{m}, reputation +3. The drivers hate the cameras.', de: '+{m}, Ruf +3. Die Fahrer hassen die Kameras.' }; } },
        { l: { en: 'Keep it private', de: 'Privat bleiben' }, a: function () { return { en: 'The garage stays a camera-free zone.', de: 'Die Garage bleibt kamerafrei.' }; } }
      ]
    },
    {
      id: 'charity', title: { en: 'Charity kart race', de: 'Benefiz-Kartrennen' },
      setup: function (c) { c.m = eco(80); },
      text: { en: 'The local hospital organises a charity kart race. Your drivers could take part. Entry donation: {m}.', de: 'Das Krankenhaus veranstaltet ein Benefiz-Kartrennen. Deine Fahrer könnten mitmachen. Spende: {m}.' },
      choices: [
        { l: { en: 'Join in ({m})', de: 'Mitmachen ({m})' }, cost: true, a: function (c) { addMoney(-c.mv); addRep(4); drivers().forEach(function (d) { addMorale(d, 4); }); return { en: 'Good cause, great fun. Reputation +4.', de: 'Guter Zweck, viel Spaß. Ruf +4.' }; } },
        { l: { en: 'Too busy', de: 'Keine Zeit' }, a: function () { return { en: 'Maybe next year.', de: 'Vielleicht nächstes Jahr.' }; } }
      ]
    },
    {
      id: 'oldparts', title: { en: 'Garage clean-up', de: 'Garage ausmisten' },
      setup: function (c) { c.m = eco(60); },
      text: { en: 'The garage is full of old parts. A collector offers {m} for the lot.', de: 'Die Garage ist voller alter Teile. Ein Sammler bietet {m} für alles.' },
      choices: [
        { l: { en: 'Sell everything', de: 'Alles verkaufen' }, a: function (c) { addMoney(c.mv); return { en: '+{m} and finally some space.', de: '+{m} und endlich Platz.' }; } },
        { l: { en: 'Build a team museum', de: 'Teammuseum bauen' }, a: function () { addRep(2); return { en: 'Fans love the museum. Reputation +2.', de: 'Die Fans lieben das Museum. Ruf +2.' }; } }
      ]
    },
    {
      id: 'coach', title: { en: 'Driver coach', de: 'Fahrercoach' },
      setup: function (c) { c.m = eco(100); },
      text: { en: 'A retired champion offers a one-day masterclass for {d}. Fee: {m}.', de: 'Ein ehemaliger Champion bietet {d} einen Tag Meisterkurs an. Honorar: {m}.' },
      choices: [
        { l: { en: 'Book the class ({m})', de: 'Kurs buchen ({m})' }, cost: true, a: function (c) {
          addMoney(-c.mv);
          ['pace', 'racecraft', 'consistency'].forEach(function (k) { c.d[k] = Math.min(99, Math.round((c.d[k] + U.R.range(0.8, 2)) * 10) / 10); });
          return { en: '{d} learned a lot. Pace, racecraft and consistency up.', de: '{d} hat viel gelernt. Tempo, Zweikampf und Konstanz steigen.' };
        } },
        { l: { en: 'Not needed', de: 'Nicht nötig' }, a: function () { return { en: 'The champion goes fishing instead.', de: 'Der Champion geht stattdessen angeln.' }; } }
      ]
    },
    {
      id: 'prank', title: { en: 'Garage prank', de: 'Streich in der Box' }, when: function () { return drivers().length === 2; },
      text: { en: '{d} filled {d2}\'s helmet with jelly. The mechanics are laughing. {d2} is not.', de: '{d} hat den Helm von {d2} mit Wackelpudding gefüllt. Die Mechaniker lachen. {d2} nicht.' },
      choices: [
        { l: { en: 'Laugh along', de: 'Mitlachen' }, a: function (c) { addMorale(c.d, 8); addMorale(c.d2, -5); return { en: 'Team spirit! Mostly.', de: 'Teamgeist! Größtenteils.' }; } },
        { l: { en: 'Strict talk', de: 'Ernstes Gespräch' }, a: function (c) { addMorale(c.d, -6); addMorale(c.d2, 6); return { en: 'Order is restored. {d} rolls their eyes.', de: 'Die Ordnung ist wiederhergestellt. {d} verdreht die Augen.' }; } }
      ]
    },
    {
      id: 'nemProtest', title: { en: 'Rival protest', de: 'Protest der Rivalen' }, when: function () { return !!rival(); },
      setup: function (c) { nemSetup(c); c.m = eco(70); },
      text: { en: '{r} have filed a protest: they claim your car is "suspiciously fast". The stewards want to take it apart.', de: '{r} haben Protest eingelegt: Dein Auto sei „verdächtig schnell“. Die Rennkommissare wollen es zerlegen.' },
      choices: [
        { l: { en: 'Let them inspect', de: 'Prüfen lassen' }, a: function () {
          if (U.R.chance(0.75)) { addRep(3); return { en: 'All legal! {r} look silly in front of the press. Reputation +3.', de: 'Alles legal! {r} blamieren sich vor der Presse. Ruf +3.' }; }
          addMoney(-eco(40)); return { en: 'A sticker was 2 mm too big. A small fine, and {r} are grinning.', de: 'Ein Aufkleber war 2 mm zu groß. Eine kleine Strafe, und {r} grinsen.' };
        } },
        { l: { en: 'Hire a lawyer ({m})', de: 'Anwalt nehmen ({m})' }, cost: true, a: function (c) { addMoney(-c.mv); addRep(1); return { en: 'The protest is thrown out in five minutes. Reputation +1.', de: 'Der Protest fliegt nach fünf Minuten raus. Ruf +1.' }; } }
      ]
    },
    {
      id: 'nemPoach', title: { en: 'Rival poaching', de: 'Die Rivalen werben ab' }, when: function () { return !!rival() && S().staff.crew && S().staff.crew.rating >= 2; },
      setup: function (c) { nemSetup(c); c.e = S().staff.crew.name; c.m = eco(110); },
      text: { en: '{r} want your pit crew chief {e} and wave with a fat contract.', de: '{r} wollen {e}, den Kopf deiner Boxencrew, und wedeln mit einem dicken Vertrag.' },
      choices: [
        { l: { en: 'Counter-offer ({m})', de: 'Gegenangebot ({m})' }, cost: true, a: function (c) { addMoney(-c.mv); drivers().forEach(function (d) { addMorale(d, 3); }); return { en: '{e} stays. The garage cheers, {r} sulk.', de: '{e} bleibt. Die Box jubelt, {r} schmollen.' }; } },
        { l: { en: 'Hide in the parts store', de: 'Im Teilelager verstecken' }, a: function () {
          if (U.R.chance(0.5)) return { en: 'It works! {r} cannot find {e} and give up.', de: 'Klappt! {r} finden {e} nicht und geben auf.' };
          var st = S().staff.crew; st.rating = Math.max(1, st.rating - 1); return { en: '{r} found {e} behind the tyres. Off they go (crew rating -1).', de: '{r} haben {e} hinter den Reifen gefunden. {e} ist weg (Crew-Wertung -1).' };
        } },
        { l: { en: 'Let them go', de: 'Gehen lassen' }, a: function () { var st = S().staff.crew; st.rating = Math.max(1, st.rating - 1); addRP(1); return { en: '{e} leaves for {r} (crew rating -1), but we kept the notebook: +1 research point.', de: '{e} wechselt zu {r} (Crew-Wertung -1), aber das Notizbuch bleibt hier: +1 Forschungspunkt.' }; } }
      ]
    },
    {
      id: 'nemBet', title: { en: 'A public bet', de: 'Eine öffentliche Wette' }, when: function () { var s = S(); return !!rival() && !s.nemesis.bet && s.raceIdx < s.calendar.length; },
      setup: function (c) { nemSetup(c); c.m = eco(120); },
      text: { en: 'On live TV, the boss of {r} bets {m} that they finish ahead of you in the next race. Double or nothing.', de: 'Live im Fernsehen wettet der Chef von {r} um {m}, dass sie im nächsten Rennen vor dir landen. Doppelt oder nichts.' },
      choices: [
        { l: { en: 'Accept the bet ({m})', de: 'Wette annehmen ({m})' }, cost: true, a: function (c) { addMoney(-c.mv); S().nemesis.bet = c.mv; addRep(1); return { en: 'Bet on! {m} on the table. Beat {r} in the next race to get double back.', de: 'Die Wette gilt! {m} liegen auf dem Tisch. Schlag {r} im nächsten Rennen und du kriegst das Doppelte.' }; } },
        { l: { en: 'Laugh it off', de: 'Weglachen' }, a: function () { addRep(-1); return { en: '{r} call us chickens on TV. Reputation -1.', de: '{r} nennen uns im Fernsehen Angsthasen. Ruf -1.' }; } }
      ]
    },
    {
      id: 'nemPrank', title: { en: 'Midnight paint job', de: 'Nächtliche Lackierung' }, when: function () { return !!rival(); },
      setup: function (c) { nemSetup(c); },
      text: { en: 'Someone from {r} sneaked into the paddock at night and painted a moustache on your car.', de: 'Jemand von {r} hat sich nachts ins Fahrerlager geschlichen und deinem Auto einen Schnurrbart gemalt.' },
      choices: [
        { l: { en: 'Prank them back', de: 'Zurückschlagen' }, a: function () {
          if (U.R.chance(0.6)) { addRep(3); drivers().forEach(function (d) { addMorale(d, 5); }); return { en: 'Their transporter is now full of rubber ducks. The fans love it! Reputation +3.', de: 'Ihr Transporter ist jetzt voller Quietscheentchen. Die Fans lieben es! Ruf +3.' }; }
          addRep(-2); return { en: 'Caught red-handed by the marshals. Reputation -2.', de: 'Von den Streckenposten erwischt. Ruf -2.' };
        } },
        { l: { en: 'Keep the moustache', de: 'Schnurrbart behalten' }, a: function () { addRep(2); return { en: 'The moustache car becomes a fan hit. {r} are annoyed. Reputation +2.', de: 'Das Schnurrbart-Auto wird zum Fanliebling. {r} ärgern sich. Ruf +2.' }; } }
      ]
    },
    // ----- driver market: a rival approaches one of our drivers (prio: checked first) -----
    {
      id: 'drvPoach', prio: 0.35, gap: 4, title: { en: 'Transfer rumours', de: 'Wechselgerüchte' },
      when: function () { return !!(M() && M().poachCandidate()); },
      setup: function (c) {
        var d = M().poachCandidate(), tm = M().bidTeam();
        c.d = d; c.d2 = M().mateOf(d); c.r = tm.name; c.teamId = tm.id;
        M().ord(d).poach = true;
        c.m = Math.round(G().driverSalary(d) * 5);
        c.m2v = M().sellFee(d); c.m2 = U.money(c.m2v);
        c.why = d.contract <= 1 ? 1 : 0;
      },
      text: { en: '{r} want {d} and have made an offer behind our back. {d} is tempted. What do you do?', de: '{r} wollen {d} und haben hinter unserem Rücken ein Angebot gemacht. {d} ist in Versuchung. Was tust du?' },
      choices: [
        { l: { en: 'Better contract ({m})', de: 'Besserer Vertrag ({m})' }, cost: true, a: function (c) { addMoney(-c.mv); c.d.contract += 2; addMorale(c.d, 12); return { en: '{d} stays: two more seasons and a big smile.', de: '{d} bleibt: zwei Saisons mehr und ein breites Grinsen.' }; } },
        { l: { en: 'Promise number one', de: 'Nummer eins versprechen' }, when: function (c) { return !!c.d2; }, a: function (c) {
          S().no1 = c.d.id; c.d.contract += 1; addMorale(c.d, 12); addMorale(c.d2, -10);
          return { en: '{d} stays as our number one (+1 season). {d2} is not pleased.', de: '{d} bleibt als unsere Nummer eins (+1 Saison). {d2} ist nicht begeistert.' };
        } },
        { l: { en: 'Sell now (+{m2})', de: 'Jetzt verkaufen (+{m2})' }, a: function (c) {
          M().sellToRival(c.d, c.teamId);
          return { en: '{d} joins {r} for {m2}. The seat is free: fee-free rookies are on the market.', de: '{d} wechselt für {m2} zu {r}. Das Cockpit ist frei: Auf dem Markt gibt es Nachwuchsfahrer ohne Ablöse.' };
        } },
        { l: { en: 'Let them go at season end', de: 'Zum Saisonende gehen lassen' }, a: function (c) {
          c.d.leaving = c.teamId;
          return { en: '{d} races for us until the season ends, then joins {r}.', de: '{d} fährt bis Saisonende für uns und wechselt dann zu {r}.' };
        } }
      ]
    },
    // ----- team orders: the faster driver wants equal treatment (prio) -----
    {
      id: 'equalDemand', prio: 1, gap: 2, title: { en: 'Equal treatment!', de: 'Gleichbehandlung!' },
      when: function () { return !!(M() && M().demandCandidate()); },
      setup: function (c) {
        var d = M().demandCandidate();
        c.d = d; c.d2 = M().mateOf(d); M().ord(d).dem = true;
        c.m = eco(80);
        c.n = M().slighted(d);
      },
      text: { en: '{d} has more points than {d2}, but had to give way {n} times this season. "Either we race as equals, or I am off when my contract ends!"', de: '{d} hat mehr Punkte als {d2}, musste aber diese Saison schon {n}-mal zurückstecken. „Entweder wir fahren gleichberechtigt, oder ich bin weg, wenn mein Vertrag ausläuft!“' },
      choices: [
        { l: { en: 'Promise equal treatment', de: 'Gleichbehandlung versprechen' }, a: function (c) {
          M().ord(c.d).promise = true; if (S().no1 === c.d2.id) S().no1 = null; addMorale(c.d, 8);
          return { en: '{d} is pleased. Better not order them to give way again...', de: '{d} ist zufrieden. Besser keine Stallorder mehr gegen {d}...' };
        } },
        { l: { en: 'Calm them down ({m})', de: 'Beruhigen ({m})' }, cost: true, a: function (c) { addMoney(-c.mv); addMorale(c.d, 5); return { en: 'A bonus and a long talk. {d} grumbles, but stays.', de: 'Ein Bonus und ein langes Gespräch. {d} murrt, bleibt aber.' }; } },
        { l: { en: 'The orders stand', de: 'Die Stallorder bleibt' }, a: function (c) {
          c.d.noExtend = true; addMorale(c.d, -10);
          return { en: '{d} slams the door: no contract extension with us. Only a title could change that.', de: '{d} knallt die Tür zu: keine Vertragsverlängerung mit uns. Nur ein Titel könnte das ändern.' };
        } }
      ]
    }
  ];

  var current = null;

  function fill(str, c) {
    return String(str).replace(/\{(\w+)\}/g, function (m, k) {
      if (k === 'd') return c.d ? c.d.name : '';
      if (k === 'd2') return c.d2 ? c.d2.name : '';
      return c[k] != null ? c[k] : m;
    });
  }

  // Roll for an event after a race. Returns true if one is waiting.
  function roll() {
    var s = S();
    if (!s || s.pending || s.stats.races < 2) return false;
    s.evLast = s.evLast || {};
    var ds = drivers();
    if (!ds.length) return false;
    // Urgent story moments (poaching, team-order revolt) come first.
    var prio = EVENTS.filter(function (e) { return e.prio && (s.stats.races - (s.evLast[e.id] || -99)) > (e.gap || 4) && e.when(); });
    var e = null;
    prio.forEach(function (x) { if (!e && U.R.chance(x.prio)) e = x; });
    if (!e) {
      if (!U.R.chance(0.42)) return false;
      var pool = EVENTS.filter(function (e) { return !e.prio && (!e.when || e.when()) && (s.stats.races - (s.evLast[e.id] || -99)) > 8; });
      if (!pool.length) return false;
      e = U.R.pick(pool);
    }
    return start(e);
  }
  // Start a given event now (also used by tests). Returns true if it can run.
  function force(id) {
    var s = S(), e = EVENTS.filter(function (x) { return x.id === id; })[0];
    if (!s || !e || (e.when && !e.when()) || !drivers().length) return false;
    s.evLast = s.evLast || {};
    return start(e);
  }
  function start(e) {
    var s = S(), ds = drivers();
    var c = { d: U.R.pick(ds) };
    c.d2 = ds.filter(function (x) { return x !== c.d; })[0] || null;
    if (e.setup) e.setup(c);
    if (c.m != null && typeof c.m === 'number') { c.mv = c.m; c.m = U.money(c.m); }
    if (c.mv == null && c.m != null) c.mv = 0;
    s.evLast[e.id] = s.stats.races;
    current = { e: e, c: c };
    return true;
  }

  // Outcome hint for a choice, read from what its code can do: reputation, morale, money gained,
  // fans, research points, and a dice for a risky outcome. Language neutral (icons and numbers).
  var hintCache = {};
  function hintOf(ch) {
    var src = ch.a.toString();
    if (hintCache[src] != null) return hintCache[src];
    var IC = ['⭐', '🙂', '👥', '🔬'], kinds = [[], [], [], []], m;
    function grab(re, k, sgn) { while ((m = re.exec(src))) kinds[k].push(sgn ? (m[1].charAt(0) === '-' ? -1 : 1) : parseFloat(m[1])); }
    grab(/addRep\(\s*(-?[\d.]+)\s*\)/g, 0);
    grab(/addMorale\([^,]+,\s*(-?[\d.]+)\s*\)/g, 1);
    grab(/addFans\(\s*(-?[\d.]+)\s*\)/g, 2, true);
    grab(/addRP\(\s*(-?[\d.]+)\s*\)/g, 3);
    var parts = [];
    function f(n) { return (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n); }
    kinds.forEach(function (v, k) {
      if (!v.length) return;
      var lo = Math.min.apply(null, v), hi = Math.max.apply(null, v);
      parts.push(IC[k] + ' ' + (lo === hi ? f(lo) : f(lo) + '…' + f(hi)));
    });
    if (/addMoney\(\s*[^-\s)]/.test(src)) parts.push('💰+');
    if (/chance\(/.test(src)) parts.push('🎲');
    return (hintCache[src] = parts.join('  '));
  }

  function view() {
    if (!current) return null;
    var e = current.e, c = current.c;
    return {
      title: L(e.title), text: fill(L(e.text), c),
      choices: e.choices.map(function (ch) { return { label: fill(L(ch.l), c), disabled: !!ch.cost && S().money < c.mv, hidden: !!ch.when && !ch.when(c), hint: hintOf(ch) }; })
    };
  }

  function choose(i) {
    if (!current) return null;
    var e = current.e, c = current.c, ch = e.choices[i];
    if (!ch || (ch.when && !ch.when(c))) return null;
    if (ch.cost && S().money < c.mv) return { error: RCM.t('Not enough money.') };
    if (e.id === 'poach') c.e = S().staff.engineer.name;
    var res = ch.a(c);
    if (e.id === 'poach' && i === 1) c.n = S().staff.engineer.name;
    var text = fill(L(res), c);
    RCM.Game.news(e.title ? L(e.title) + ': ' + text : text);
    current = null;
    RCM.Game.save();
    return { text: text };
  }

  return { roll: roll, force: force, view: view, choose: choose, get pending() { return !!current; }, EVENTS: EVENTS };
})();
