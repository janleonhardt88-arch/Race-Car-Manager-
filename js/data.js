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
      risk: 0.6, width: 33, entry: 0
    },
    {
      id: 'kart', name: 'Go-Kart Cup', short: 'KART', vehicle: 'kart',
      desc: 'Lawnmower engines and tyre walls. Where every legend starts.',
      laps: 4, races: 6, tier: 28, econ: 2.2, kmh: [40, 90], themes: ['kartpark', 'suburb'],
      rules: { tires: true, pits: false, weather: false, night: false, energy: 'none', shield: false, pads: false },
      risk: 0.7, width: 33, entry: 2500
    },
    {
      id: 'superkart', name: 'Superkart Series', short: 'SKRT', vehicle: 'superkart',
      desc: 'Karts with gearboxes and fairings. Terrifyingly low to the ground.',
      laps: 4, races: 6, tier: 33, econ: 4.2, kmh: [60, 150], themes: ['kartpark', 'coast'],
      rules: { tires: true, pits: false, weather: true, night: false, energy: 'none', shield: false, pads: false },
      risk: 0.8, width: 36, entry: 9000
    },
    {
      id: 'moto', name: 'Moto 250', short: 'M250', vehicle: 'bike',
      desc: 'Two wheels, lots of lean. Crashes are frequent and spectacular.',
      laps: 4, races: 7, tier: 38, econ: 7.5, kmh: [80, 210], themes: ['coast', 'forest'],
      rules: { tires: true, pits: false, weather: true, night: false, energy: 'none', shield: false, pads: false, bike: true },
      risk: 1.5, width: 36, entry: 22000
    },
    {
      id: 'fjunior', name: 'Formula Junior', short: 'FJR', vehicle: 'formula',
      desc: 'First real single-seaters. Pit stops! Strategy! Tears!',
      laps: 5, races: 7, tier: 43, econ: 13, kmh: [90, 230], themes: ['forest', 'city'],
      rules: { tires: true, pits: true, weather: true, night: false, energy: 'none', shield: false, pads: false },
      risk: 0.9, width: 39, entry: 50000
    },
    {
      id: 'touring', name: 'Touring Car Clash', short: 'TCC', vehicle: 'touring',
      desc: 'Family saloons with roll cages. Rubbing is racing.',
      laps: 5, races: 7, tier: 48, econ: 22, kmh: [90, 240], themes: ['city', 'suburb'],
      rules: { tires: true, pits: true, weather: true, night: false, energy: 'none', shield: false, pads: false },
      risk: 0.8, width: 39, entry: 110000, contact: true
    },
    {
      id: 'rally', name: 'Rallycross', short: 'RX', vehicle: 'rally',
      desc: 'Gravel, jumps and mud. Grip is a rumour.',
      laps: 5, races: 7, tier: 52, econ: 36, kmh: [80, 200], themes: ['desert', 'snow', 'forest'],
      rules: { tires: true, pits: true, weather: true, night: false, energy: 'none', shield: false, pads: false, gravel: true },
      risk: 1.2, width: 39, entry: 220000
    },
    {
      id: 'superbike', name: 'Superbike World', short: 'SBK', vehicle: 'superbike',
      desc: '200 horsepower strapped to a bicycle. What could go wrong?',
      laps: 5, races: 8, tier: 56, econ: 58, kmh: [120, 310], themes: ['coast', 'city', 'forest'],
      rules: { tires: true, pits: true, weather: true, night: false, energy: 'none', shield: false, pads: false, bike: true },
      risk: 1.6, width: 39, entry: 400000
    },
    {
      id: 'gt', name: 'GT Masters', short: 'GT', vehicle: 'gt',
      desc: 'Shiny supercars, rich sponsors, even richer egos.',
      laps: 5, races: 8, tier: 60, econ: 95, kmh: [120, 300], themes: ['city', 'coast', 'forest'],
      rules: { tires: true, pits: true, weather: true, night: false, energy: 'none', shield: false, pads: false },
      risk: 0.8, width: 42, entry: 750000, contact: true
    },
    {
      id: 'fpro', name: 'Formula Pro', short: 'FPRO', vehicle: 'fpro',
      desc: 'The final step before the big league. Everyone is fast. Everyone.',
      laps: 6, races: 8, tier: 65, econ: 150, kmh: [140, 330], themes: ['forest', 'city', 'desert'],
      rules: { tires: true, pits: true, weather: true, night: false, energy: 'none', shield: false, pads: false },
      risk: 0.9, width: 42, entry: 1300000
    },
    {
      id: 'endurance', name: 'Endurance Prototypes', short: 'ENDU', vehicle: 'proto',
      desc: 'Day turns to night. Machines and nerves are pushed to the limit.',
      laps: 6, races: 6, tier: 69, econ: 230, kmh: [150, 340], themes: ['forest', 'night'],
      rules: { tires: true, pits: true, weather: true, night: true, energy: 'none', shield: false, pads: false },
      risk: 0.9, width: 42, entry: 2200000, reliabilityStress: 1.8
    },
    {
      id: 'fapex', name: 'Formula Apex', short: 'APEX', vehicle: 'apex',
      desc: 'The pinnacle of motorsport. Supposedly.',
      laps: 6, races: 10, tier: 74, econ: 360, kmh: [160, 360], themes: ['city', 'desert', 'forest', 'night'],
      rules: { tires: true, pits: true, weather: true, night: false, energy: 'none', shield: false, pads: false },
      risk: 0.9, width: 42, entry: 4000000
    },
    {
      id: 'eformula', name: 'E-Formula', short: 'E-F', vehicle: 'eformula',
      desc: 'Silent but violent. Manage the battery or coast home in shame.',
      laps: 6, races: 8, tier: 78, econ: 520, kmh: [160, 340], themes: ['city', 'neon'],
      rules: { tires: true, pits: false, weather: true, night: false, energy: 'battery', shield: false, pads: false },
      risk: 0.9, width: 42, entry: 6500000
    },
    {
      id: 'hover', name: 'Hover Series', short: 'HOVR', vehicle: 'hover',
      desc: 'Wheels are so last century. Skim the track on a cushion of air.',
      laps: 6, races: 8, tier: 82, econ: 760, kmh: [250, 520], themes: ['neon', 'desert'],
      rules: { tires: false, pits: true, weather: false, night: false, energy: 'boost', shield: true, pads: true },
      risk: 1.0, width: 45, entry: 10000000
    },
    {
      id: 'antigrav', name: 'Anti-Grav League', short: 'AGL', vehicle: 'antigrav',
      desc: 'Magnetic tracks, boost pads and pilots with questionable life choices.',
      laps: 6, races: 9, tier: 86, econ: 1100, kmh: [400, 900], themes: ['neon', 'space'],
      rules: { tires: false, pits: true, weather: false, night: false, energy: 'boost', shield: true, pads: true },
      risk: 1.1, width: 45, entry: 16000000, contact: true
    },
    {
      id: 'orbital', name: 'Orbital Grand Prix', short: 'ORBT', vehicle: 'orbital',
      desc: 'Racing on rings around Saturn. Solar flares included at no extra cost.',
      laps: 6, races: 9, tier: 90, econ: 1600, kmh: [700, 1500], themes: ['space'],
      rules: { tires: false, pits: true, weather: false, night: false, energy: 'boost', shield: true, pads: true, flares: true },
      risk: 1.1, width: 48, entry: 26000000
    },
    {
      id: 'ultimate', name: 'The Ultimate League', short: 'ULT', vehicle: 'ultimate',
      desc: 'The best teams in the galaxy. Win this and you are a legend forever.',
      laps: 7, races: 10, tier: 94, econ: 2400, kmh: [900, 2400], themes: ['space', 'neon'],
      rules: { tires: false, pits: true, weather: false, night: false, energy: 'boost', shield: true, pads: true, flares: true },
      risk: 1.2, width: 48, entry: 42000000, contact: true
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
  // Apparent gender of each first name, used to pick a matching painted portrait (js/ui.js).
  // 'f' female, 'm' male, 'n' neutral (either pool, chosen by the person's id hash).
  var FIRST_GENDER = {
    Max: 'm', Lena: 'f', Kai: 'n', Sofia: 'f', Tom: 'm', Mia: 'f', Luca: 'm', Ava: 'f', Finn: 'm', Nora: 'f', Leo: 'm', Emma: 'f', Hugo: 'm', Zoe: 'f', Rico: 'm', Ines: 'f',
    Jonas: 'm', Yuki: 'n', Mateo: 'm', Freya: 'f', Oscar: 'm', Lara: 'f', Felix: 'm', Anya: 'f', Diego: 'm', Elsa: 'f', Nico: 'm', Isla: 'f', Theo: 'm', Maya: 'f', Ravi: 'm', Chloe: 'f',
    Bruno: 'm', Amara: 'f', Sven: 'm', Keiko: 'f', Pablo: 'm', Greta: 'f', Omar: 'm', Hana: 'f', Marco: 'm', Vera: 'f', Axel: 'm', Juno: 'n', Dante: 'm', Tilda: 'f', Kenji: 'm', Rosa: 'f',
    Bjorn: 'm', Lucia: 'f', Arlo: 'm', Nadia: 'f', Emil: 'm', Priya: 'f', Otto: 'm', Selma: 'f', Igor: 'm', Wren: 'n', Caspar: 'm', Dina: 'f'
  };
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

  // Special events: no championship points, bigger prizes and a trophy.
  var SPECIALS = [
    { id: 'night', name: 'Night Gala', desc: 'A glamorous race under the floodlights.', prize: 2.2, icon: '&#127769;' },
    { id: 'rain', name: 'Rain Masters', desc: 'Guaranteed downpour. Only the brave survive.', prize: 2.4, icon: '&#127783;&#65039;', needs: 'weather' },
    { id: 'reverse', name: 'Reverse Grid Challenge', desc: 'The fastest start at the back. Chaos guaranteed.', prize: 2.4, icon: '&#128260;' },
    { id: 'endurance', name: 'Endurance Classic', desc: 'Twice the laps. Tyres, fuel and nerves are tested.', prize: 2.8, icon: '&#9201;&#65039;' },
    { id: 'elimination', name: 'Elimination Race', desc: 'Last place at the end of every lap is out!', prize: 2.6, icon: '&#9876;&#65039;' },
    { id: 'allstar', name: 'All-Star Shootout', desc: 'The rivals bring their best drivers. Beat the stars!', prize: 3, icon: '&#11088;' }
  ];

  // Driver personalities: every driver has one or two. Effects are small and
  // live in RCM.Sim (race), RCM.Game (salary, morale, reputation). sal = salary
  // and transfer value change; no = traits that never come together.
  var TRAITS = [
    { id: 'rain', name: 'Rain Master', desc: 'More grip and fewer mistakes in the wet.', icon: '&#127783;&#65039;', sal: 0.04 },
    { id: 'hothead', name: 'Hothead', desc: 'Attacks harder, but more mistakes and contact.', icon: '&#128293;', sal: 0, no: ['smooth', 'cool'] },
    { id: 'tyres', name: 'Tyre Whisperer', desc: 'Tyres wear about 8% slower.', icon: '&#127811;', sal: 0.04 },
    { id: 'braker', name: 'Late Braker', desc: 'Better at overtaking into corners.', icon: '&#128721;', sal: 0.03 },
    { id: 'rocket', name: 'Rocket Start', desc: 'Quicker reactions and launch at the start.', icon: '&#128640;', sal: 0.03 },
    { id: 'quali', name: 'Qualifying Ace', desc: 'Finds extra time on a single flying lap.', icon: '&#9201;&#65039;', sal: 0.03 },
    { id: 'cool', name: 'Cool Head', desc: 'Fewer mistakes on the last lap and under attack.', icon: '&#129482;', sal: 0.03, no: ['hothead', 'diva'] },
    { id: 'smooth', name: 'Smooth Operator', desc: 'Very even laps, but a polite overtaker.', icon: '&#129528;', sal: 0.02, no: ['hothead', 'crash'] },
    { id: 'crash', name: 'Crash Kid', desc: 'Crashes more often. At least the salary is lower.', icon: '&#128165;', sal: -0.15, neg: true, no: ['smooth'] },
    { id: 'fan', name: 'Fan Favourite', desc: 'Extra reputation after points finishes.', icon: '&#128227;', sal: 0.05 },
    { id: 'team', name: 'Team Player', desc: 'Shrugs off bad races and obeys team orders at once.', icon: '&#129309;', sal: 0, no: ['diva'] },
    { id: 'diva', name: 'Diva', desc: 'Mood swings twice as hard, slow to obey team orders.', icon: '&#128133;', sal: -0.05, neg: true, no: ['team', 'cool'] },
    { id: 'night', name: 'Night Owl', desc: 'More grip and fewer mistakes in night races.', icon: '&#129417;', sal: 0.02 }
  ];

  // Career difficulty: every lever in one place. Normal is 1 / 0 everywhere,
  // so it plays exactly like the game before levels existed.
  //  rivalCar  rival car levels added at class entry and to their yearly target
  //  rivalDrv  rival driver rating added
  //  creep     multiplier on how fast rivals improve while you stay in a class
  //  prize     race prize money         sponsor  sponsor income         entry  promotion entry fee
  //  dev       driver development speed
  //  repair    repair costs             drive   your driving edge when you take the wheel
  //  draft     slipstream strength for the car you drive
  //  mist, fail  mistake / breakdown rate of your cars
  //  legacy    legacy points for becoming a legend
  var DIFFS = [
    { id: 'easy', name: 'Easy', rivalCar: -0.8, rivalDrv: -3, creep: 0.8, prize: 1.15, sponsor: 1.12, entry: 0.9, dev: 1.15, repair: 0.85, drive: 1.15, draft: 1.15, mist: 0.88, fail: 0.88, legacy: 0.85 },
    { id: 'normal', name: 'Normal', rivalCar: 0, rivalDrv: 0, creep: 1, prize: 1, sponsor: 1, entry: 1, dev: 1, repair: 1, drive: 1, draft: 1, mist: 1, fail: 1, legacy: 1 },
    { id: 'hard', name: 'Hard', rivalCar: 0.8, rivalDrv: 3, creep: 1.2, prize: 0.88, sponsor: 0.9, entry: 1.1, dev: 0.87, repair: 1.15, drive: 0.85, draft: 0.85, mist: 1.12, fail: 1.12, legacy: 1.3 }
  ];

  var POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
  var TEAM_COLORS = ['#e8443a', '#3f8de0', '#f2c94c', '#3fbf6a', '#b04fe0', '#ff8c2a', '#2ad4d4', '#ff5fa2', '#9aa4b0', '#7a4f2a', '#f0f0f0', '#4a4ae0'];

  return {
    CLASSES: CLASSES, TRACK_NAMES: TRACK_NAMES, FIRST: FIRST, FIRST_GENDER: FIRST_GENDER, LAST: LAST, TEAM_PARTS: TEAM_PARTS,
    SPONSOR_NAMES: SPONSOR_NAMES, TYRES: TYRES, PARTS: PARTS, FACILITIES: FACILITIES, FACILITY_MAX: FACILITY_MAX,
    STAFF_ROLES: STAFF_ROLES, SPECIALS: SPECIALS, PERKS: PERKS, RESEARCH: RESEARCH, RES_MAX: RES_MAX, RES_COST: RES_COST, POINTS: POINTS, TEAM_COLORS: TEAM_COLORS, TRAITS: TRAITS, DIFFS: DIFFS
  };
})();
