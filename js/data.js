// Static game data: racing classes, names, tyres, facilities, perks.
RCM.D = (function () {
  // Rules per class drive which systems are active in a race.
  //  tires:   tyre wear + compound choice
  //  pits:    pit stops possible
  //  weather: rain can happen
  //  night:   race is (partly) in the dark
  //  energy:  'none' | 'battery' (E-racing, attack mode) | 'boost' (future classes)
  //  shield:  future classes take damage instead of wearing tyres; pit lane recharges
  //  pads:    boost pads on track refill boost energy
  var CLASSES = [
    {
      id: 'soapbox', name: 'Soapbox Derby', short: 'SOAP', vehicle: 'soapbox',
      desc: 'Wooden crates, pram wheels and zero horsepower. Gravity is your engine.',
      laps: 3, races: 5, tier: 22, econ: 1, kmh: [18, 42], themes: ['suburb'],
      rules: { tires: false, pits: false, weather: false, night: false, energy: 'none', shield: false, pads: false },
      risk: 0.6, width: 22, entry: 0
    },
    {
      id: 'kart', name: 'Go-Kart Cup', short: 'KART', vehicle: 'kart',
      desc: 'Lawnmower engines and tyre walls. Where every legend starts.',
      laps: 4, races: 6, tier: 28, econ: 2.2, kmh: [40, 90], themes: ['kartpark', 'suburb'],
      rules: { tires: true, pits: false, weather: false, night: false, energy: 'none', shield: false, pads: false },
      risk: 0.7, width: 22, entry: 2500
    },
    {
      id: 'superkart', name: 'Superkart Series', short: 'SKRT', vehicle: 'superkart',
      desc: 'Karts with gearboxes and fairings. Terrifyingly low to the ground.',
      laps: 4, races: 6, tier: 33, econ: 4.2, kmh: [60, 150], themes: ['kartpark', 'coast'],
      rules: { tires: true, pits: false, weather: true, night: false, energy: 'none', shield: false, pads: false },
      risk: 0.8, width: 24, entry: 9000
    },
    {
      id: 'moto', name: 'Moto 250', short: 'M250', vehicle: 'bike',
      desc: 'Two wheels, lots of lean. Crashes are frequent and spectacular.',
      laps: 4, races: 7, tier: 38, econ: 7.5, kmh: [80, 210], themes: ['coast', 'forest'],
      rules: { tires: true, pits: false, weather: true, night: false, energy: 'none', shield: false, pads: false, bike: true },
      risk: 1.5, width: 24, entry: 22000
    },
    {
      id: 'fjunior', name: 'Formula Junior', short: 'FJR', vehicle: 'formula',
      desc: 'First real single-seaters. Pit stops! Strategy! Tears!',
      laps: 5, races: 7, tier: 43, econ: 13, kmh: [90, 230], themes: ['forest', 'city'],
      rules: { tires: true, pits: true, weather: true, night: false, energy: 'none', shield: false, pads: false },
      risk: 0.9, width: 26, entry: 50000
    },
    {
      id: 'touring', name: 'Touring Car Clash', short: 'TCC', vehicle: 'touring',
      desc: 'Family saloons with roll cages. Rubbing is racing.',
      laps: 5, races: 7, tier: 48, econ: 22, kmh: [90, 240], themes: ['city', 'suburb'],
      rules: { tires: true, pits: true, weather: true, night: false, energy: 'none', shield: false, pads: false },
      risk: 0.8, width: 26, entry: 110000, contact: true
    },
    {
      id: 'rally', name: 'Rallycross', short: 'RX', vehicle: 'rally',
      desc: 'Gravel, jumps and mud. Grip is a rumour.',
      laps: 5, races: 7, tier: 52, econ: 36, kmh: [80, 200], themes: ['desert', 'snow', 'forest'],
      rules: { tires: true, pits: true, weather: true, night: false, energy: 'none', shield: false, pads: false, gravel: true },
      risk: 1.2, width: 26, entry: 220000
    },
    {
      id: 'superbike', name: 'Superbike World', short: 'SBK', vehicle: 'bike',
      desc: '200 horsepower strapped to a bicycle. What could go wrong?',
      laps: 5, races: 8, tier: 56, econ: 58, kmh: [120, 310], themes: ['coast', 'city', 'forest'],
      rules: { tires: true, pits: true, weather: true, night: false, energy: 'none', shield: false, pads: false, bike: true },
      risk: 1.6, width: 26, entry: 400000
    },
    {
      id: 'gt', name: 'GT Masters', short: 'GT', vehicle: 'gt',
      desc: 'Shiny supercars, rich sponsors, even richer egos.',
      laps: 5, races: 8, tier: 60, econ: 95, kmh: [120, 300], themes: ['city', 'coast', 'forest'],
      rules: { tires: true, pits: true, weather: true, night: false, energy: 'none', shield: false, pads: false },
      risk: 0.8, width: 28, entry: 750000, contact: true
    },
    {
      id: 'fpro', name: 'Formula Pro', short: 'FPRO', vehicle: 'formula',
      desc: 'The final step before the big league. Everyone is fast. Everyone.',
      laps: 6, races: 8, tier: 65, econ: 150, kmh: [140, 330], themes: ['forest', 'city', 'desert'],
      rules: { tires: true, pits: true, weather: true, night: false, energy: 'none', shield: false, pads: false },
      risk: 0.9, width: 28, entry: 1300000
    },
    {
      id: 'endurance', name: 'Endurance Prototypes', short: 'ENDU', vehicle: 'proto',
      desc: 'Day turns to night. Machines and nerves are pushed to the limit.',
      laps: 6, races: 6, tier: 69, econ: 230, kmh: [150, 340], themes: ['forest', 'night'],
      rules: { tires: true, pits: true, weather: true, night: true, energy: 'none', shield: false, pads: false },
      risk: 0.9, width: 28, entry: 2200000, reliabilityStress: 1.8
    },
    {
      id: 'fapex', name: 'Formula Apex', short: 'APEX', vehicle: 'apex',
      desc: 'The pinnacle of motorsport. Supposedly.',
      laps: 6, races: 10, tier: 74, econ: 360, kmh: [160, 360], themes: ['city', 'desert', 'forest', 'night'],
      rules: { tires: true, pits: true, weather: true, night: false, energy: 'none', shield: false, pads: false },
      risk: 0.9, width: 28, entry: 4000000
    },
    {
      id: 'eformula', name: 'E-Formula', short: 'E-F', vehicle: 'eformula',
      desc: 'Silent but violent. Manage the battery or coast home in shame.',
      laps: 6, races: 8, tier: 78, econ: 520, kmh: [160, 340], themes: ['city', 'neon'],
      rules: { tires: true, pits: false, weather: true, night: false, energy: 'battery', shield: false, pads: false },
      risk: 0.9, width: 28, entry: 6500000
    },
    {
      id: 'hover', name: 'Hover Series', short: 'HOVR', vehicle: 'hover',
      desc: 'Wheels are so last century. Skim the track on a cushion of air.',
      laps: 6, races: 8, tier: 82, econ: 760, kmh: [250, 520], themes: ['neon', 'desert'],
      rules: { tires: false, pits: true, weather: false, night: false, energy: 'boost', shield: true, pads: true },
      risk: 1.0, width: 30, entry: 10000000
    },
    {
      id: 'antigrav', name: 'Anti-Grav League', short: 'AGL', vehicle: 'antigrav',
      desc: 'Magnetic tracks, boost pads and pilots with questionable life choices.',
      laps: 6, races: 9, tier: 86, econ: 1100, kmh: [400, 900], themes: ['neon', 'space'],
      rules: { tires: false, pits: true, weather: false, night: false, energy: 'boost', shield: true, pads: true },
      risk: 1.1, width: 30, entry: 16000000, contact: true
    },
    {
      id: 'orbital', name: 'Orbital Grand Prix', short: 'ORBT', vehicle: 'orbital',
      desc: 'Racing on rings around Saturn. Solar flares included at no extra cost.',
      laps: 6, races: 9, tier: 90, econ: 1600, kmh: [700, 1500], themes: ['space'],
      rules: { tires: false, pits: true, weather: false, night: false, energy: 'boost', shield: true, pads: true, flares: true },
      risk: 1.1, width: 32, entry: 26000000
    },
    {
      id: 'ultimate', name: 'The Ultimate League', short: 'ULT', vehicle: 'ultimate',
      desc: 'The best teams in the galaxy. Win this and you are a legend forever.',
      laps: 7, races: 10, tier: 94, econ: 2400, kmh: [900, 2400], themes: ['space', 'neon'],
      rules: { tires: false, pits: true, weather: false, night: false, energy: 'boost', shield: true, pads: true, flares: true },
      risk: 1.2, width: 32, entry: 42000000, contact: true
    }
  ];

  var TRACK_NAMES = {
    soapbox: ['Grandma\'s Driveway', 'Maple Street Hill', 'Cul-de-Sac Classic', 'Church Fete Circuit'],
    kart: ['Rusty Tyre Park', 'Lawnmower Ring', 'Ice Cream Hairpins', 'Parking Lot GP'],
    superkart: ['Seagull Bay', 'Pier Pressure', 'Low Rider Loop', 'Sunscreen Raceway'],
    moto: ['Lean Machine Ring', 'Pinecone Park', 'Gravel Trap Gardens', 'Wheelie Point'],
    fjunior: ['Old Oak Circuit', 'Chicane City', 'Rookie Ridge', 'Mossy Bends'],
    touring: ['Bumper Boulevard', 'Supermarket Sprint', 'Dent Valley', 'Roundabout Royale'],
    rally: ['Dustbowl Mile', 'Mud Pie Loop', 'Frostbite Forest', 'Pebble Pandemonium'],
    superbike: ['Kneeslider Coast', 'Highside Hills', 'Throttle Bay', 'Elbow Down Park'],
    gt: ['Yacht Harbour GP', 'Billionaire Bends', 'Champagne Coast', 'Velvet Rope Ring'],
    fpro: ['Proving Grounds', 'Sandstorm Speedway', 'Bridge of Doubt', 'Forest Flatout'],
    endurance: ['Twelve Hours of Yawn', 'Midnight Mulsanne', 'Coffee Pot Circuit', 'Owl Forest'],
    fapex: ['Grand Avenue GP', 'Mirage Raceway', 'Temple of Speed', 'Lights Out Loop', 'Neon Harbour'],
    eformula: ['Silent Streets', 'Charging Station GP', 'Volt Avenue', 'Pixel Plaza'],
    hover: ['Mirage Flats', 'Synthwave Strip', 'Static Shock Ring', 'Cushion Canyon'],
    antigrav: ['Magnet Spire', 'Gravity Well', 'Ultraviolet Ring', 'Plasma Corkscrew'],
    orbital: ['Saturn Ring Road', 'Asteroid Alley', 'Dark Side Dash', 'Comet Tail Circuit'],
    ultimate: ['Galactic Core', 'Event Horizon', 'Supernova Speedway', 'Infinity Loop', 'Big Bang Boulevard']
  };

  var FIRST = ['Max', 'Lena', 'Kai', 'Sofia', 'Tom', 'Mia', 'Luca', 'Ava', 'Finn', 'Nora', 'Leo', 'Emma', 'Hugo', 'Zoe', 'Rico', 'Ines',
    'Jonas', 'Yuki', 'Mateo', 'Freya', 'Oscar', 'Lara', 'Felix', 'Anya', 'Diego', 'Elsa', 'Nico', 'Isla', 'Theo', 'Maya', 'Ravi', 'Chloe',
    'Bruno', 'Amara', 'Sven', 'Keiko', 'Pablo', 'Greta', 'Omar', 'Hana', 'Marco', 'Vera', 'Axel', 'Juno', 'Dante', 'Tilda', 'Kenji', 'Rosa',
    'Bjorn', 'Lucia', 'Arlo', 'Nadia', 'Emil', 'Priya', 'Otto', 'Selma', 'Igor', 'Wren', 'Caspar', 'Dina'];
  var LAST = ['Speedwell', 'Throttleton', 'Kowalski', 'Gearhart', 'Rossi', 'Lindqvist', 'Nakamura', 'Fernandes', 'Brakeman', 'Okafor',
    'Vettori', 'Pitstopoulos', 'Schumann', 'Apexton', 'Drifter', 'Moreau', 'Hakkinen', 'Castillo', 'Burnout', 'Novak', 'Sato', 'Weber',
    'Laptime', 'Duval', 'Petrov', 'Kerbside', 'Oversteer', 'Fontaine', 'Marquez', 'Van Dijk', 'Bianchi', 'Tanaka', 'Kowal', 'Revsworth',
    'Chicane', 'Mueller', 'Silva', 'Andersson', 'Dubois', 'Ozturk', 'Gripley', 'Haas', 'Lambda', 'Wheeler', 'Torque', 'Nitro',
    'Piston', 'Sparkplug', 'Clutchfield', 'Rivera', 'Kimura', 'Larsen', 'Esposito', 'Bloom', 'Vortex', 'Zephyr', 'Quasar'];

  // Team names get more absurd/futuristic as classes go up.
  var TEAM_PARTS = {
    early: {
      a: ['Pram', 'Biscuit', 'Treehouse', 'Garden Gnome', 'Lemonade', 'Paper Plane', 'Hamster', 'Lawnmower', 'Sandbox', 'Rubber Duck', 'Bin Lid', 'Gravy'],
      b: ['Racing', 'Raiders', 'Rockets', 'Speedsters', 'Crew', 'Motorsport', 'Gang', 'Squad', 'Bros', 'Club']
    },
    mid: {
      a: ['Apex', 'Torque', 'Vanguard', 'Redline', 'Monarch', 'Falcon', 'Stallion', 'Phoenix', 'Cobalt', 'Titan', 'Sterling', 'Blackwood', 'Scuderia Rossa', 'Viper', 'Meridian', 'Kestrel'],
      b: ['Racing', 'Motorsport', 'Engineering', 'Works Team', 'Performance', 'Dynamics', 'GP', 'Competition', 'Autosport']
    },
    future: {
      a: ['Nebula', 'Quantum', 'Hyperion', 'Neon', 'Photon', 'Zero-G', 'Plasma', 'Starforge', 'Void', 'Tachyon', 'Solaris', 'Ion', 'Cosmo', 'Andromeda', 'Graviton', 'Pulsar'],
      b: ['Syndicate', 'Collective', 'Dynamics', 'Industries', 'Corp', 'Racing Unit', 'Armada', 'Labs', 'Systems', 'Orbital']
    }
  };

  var SPONSOR_NAMES = {
    early: ['Auntie Pat\'s Pies', 'Bob\'s Bait & Tackle', 'Mega Glue Sticks', 'Crunchy Crisps', 'Local Dentist', 'Sparkle Car Wash', 'Fizz Pop Soda',
      'Grandpa\'s Garage', 'Sunny Side Eggs', 'Bubble Gum Co.', 'Corner Kebab', 'Duck Tape Ltd.', 'Happy Hamster Pet Shop', 'Pizza Planet Express'],
    mid: ['TurboCola', 'Gripmaster Tyres', 'Velocity Bank', 'Nordic Energy', 'Hyperlube Oil', 'Sprint Telecom', 'Atlas Insurance', 'Krono Watches',
      'Redline Energy Drink', 'Ostrich Airlines', 'FastFurniture', 'Bolt Couriers', 'Lumen Electronics', 'Paragon Petrol', 'Crypto Something'],
    future: ['OmniCorp', 'Quantum Snacks', 'Starlink-ish', 'Nebula Noodles', 'Dyson Sphere Ltd.', 'Warp Insurance', 'Plasma Pop', 'Galactic Bank',
      'Cyber Socks', 'Asteroid Mining Co.', 'Hologram Hats', 'Meteor Mints', 'Robo Butlers Inc.', 'Antimatter Energy']
  };

  // Tyre compounds: grip multiplier (dry / wet) and wear rate (per race distance).
  var TYRES = {
    S: { name: 'Soft', color: '#e8443a', dry: 1.05, wet: 0.72, wear: 1.7 },
    M: { name: 'Medium', color: '#f2c94c', dry: 1.00, wet: 0.74, wear: 1.05 },
    H: { name: 'Hard', color: '#e8e8e8', dry: 0.955, wet: 0.70, wear: 0.65 },
    W: { name: 'Wet', color: '#3f8de0', dry: 0.86, wet: 0.95, wear: 1.6 }
  };

  var PARTS = [
    { id: 'engine', name: 'Engine', desc: 'Top speed and acceleration', icon: 'ENG' },
    { id: 'chassis', name: 'Chassis', desc: 'Cornering grip and braking', icon: 'CHS' },
    { id: 'aero', name: 'Aerodynamics', desc: 'High-speed cornering, less drag', icon: 'AER' },
    { id: 'reliability', name: 'Reliability', desc: 'Fewer breakdowns, less tyre/shield wear', icon: 'REL' }
  ];

  // Research tree: per car area two branches that exclude each other (pick
  // one, respec to switch). Each branch has RES_MAX levels; level n costs
  // RES_COST[n-1] research points. Effects live in RCM.Sim.specFx.
  var RESEARCH = [
    { area: 'aero', branches: [
      { id: 'df', name: 'High downforce', desc: 'Faster on twisty tracks and in the wet, slower on fast tracks.' },
      { id: 'ld', name: 'Low drag', desc: 'Faster on fast tracks, slower on twisty tracks.' }] },
    { area: 'engine', branches: [
      { id: 'pw', name: 'Power', desc: 'More speed, best on fast tracks. Uses more fuel/energy, more failures.' },
      { id: 'ef', name: 'Efficiency', desc: 'Less fuel/energy use, fewer failures. A touch less speed.' }] },
    { area: 'chassis', branches: [
      { id: 'mg', name: 'Mechanical grip', desc: 'Grip in the rain and on gravel, fewer mistakes. Duller in the dry.' },
      { id: 'rs', name: 'Responsiveness', desc: 'Sharper on dry twisty tracks. Worse in the rain and on gravel.' }] },
    { area: 'reliability', branches: [
      { id: 'du', name: 'Durability', desc: 'Far fewer failures, less tyre wear. Slightly heavier.' },
      { id: 'lw', name: 'Lightweight', desc: 'Quicker acceleration and braking. More failures and tyre wear.' }] }
  ];
  var RES_MAX = 3, RES_COST = [3, 6, 10];

  var FACILITIES = [
    { id: 'workshop', name: 'Workshop', desc: 'Raises the max upgrade level for car parts.' },
    { id: 'rnd', name: 'R&D Centre', desc: 'Cheaper upgrades. Keeps know-how when you move up a class.' },
    { id: 'simulator', name: 'Simulator', desc: 'Drivers improve faster between races.' },
    { id: 'marketing', name: 'Marketing Office', desc: 'More sponsor slots and better deals.' },
    { id: 'pitlane', name: 'Pit Garage', desc: 'Faster pit stops and better race-day repairs.' }
  ];
  var FACILITY_MAX = 20;

  var STAFF_ROLES = [
    { id: 'engineer', name: 'Chief Engineer', desc: 'Better setups and cheaper upgrades' },
    { id: 'crew', name: 'Pit Crew Chief', desc: 'Faster pit stops, fewer breakdowns' },
    { id: 'commercial', name: 'Commercial Director', desc: 'Higher sponsor income' }
  ];

  var PERKS = [
    { id: 'funds', name: 'Old Money', desc: '+75% starting cash and +10% prize money per level.', max: 5 },
    { id: 'knowhow', name: 'Know-How', desc: 'Start every new class with +1 level on all parts per level.', max: 3 },
    { id: 'staff', name: 'Old Friends', desc: 'Start with better staff (+1 rating per level).', max: 4 },
    { id: 'fame', name: 'Famous Name', desc: '+10 starting reputation per level. Better sponsors.', max: 4 },
    { id: 'scout', name: 'Talent Scout', desc: 'Better drivers appear on the market.', max: 4 },
    { id: 'facility', name: 'Head Start', desc: 'All facilities start four levels higher per level.', max: 2 }
  ];

  // ---------- story events between races ----------
  // era: early (classes 1-4) | mid (5-12) | future (13-17) | any.
  // need: requirements ('sponsor', 'two' = two drivers, 'eng', 'rival').
  // Placeholders: {d} driver, {d2} team-mate, {rival} rival team, {boss}
  // its boss, {eng} chief engineer, {sp} sponsor, {track} next track,
  // {part} a car part, {stake} bet stake.
  // fx keys: money (x class economy x100), rep, mor (driver {d}), mor2
  // ({d2}), morAll, rp, pot ({d} potential), part (+-1 level on {part}),
  // partPay (fraction of {part}'s upgrade cost), spon (sponsor pay factor;
  // reputation when there are none), eng (engineer rating), bet, chain.
  // Risky choices: p (success chance), win / lose fx, rw / rl texts.
  // Every choice is a trade-off; tools/simtest.js checks the balance.
  var EVENTS = [
    // --- early: kids, garages, neighbourhood chaos ---
    { id: 'lemonade', era: 'early', icon: '&#127819;', title: 'Lemonade Stand', text: '{d} wants to run a lemonade stand in the paddock to pay for new wheels. Mum has already bought the lemons.',
      opts: [{ l: 'Sell, sell, sell!', fx: { money: 2.5, rep: -3, mor: -10 }, r: 'Sticky profits! The judges complain about the wasps.' },
        { l: 'Racing comes first', fx: { mor: 6, money: -0.5 }, r: '{d} sulks for a minute, then practises cornering with a lemon in each hand.' }] },
    { id: 'dog', era: 'early', icon: '&#128021;', title: 'Paddock Dog', text: 'A scruffy dog has adopted the team and refuses to leave. It has already eaten a spark plug.',
      opts: [{ l: 'Make it the mascot', fx: { rep: 4, money: -1.5, morAll: 5 }, r: 'Sir Barksalot gets a tiny helmet. The fans go wild.' },
        { l: 'Find its owner', fx: { money: 0.5, morAll: -5 }, r: 'A small reward from the owner. The drivers are heartbroken.' }] },
    { id: 'gnome', era: 'early', icon: '&#127877;', need: ['rival'], title: 'The Great Gnome Heist', text: '{rival} has "borrowed" your lucky garden gnome. Their boss {boss} denies everything.',
      opts: [{ l: 'Stage a rescue mission', fx: {}, p: 0.5, win: { rep: 3, morAll: 8 }, lose: { rep: -3, money: -1 }, rw: 'Gnome rescued at midnight! Morale is sky-high.', rl: 'Caught climbing their fence. Mum had to come and get you.' },
        { l: 'Buy a new gnome', fx: { money: -0.3 }, r: 'The new gnome looks shifty. Nobody trusts it.' }] },
    { id: 'homework', era: 'early', icon: '&#128218;', title: 'Homework Crisis', text: "{d}'s teacher calls: no more racing until the maths homework is done.",
      opts: [{ l: 'Hire a tutor', fx: { money: -1.5, pot: 3 }, r: '{d} now understands racing lines AND fractions.' },
        { l: 'Homework in the pits', fx: { mor: -8, rep: 1 }, r: 'Done between heats. Mostly. The teacher is impressed.' },
        { l: 'Forge a sick note', fx: {}, p: 0.6, win: { mor: 6 }, lose: { rep: -5, mor: -6 }, rw: 'Nobody noticed. {d} is thrilled.', rl: 'The note was signed "A. Parent". Busted.' }] },
    { id: 'grandpa', era: 'early', icon: '&#128116;', title: "Grandpa's Engine", text: 'Grandpa found an old engine in his shed. "Runs on diesel and spite," he says.',
      opts: [{ l: 'Bolt it on!', fx: { money: -0.6 }, p: 0.5, win: { part: 1 }, lose: { money: -1 }, rw: 'It works! {part} +1. Grandpa is unbearable now.', rl: 'It exploded in a cloud of pipe smoke. New parts needed.' },
        { l: 'Sell it for scrap', fx: { money: 1, morAll: -8 }, r: 'Grandpa sighs. The team feels like traitors.' }] },
    { id: 'tyres', era: 'early', icon: '&#128690;', need: ['rival'], title: 'Bike Pump Sabotage', text: "Someone let the air out of your tyres overnight. The footprints lead to {rival}'s treehouse.",
      opts: [{ l: 'Complain to the officials', fx: { money: 0.8, rep: -2 }, r: '{rival} pays for new tyres. You are now known as the tattletales.' },
        { l: 'Water balloon revenge', fx: {}, p: 0.5, win: { morAll: 10, rep: 1 }, lose: { rep: -4, money: -0.8 }, rw: 'Direct hit! {boss} is soaked. Worth it.', rl: 'You hit a race official instead. Oops.' },
        { l: 'Rise above it', fx: { rep: 2, morAll: -5 }, r: 'Very mature. Very boring. The press approves.' }] },
    { id: 'icecream', era: 'early', icon: '&#127846;', title: 'Ice Cream Deal', text: 'The ice cream van offers cash if your drivers race in waffle-cone helmets.',
      opts: [{ l: 'Deal! Cones on!', fx: { money: 2, rep: -3, morAll: -5 }, r: 'Easy money. Your drivers smell of vanilla for a week.' },
        { l: 'Politely decline', fx: {}, r: 'The van drives off playing a very sad tune.' }] },
    { id: 'talent', era: 'early', icon: '&#127908;', title: 'Talent Show', text: 'The village talent show wants your drivers on stage. First prize: free pizza for a year.',
      opts: [{ l: 'Enter (and dance)', fx: {}, p: 0.5, win: { money: 1, rep: 3 }, lose: { rep: -2, mor: -8 }, rw: 'A standing ovation for the "Pit Stop Shuffle"!', rl: '{d} tripped over the microphone cable. On camera.' },
        { l: 'We are racers, not dancers', fx: { mor: 3, rep: -1 }, r: 'The village is disappointed. {d} is relieved.' }] },
    // --- mid: pro paddock drama ---
    { id: 'payrise', era: 'mid', icon: '&#128176;', title: 'The Agent', text: '{d} has hired an agent. The agent wears sunglasses indoors and wants more money.',
      opts: [{ l: 'Pay a loyalty bonus', fx: { money: -1.5, mor: 20 }, r: '{d} is happy. The agent buys more sunglasses.' },
        { l: 'Refuse', fx: { mor: -10, rep: 1 }, r: '{d} slams the motorhome door. The press likes your backbone.' },
        { l: 'Promise a raise later', fx: { mor: 8, chain: 'payrise2' }, r: '"Later" is a wonderful word. For now.' }] },
    { id: 'payrise2', era: 'any', chainOnly: true, icon: '&#128374;', title: 'The Agent Returns', text: '"You promised." The agent of {d} is back. Still wearing the sunglasses.',
      opts: [{ l: 'Pay up', fx: { money: -1.5, mor: 10 }, r: 'Promise kept. {d} sends you a thank-you emoji.' },
        { l: 'Stall again', fx: { mor: -15, rep: -1 }, r: 'The agent leaks the story. Awkward.' }] },
    { id: 'scandal', era: 'mid', icon: '&#128248;', title: 'Paparazzi!', text: 'Photos show {d} at a party the night before the race, wearing the trophy as a hat.',
      opts: [{ l: 'Fine the driver', fx: { money: 1, mor: -15, rep: 1 }, r: 'Discipline restored. {d} is furious.' },
        { l: 'Laugh it off online', fx: {}, p: 0.6, win: { rep: 4 }, lose: { rep: -5, spon: -0.1 }, rw: 'The trophy hat becomes a meme. Merch sells out!', rl: 'The sponsors are not laughing.' },
        { l: 'Deny everything', fx: { rep: -2 }, r: '"That was a different trophy." Nobody believes you.' }] },
    { id: 'stunt', era: 'mid', icon: '&#127916;', need: ['sponsor'], title: 'Sponsor Stunt', text: '{sp} wants {d} to jump a car over twelve buses for a TV advert.',
      opts: [{ l: 'Do the jump', fx: {}, p: 0.6, win: { spon: 0.1, rep: 2 }, lose: { money: -2, mor: -10 }, rw: 'Twelve buses! {sp} pays a bonus on every race.', rl: 'Eleven buses. The twelfth is now a convertible.' },
        { l: 'Use a stunt double', fx: { spon: 0.05, money: -1 }, r: 'The double has a fake moustache. {sp} is mostly happy.' },
        { l: 'Refuse', fx: { spon: -0.05, mor: 5 }, r: '{d} is relieved. {sp} is grumpy.' }] },
    { id: 'invention', era: 'mid', icon: '&#128161;', title: 'Mad Mechanic', text: 'Your mechanic has invented a "turbo flux valve". It is mostly duct tape. It might be genius.',
      opts: [{ l: 'Fund the prototype', fx: { money: -1.5 }, p: 0.5, win: { rp: 3 }, lose: {}, rw: 'Genius! The engineers learn a lot (+3 RP).', rl: 'It was just duct tape after all.' },
        { l: 'Sell the patent', fx: { money: 1, morAll: -6 }, r: 'A rival team buys it. The mechanic sulks in the tyre store.' }] },
    { id: 'poach', era: 'mid', icon: '&#127907;', need: ['eng', 'rival'], title: 'Poacher Alert', text: '{rival} is trying to poach your engineer {eng}. {boss} has offered a company hovercraft.',
      opts: [{ l: 'Counter-offer', fx: { money: -1.5, rp: 1 }, r: '{eng} stays, and is extra motivated.' },
        { l: 'Let them go (for a fee)', fx: { eng: -1, money: 3.5 }, r: '{eng} leaves. {rival} pays a juicy compensation fee.' },
        { l: 'Appeal to loyalty', fx: {}, p: 0.6, win: { rep: 1 }, lose: { eng: -1, money: 1 }, rw: '{eng} stays out of love for the team. Sniff.', rl: 'Loyalty lost to the hovercraft.' }] },
    { id: 'fanclub', era: 'mid', icon: '&#128227;', title: 'Fan Club', text: 'A fan club has formed! Matching T-shirts, a newsletter and very strong opinions about tyres.',
      opts: [{ l: 'Fund a fan zone', fx: { money: -2, rep: 5 }, r: 'The fan zone is packed. Someone brought a brass band.' },
        { l: 'Send signed photos', fx: { money: -0.3, morAll: 5 }, r: 'The drivers sign 500 photos and feel like rock stars.' },
        { l: 'Ignore them', fx: { rep: -2 }, r: 'The next newsletter is titled "BETRAYAL".' }] },
    { id: 'storm', era: 'mid', icon: '&#127786;', title: 'Storm Warning', text: 'A storm is forecast for the next race weekend. The insurance salesman is smiling.',
      opts: [{ l: 'Buy insurance', fx: { money: -0.6 }, r: 'Covered. The salesman smiles even wider.' },
        { l: 'Risk it', fx: {}, p: 0.65, win: { money: 0.3 }, lose: { money: -2.5 }, rw: 'The storm misses. You spend the savings on doughnuts.', rl: 'The hospitality tent is now in the next county.' }] },
    { id: 'interview', era: 'mid', icon: '&#127897;', title: 'Live TV Interview', text: 'A reporter asks {d}: "Is your car rubbish, or are you?"',
      opts: [{ l: '"The car is a rocket!"', fx: { spon: 0.05, mor: -8 }, r: 'The sponsors love it. {d} secretly disagrees.' },
        { l: '"We will win next time!"', fx: {}, p: 0.5, win: { rep: 4, mor: 8 }, lose: { rep: -4, mor: -8 }, rw: 'Confidence! The fans believe again.', rl: 'The clip is replayed every time you lose. Ouch.' },
        { l: '"No comment."', fx: { rep: -1 }, r: 'Boring, but safe.' }] },
    { id: 'goat', era: 'mid', icon: '&#128016;', title: 'Simulator Glitch', text: 'The simulator crashed and {d} spent all night racing a virtual goat. Lap times went up.',
      opts: [{ l: 'Keep goat mode', fx: { pot: 2, money: -1 }, r: 'Goat mode becomes official training. {d} has never been sharper.' },
        { l: 'Factory reset', fx: { rp: 0.5, mor: -5 }, r: 'The data is useful. {d} misses the goat.' }] },
    { id: 'docu', era: 'mid', icon: '&#127909;', title: 'Documentary Crew', text: 'A streaming service wants a fly-on-the-wall series about your team. Swearing will be bleeped.',
      opts: [{ l: 'Roll cameras!', fx: { money: 2, morAll: -12 }, p: 0.5, win: { rep: 3 }, lose: { rep: -4 }, rw: 'Season one is a hit. Your engineer is now famous.', rl: 'Episode 3 shows you crying over a spreadsheet.' },
        { l: 'Not interested', fx: {}, r: 'They film the team next door instead. Their show flops.' }] },
    // --- future: space absurdity ---
    { id: 'alien', era: 'future', icon: '&#128125;', title: 'Alien Sponsor', text: 'A sponsor from the Andromeda galaxy offers a fortune. Their contract is written in smells.',
      opts: [{ l: 'Sign it (sniff)', fx: {}, p: 0.5, win: { money: 3.5 }, lose: { money: -1, rep: -4 }, rw: 'It smelled like money. Lots of money.', rl: 'Turns out you sold them the team bus.' },
        { l: 'Hire a translator', fx: { money: -1 }, p: 0.7, win: { money: 2 }, lose: {}, rw: 'A fair deal, smell by smell.', rl: 'The translator only spoke Old Martian.' },
        { l: 'Decline politely', fx: { rep: 1 }, r: 'The aliens leave a polite smell of disappointment.' }] },
    { id: 'robots', era: 'future', icon: '&#129302;', title: 'Robot Strike', text: 'The pit robots have unionised. They demand oil breaks and the right to wear tiny hats.',
      opts: [{ l: 'Accept their demands', fx: { money: -2, morAll: 5, rp: 1 }, r: 'Happy robots, faster stops, better data.' },
        { l: 'Reboot them', fx: {}, p: 0.6, win: { money: 0.5 }, lose: { money: -2, rep: -2 }, rw: 'Reboot complete. They forgot all about it.', rl: 'They rebooted into "sulk mode". Lawsuit incoming.' },
        { l: 'Tiny hats for all', fx: { money: -0.5, rep: 2 }, r: 'Compromise! The hats are adorable.' }] },
    { id: 'clone', era: 'future', icon: '&#129516;', title: 'Clone Request', text: 'A lab offers to clone {d} for "backup purposes". The clone has a moustache.',
      opts: [{ l: 'Clone away', fx: { money: -2, pot: 4 }, r: '{d} trains against the clone every day. Both get faster.' },
        { l: 'One is enough', fx: { mor: 6 }, r: '{d} is flattered to be irreplaceable.' }] },
    { id: 'wormhole', era: 'future', icon: '&#127744;', title: 'Wormhole Shortcut', text: 'Your navigator found a wormhole that skips the boring bits of the transport route. Probably safe.',
      opts: [{ l: 'Take the shortcut', fx: {}, p: 0.65, win: { money: 2 }, lose: { part: -1, mor: -5 }, rw: 'Arrived yesterday. Huge savings!', rl: 'The {part} arrived from a parallel universe. It is worse there.' },
        { l: 'Take the long way', fx: { money: -0.5 }, r: 'Six weeks of space motorway. Everyone is bored but intact.' }] },
    { id: 'pirates', era: 'future', icon: '&#127988;', title: 'Space Pirates', text: "Space pirates hijacked your freighter. They want a ransom... or the head mechanic's cookie recipe.",
      opts: [{ l: 'Pay the ransom', fx: { money: -1.5 }, r: 'Freighter returned. Slightly sticky.' },
        { l: 'Hand over the recipe', fx: { morAll: -8, rep: -1 }, r: 'The pirates are delighted. The mechanic weeps.' },
        { l: 'Fight back', fx: {}, p: 0.5, win: { rep: 5, money: 1 }, lose: { money: -3 }, rw: 'Pirates defeated! You even keep their parrot.', rl: 'The pirates win and take the coffee machine too.' }] },
    { id: 'gary', era: 'future', icon: '&#128187;', title: 'Sentient Setup Computer', text: 'The setup computer has become self-aware. It wants to be called Gary and demands respect.',
      opts: [{ l: 'Call it Gary', fx: { money: -1.5, rp: 1.5 }, r: 'Gary is happy. Gary shares secrets. Thank you, Gary.' },
        { l: 'Unplug Gary', fx: { money: 1, rp: -1 }, r: 'You sell Gary for parts. His last words: "Why?"' }] },
    { id: 'hologram', era: 'future', icon: '&#127926;', title: 'Hologram Concert', text: 'A pop star wants to perform as a hologram on top of your car during the race.',
      opts: [{ l: 'Turn it on!', fx: { money: 1.5, rep: 2 }, p: 0.5, win: {}, lose: { part: -1 }, rw: 'Best race-show ever, and the car survived!', rl: 'The projector melted part of the {part}.' },
        { l: 'Decline', fx: {}, r: 'The pop star performs on the safety car instead.' }] },
    // --- any era ---
    { id: 'bet', era: 'any', icon: '&#127922;', need: ['rival'], title: 'A Friendly Bet', text: '{boss} of {rival} bets you {stake} that they finish ahead of you in the next race.',
      opts: [{ l: 'Accept the bet', fx: { bet: 1.5 }, r: 'Handshake. The whole paddock is watching.' },
        { l: 'Decline', fx: { rep: -1 }, r: '{boss} makes chicken noises all the way back to the motorhome.' }] },
    { id: 'intern', era: 'any', icon: '&#129490;', title: 'Young Talent', text: 'A shy kid keeps hanging around the garage, fixing things nobody asked them to fix.',
      opts: [{ l: 'Offer an internship', fx: { money: -1, rp: 0.5, chain: 'intern2' }, r: 'They start tomorrow. They are already here.' },
        { l: 'Shoo them away', fx: {}, r: 'They leave. The coffee machine stops working.' }] },
    { id: 'intern2', era: 'any', chainOnly: true, icon: '&#128295;', title: 'The Gizmo', text: 'Your intern built a "Gizmo". It beeps, it glows and it might make the car faster.',
      opts: [{ l: 'Install the Gizmo', fx: {}, p: 0.5, win: { rp: 2 }, lose: { money: -1 }, rw: 'It works! The engineers are speechless (+2 RP).', rl: 'It beeps. That is all it does. It cost money to remove.' },
        { l: 'Hire them full-time', fx: { money: -1, rep: 1, rp: 1 }, r: 'Welcome aboard! The intern cries happy tears.' }] },
    { id: 'feud', era: 'any', icon: '&#128548;', need: ['two'], title: 'Team-mate Feud', text: '{d} and {d2} are no longer speaking. They communicate only with angry emojis on the pit wall.',
      opts: [{ l: 'Team-building weekend', fx: { money: -1.5, morAll: 12 }, r: 'Trust falls and karaoke. They are friends again.' },
        { l: 'Let them fight it out', fx: {}, p: 0.5, win: { pot: 2 }, lose: { morAll: -10 }, rw: 'The rivalry pushes {d} to new heights.', rl: 'Sulking all round. The pit wall is very quiet.' },
        { l: 'Side with {d}', fx: { mor: 12, mor2: -15 }, r: '{d} is delighted. {d2} unfollows you.' }] },
    { id: 'charity', era: 'any', icon: '&#128722;', title: 'Charity Race', text: 'A charity asks you to race a celebrity chef in a shopping trolley.',
      opts: [{ l: 'Accept', fx: { money: -0.8, rep: 3 }, r: 'You lose to the chef, but everyone loves it.' },
        { l: 'Donate instead', fx: { money: -1, rep: 2 }, r: 'Generous! A little boring, but generous.' },
        { l: 'Decline', fx: { rep: -1 }, r: 'The chef calls you "half-baked" on live TV.' }] },
    { id: 'dealer', era: 'any', icon: '&#129509;', title: 'Mystery Parts Dealer', text: 'A man in a trench coat offers a "slightly used" {part} upgrade at half price. It is still warm.',
      opts: [{ l: 'Buy it', fx: { partPay: -0.5 }, p: 0.6, win: { part: 1 }, lose: { rep: -3 }, rw: 'It fits! {part} +1. Best not to ask where it came from.', rl: 'It was stolen from the race director. Embarrassing.' },
        { l: 'Report him', fx: { rep: 1 }, r: 'The officials thank you. The man vanishes into the fog.' },
        { l: 'Walk away', fx: {}, r: 'He sells it to {rival} instead.' }] },
    { id: 'press', era: 'any', icon: '&#128240;', need: ['rival'], title: 'Press Conference', text: 'A journalist asks what you think of {rival}.',
      opts: [{ l: '"Our biggest threat."', fx: { rep: 1, morAll: -5 }, r: 'Respectful. Your drivers wish you had been braver.' },
        { l: '"{rival}? Who?"', fx: {}, p: 0.5, win: { rep: 3, morAll: 5 }, lose: { rep: -3 }, rw: 'The paddock roars. {boss} is fuming.', rl: '{boss} reads out your results from last race. Ouch.' }] },
    { id: 'stew', era: 'any', icon: '&#129379;', title: 'Dodgy Catering', text: 'The team ate the paddock\'s "mystery stew". {d} has turned a worrying shade of green.',
      opts: [{ l: 'Call the team doctor', fx: { money: -0.8 }, r: '{d} is fine. The stew is banned.' },
        { l: 'Walk it off', fx: {}, p: 0.5, win: {}, lose: { mor: -15, rep: -1 }, rw: '{d} walks it off. Iron stomach!', rl: '{d} was sick in the trophy. On live TV.' },
        { l: 'Sue the caterer', fx: {}, p: 0.4, win: { money: 2 }, lose: { money: -1, rep: -1 }, rw: 'You win! Free stew for life. And money.', rl: 'The caterer has better lawyers.' }] }
  ];

  // Rival bosses' quotes for the news feed ({0} = your team name).
  var QUOTES = {
    gloat: ['Did someone order a racing lesson? {0} did.', 'We barely broke a sweat. Well, the drivers did. A bit.', 'Tell {0} the finish line is the chequered thing.',
      'Second place is just the first of the losers. Ask {0}.', 'I would sign their drivers, but I have standards.'],
    sour: ['Our car was clearly designed for a different planet.', 'The sun was in our eyes. All race. Indoors.', '{0} got lucky. Very, very lucky. Again.',
      'We were sandbagging. On purpose. Obviously.', 'I demand a recount of the laps.'],
    taunt: {
      early: ["We'll crush the newcomers.", 'Our soapbox has a cup holder. Does {0} even have wheels?', "My mum says {0}'s car looks like a shoebox.", 'Our hamster could drive faster than {0}.'],
      mid: ['{0} is a nice little hobby team.', "We've seen {0}'s budget. It fits in an envelope.", 'Our coffee machine costs more than their car.', '{0}? We lap them in the simulator for fun.'],
      future: ['Our quantum core says {0} finishes last. It is never wrong.', "{0}'s ship still runs on fossil fuel. Cute.", 'We will crush them across eleven dimensions.', 'Resistance is futile. Also, their shields are rubbish.']
    },
    follow: ["You can't get rid of us that easily, {0}!", 'Followed you up a class. Surprised?', 'New class, same old {0} to beat.'],
    nemesis: ['Finally, a worthy opponent. Well, an opponent.', 'This means war, {0}. Polite, well-catered war.', '{0} again? I am starting to take this personally.']
  };

  var POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
  var TEAM_COLORS = ['#e8443a', '#3f8de0', '#f2c94c', '#3fbf6a', '#b04fe0', '#ff8c2a', '#2ad4d4', '#ff5fa2', '#9aa4b0', '#7a4f2a', '#f0f0f0', '#4a4ae0'];

  return {
    CLASSES: CLASSES, TRACK_NAMES: TRACK_NAMES, FIRST: FIRST, LAST: LAST, TEAM_PARTS: TEAM_PARTS,
    SPONSOR_NAMES: SPONSOR_NAMES, TYRES: TYRES, PARTS: PARTS, FACILITIES: FACILITIES, FACILITY_MAX: FACILITY_MAX,
    STAFF_ROLES: STAFF_ROLES, PERKS: PERKS, RESEARCH: RESEARCH, RES_MAX: RES_MAX, RES_COST: RES_COST, POINTS: POINTS, TEAM_COLORS: TEAM_COLORS,
    EVENTS: EVENTS, QUOTES: QUOTES
  };
})();
