'use strict';

/**
 * Builds the sample data the preview page uses (src/renderer/js/demo-fixtures.js).
 *
 * Nothing here is canned by hand: it runs the real app logic (src/core) over
 * an invented character, invented items and invented trade listings, and
 * records what the app would show. Run with:  node scripts/make-demo-fixtures.js
 */

const fs = require('fs');
const path = require('path');
const { Session } = require('../src/core/session');
const { encodePobCode } = require('../src/core/pob-import');
const { StatsIndex } = require('../src/core/trade-stats');
const { planPurchases } = require('../src/core/price-matrix');
const { routeFor } = require('../src/core/craft-wanted');
const { parseModLine, stripMarkup } = require('../src/core/text');

const ROOT = path.join(__dirname, '..');
const data = {
  rates: require('../data/rates-snapshot.json'),
  sampleBuild: fs.readFileSync(path.join(__dirname, '..', 'data', 'sample-build.xml'), 'utf8'),
  recipes: require('../data/recipes.json'),
  leveling: require('../data/leveling.json'),
  lines: require('../data/crow-lines.json'),
  presets: require('../data/weight-presets.json'),
  looks: require('../data/looks.json'),
  glossary: require('../data/glossary.json'),
  orbs: require('../data/orbs.json'),
  killers: require('../data/killers.json'),
  keepSell: require('../data/keep-sell.json'),
  book: require('../data/book.json'),
  gems: require('../data/gems.json'),
  signals: require('../data/signals.json'),
  checklist: require('../data/checklist.json'),
  vendorSearch: require('../data/vendor-search.json'),
  orbPrices: require('../data/orb-prices.json'),
  crafting: require('../data/crafting.json'),
  gameVersion: require('../data/game-version.json'),
  overlayPresets: require('../data/overlay-presets.json'),
  seed: require('../data/trade-stats-seed.json'),
};

// ------------------------------------------------------- an invented build

// The same made-up Deadeye the app offers as "Try a sample build".
const BUILD_XML = fs.readFileSync(path.join(ROOT, 'data', 'sample-build.xml'), 'utf8');
const GUIDE_XML = fs.readFileSync(path.join(ROOT, 'data', 'sample-guide.xml'), 'utf8');

// ------------------------------------------------------- invented items

const GLOVES_UPGRADE = `Item Class: Gloves
Rarity: Rare
Storm Grasp
Furtive Wraps
--------
Evasion Rating: 63
--------
Requires: Level 30, 41 Dex
--------
Item Level: 36
--------
{ Prefix Modifier "Robust" (Tier: 6) \u2014 Life }
+58(50-59) to maximum Life
{ Suffix Modifier "of the Kiln" (Tier: 5) \u2014 Elemental, Fire, Resistance }
+29(26-30)% to Fire Resistance
{ Suffix Modifier "of the Squall" (Tier: 6) \u2014 Elemental, Lightning, Resistance }
+17(16-20)% to Lightning Resistance
`;

const GLOVES_JUNK = `Item Class: Gloves
Rarity: Magic
Suede Bracers of Light
--------
Evasion Rating: 22
--------
Item Level: 21
--------
{ Suffix Modifier "of Light" (Tier: 3) }
10% increased Light Radius
`;

const CRAFT_STAGES = [
  `Item Class: Rings
Rarity: Normal
Ruby Ring
--------
Requires: Level 20
--------
Item Level: 38
--------
{ Implicit Modifier \u2014 Elemental, Fire, Resistance }
+24(20-30)% to Fire Resistance
`,
  `Item Class: Rings
Rarity: Magic
Hale Ruby Ring
--------
Requires: Level 20
--------
Item Level: 38
--------
{ Implicit Modifier \u2014 Elemental, Fire, Resistance }
+24(20-30)% to Fire Resistance
--------
{ Prefix Modifier "Hale" (Tier: 7) \u2014 Life }
+34(30-39) to maximum Life
`,
  `Item Class: Rings
Rarity: Magic
Hale Ruby Ring of the Squall
--------
Requires: Level 20
--------
Item Level: 38
--------
{ Implicit Modifier \u2014 Elemental, Fire, Resistance }
+24(20-30)% to Fire Resistance
--------
{ Prefix Modifier "Hale" (Tier: 7) \u2014 Life }
+34(30-39) to maximum Life
{ Suffix Modifier "of the Squall" (Tier: 6) \u2014 Elemental, Lightning, Resistance }
+18(16-20)% to Lightning Resistance
`,
  `Item Class: Rings
Rarity: Rare
Grim Turn
Ruby Ring
--------
Requires: Level 20
--------
Item Level: 38
--------
{ Implicit Modifier \u2014 Elemental, Fire, Resistance }
+24(20-30)% to Fire Resistance
--------
{ Prefix Modifier "Hale" (Tier: 7) \u2014 Life }
+34(30-39) to maximum Life
{ Suffix Modifier "of the Squall" (Tier: 6) \u2014 Elemental, Lightning, Resistance }
+18(16-20)% to Lightning Resistance
{ Suffix Modifier "of the Lynx" (Tier: 7) \u2014 Attribute }
+11(9-12) to Dexterity
`,
];

const LOG = [
  '2026/11/12 20:01:30 100 aa [DEBUG Client 1] Generating level 44 area "G3_town" with seed 1',
  '2026/11/12 20:01:31 101 aa [INFO Client 1] [SCENE] Set Source [Ziggurat Encampment]',
  '2026/11/12 20:02:10 102 aa [INFO Client 1] : Wrenna (Ranger) is now level 39',
  '2026/11/12 20:03:00 103 aa [DEBUG Client 1] Generating level 37 area "G3_6_1" with seed 77',
  "2026/11/12 20:03:01 104 aa [INFO Client 1] [SCENE] Set Source [Jiquani's Machinarium]",
];

// ---------------------------------------------- invented trade listings

// A small repeatable random source, so the sample market is the same every run.
function makeRandom(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

// The sample market uses the same rates as the snapshot that ships with Rook
// (data/rates-snapshot.json): late in a league, when Exalted Orbs are plentiful.
const DIVINE_RATE = data.rates.rates.divine;
const CHAOS_RATE = data.rates.rates.chaos;

const NAME_A = ['Kestrel', 'Ember', 'Gale', 'Pale', 'Wren', 'Dusk', 'Cinder', 'Rime', 'Odd', 'Hare', 'Swift', 'Marrow', 'Gloom', 'Sol', 'Hollow', 'Ashen', 'Vigil', 'Dread', 'Storm', 'Thorn', 'Brine', 'Flint', 'Moth', 'Rook', 'Sable', 'Tallow', 'Umber', 'Vesper'];
const NAME_B = {
  'armour.gloves': ['Clutch', 'Hold', 'Talons', 'Mitts', 'Grasp', 'Grip', 'Palm', 'Hand'],
  'armour.helmet': ['Cowl', 'Visor', 'Crown', 'Hood', 'Brow', 'Veil'],
  'armour.chest': ['Coat', 'Shell', 'Wrap', 'Hide', 'Mantle', 'Jack'],
  'armour.boots': ['Treads', 'Vow', 'Stride', 'Spur', 'Track', 'Pace'],
  'accessory.ring': ['Loop', 'Knot', 'Twist', 'Band', 'Coil', 'Turn'],
  'accessory.amulet': ['Charm', 'Locket', 'Torc', 'Idol', 'Bead'],
  'accessory.belt': ['Cord', 'Strap', 'Girdle', 'Lash', 'Tether'],
  'weapon.bow': ['Wing', 'Thirst', 'Song', 'Reach', 'Horn', 'Arc'],
  'armour.quiver': ['Sheaf', 'Flight', 'Nock', 'Fletch', 'Barb'],
};
const BASES = {
  'armour.gloves': ['Furtive Wraps', 'Firm Bracers', 'Suede Bracers'],
  'armour.helmet': ['Hunter Hood', 'Trapper Hood', 'Leather Cap'],
  'armour.chest': ['Studded Vest', 'Scout\'s Vest', 'Quilted Vest'],
  'armour.boots': ['Lizardscale Boots', 'Embossed Boots', 'Laced Boots'],
  'accessory.ring': ['Ruby Ring', 'Prismatic Ring', 'Amethyst Ring', 'Topaz Ring'],
  'accessory.amulet': ['Azure Amulet', 'Crimson Amulet', 'Amber Amulet'],
  'accessory.belt': ['Rawhide Belt', 'Linen Belt', 'Wide Belt'],
  'weapon.bow': ['Recurve Bow', 'Warden Bow', 'Composite Bow'],
  'armour.quiver': ['Broadhead Quiver', 'Fire Quiver', 'Sacral Quiver'],
};
const COUNTS = { 'armour.gloves': 34, 'armour.helmet': 22, 'armour.chest': 22, 'armour.boots': 22, 'accessory.ring': 26, 'accessory.amulet': 18, 'accessory.belt': 18, 'weapon.bow': 18, 'armour.quiver': 14 };

/** Invent a market for one item type: dearer listings tend to be better, with plenty of noise. */
function inventListings(category, seed) {
  const rnd = makeRandom(seed);
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  const out = [];
  for (let i = 0; i < COUNTS[category]; i++) {
    const q = rnd(); // how good the item is, 0 to 1
    const greed = 0.55 + rnd() * 1.1; // how the seller priced it
    const worth = Math.exp(Math.log(0.6) + (Math.log(2200) - Math.log(0.6)) * Math.pow(q, 1.25)) * greed;
    const mods = [];
    const roll = (lo, hi) => Math.round(lo + (hi - lo) * Math.min(1, Math.max(0, q + (rnd() - 0.5) * 0.35)));
    if (category === 'weapon.bow') {
      mods.push(`Adds ${roll(4, 22)} to ${roll(9, 41)} [Physical|Physical] Damage`);
      if (q > 0.25) mods.push(`${roll(5, 19)}% increased [Attack] Speed`);
      if (q > 0.45) mods.push(`Adds ${roll(3, 14)} to ${roll(8, 27)} [Cold|Cold] Damage`);
      if (q > 0.7) mods.push(`+${roll(1, 3)} to Level of all [Projectile|Projectile] Skills`);
    } else if (category === 'armour.quiver') {
      if (rnd() < 0.8) mods.push(`+${roll(18, 80)} to maximum Life`);
      if (q > 0.2) mods.push(`${roll(4, 12)}% increased [Attack] Speed`);
      if (q > 0.4 && rnd() < 0.7) mods.push(`+${roll(10, 30)}% to [Resistances|Fire Resistance]`);
      if (rnd() < 0.4) mods.push(`+${roll(5, 24)} to [Dexterity|Dexterity]`);
    } else {
      if (rnd() < 0.9) mods.push(`+${roll(18, 96)} to maximum Life`);
      if (q > 0.12 && rnd() < 0.8) mods.push(`+${roll(10, 36)}% to [Resistances|Fire Resistance]`);
      if (q > 0.3 && rnd() < 0.7) mods.push(`+${roll(10, 36)}% to [Resistances|Lightning Resistance]`);
      if (q > 0.5 && rnd() < 0.5) mods.push(`+${roll(8, 30)}% to [Resistances|Chaos Resistance]`);
      if (rnd() < 0.35) mods.push(`+${roll(5, 24)} to [Dexterity|Dexterity]`);
      if (category === 'armour.boots') mods.unshift(`${[10, 15, 20, 25, 30][Math.min(4, Math.floor(q * 5.2))]}% increased Movement Speed`);
      if (rnd() < 0.18) mods.push(`${roll(8, 22)}% increased [ItemRarity|Rarity of Items] found`);
    }
    if (!mods.length) mods.push('10% increased Light Radius');

    let price;
    if (rnd() < 0.1 && worth >= CHAOS_RATE * 0.8 && worth < DIVINE_RATE) price = { amount: Math.max(1, Math.round(worth / CHAOS_RATE)), currency: 'chaos' };
    else if (worth >= DIVINE_RATE * 0.9) price = { amount: Math.max(1, Math.round((worth / DIVINE_RATE) * 2) / 2), currency: 'divine' };
    else price = { amount: Math.max(1, Math.round(worth)), currency: 'exalted' };

    const inPerson = rnd() < 0.3;
    const local = category.startsWith('armour.') && category !== 'armour.quiver';
    out.push({
      id: `${category.split('.')[1]}${i + 1}`,
      worth,
      listing: {
        method: 'psapi',
        indexed: new Date(Date.UTC(2026, 10, 12, 17, 0, 0) - Math.round(1 + rnd() * 70) * 3600 * 1000).toISOString(),
        price: { type: inPerson ? '~price' : '~b/o', ...price },
        // An Instant Buyout listing carries the gold fee; an In Person one carries the site's whisper.
        ...(inPerson ? { whisper: `@Seller Hi, I would like to buy your item listed for ${price.amount} ${price.currency} in Standard` } : { fee: 1200 }),
        account: { name: `${pick(NAME_A).toLowerCase()}#${String(1000 + Math.floor(rnd() * 9000))}`, online: inPerson && rnd() < 0.4 ? null : { league: 'Standard' } },
      },
      item: {
        name: `${pick(NAME_A)} ${pick(NAME_B[category])}`,
        typeLine: pick(BASES[category]),
        baseType: null,
        rarity: 'Rare',
        ilvl: 30 + Math.floor(q * 18),
        identified: true,
        corrupted: rnd() < 0.09 || undefined,
        requirements: [{ name: 'Level', values: [[String(16 + Math.floor(q * 22)), 0]], displayMode: 0 }],
        explicitMods: mods,
        extended: local ? { ev: Math.round(30 + q * 90 + rnd() * 20) } : category === 'weapon.bow' ? { dps: Math.round(40 + q * 190), pdps: Math.round(30 + q * 150), edps: Math.round(10 + q * 40) } : {},
      },
    });
  }
  for (const l of out) l.item.baseType = l.item.typeLine;
  return out;
}

const LISTINGS = {};
Object.keys(COUNTS).forEach((category, i) => {
  LISTINGS[category] = inventListings(category, 4201 + i * 97);
});

// A few uniques a levelling character could wear. Invented, like the rest of the sample market:
// each has ordinary stats Rook can count and a Modifier of its own that he cannot.
const UNIQUES = [
  ['armour.gloves', 'Wrenfall', 'Suede Bracers', 11, 1, ['+24 to maximum Life', '8% increased [Attack] Speed', 'Arrows that miss return to you']],
  ['armour.gloves', 'The Tithe Hand', 'Firm Bracers', 16, 3, ['+38 to maximum Life', '+14% to [Resistances|Fire Resistance]', 'Gain 6 Life for each Enemy you hit with an [Attack]']],
  ['armour.helmet', 'Gallows Hood', 'Hunter Hood', 12, 1, ['+30 to maximum Life', '+12 to [Dexterity|Dexterity]', 'Enemies you Mark take 10% increased Damage']],
  ['armour.chest', 'Brackenhide', 'Quilted Vest', 14, 2, ['+52 to maximum Life', '+16% to [Resistances|Lightning Resistance]', 'You cannot be Slowed while on full Life']],
  ['armour.boots', 'Mirefoot', 'Laced Boots', 10, 2, ['15% increased Movement Speed', '+20 to maximum Life', 'You are not slowed by ground effects']],
  ['accessory.ring', 'Saltbound', 'Topaz Ring', 8, 1, ['+22% to [Resistances|Lightning Resistance]', '+15 to maximum Life', 'Your Flasks gain a charge every 5 seconds']],
  ['accessory.amulet', 'Crow’s Due', 'Amber Amulet', 9, 4, ['+28 to maximum Life', '+10 to [Dexterity|Dexterity]', 'Skills cost Life instead of 20% of their Mana cost']],
  ['accessory.belt', 'Longwalk', 'Rawhide Belt', 6, 1, ['+34 to maximum Life', 'Life Flasks you use also restore 20% of that Life to your Minions']],
  ['weapon.bow', 'Widow’s Arc', 'Recurve Bow', 16, 5, ['Adds 9 to 17 [Physical|Physical] Damage', '10% increased [Attack] Speed', 'Arrows Fork once']],
  ['armour.quiver', 'Hollow Reed', 'Broadhead Quiver', 8, 1, ['+18 to maximum Life', '6% increased [Attack] Speed', 'Arrows Pierce an additional Target']],
];
UNIQUES.forEach(([category, name, base, level, exalted, mods], i) => {
  LISTINGS[category].push({
    id: `unique${i + 1}`,
    worth: exalted,
    listing: {
      method: 'psapi',
      indexed: new Date(Date.UTC(2026, 10, 12, 9, 0, 0) - i * 5 * 3600 * 1000).toISOString(),
      price: { type: '~b/o', amount: exalted, currency: 'exalted' },
      fee: 400,
      account: { name: `levelling#${1200 + i * 37}`, online: { league: 'Standard' } },
    },
    item: {
      name,
      typeLine: base,
      baseType: base,
      rarity: 'Unique',
      ilvl: level + 6,
      identified: true,
      requirements: [{ name: 'Level', values: [[String(level), 0]], displayMode: 0 }],
      explicitMods: mods,
      extended: category === 'weapon.bow' ? { dps: 58, pdps: 58, edps: 0 } : category.startsWith('armour.') && category !== 'armour.quiver' ? { ev: 44 } : {},
    },
  });
});

const seedIndex = StatsIndex.fromSeed(data.seed);

/** Which trade stat ids a sample listing carries, and how much of each. */
function statsOf(entry, local) {
  const out = new Map();
  for (const text of entry.item.explicitMods) {
    const parsed = parseModLine(stripMarkup(text));
    const hit = seedIndex.resolve(parsed.key, { local });
    if (!hit) continue;
    for (const id of hit.ids) out.set(id, (out.get(id) || 0) + parsed.value);
  }
  return out;
}

const inExalted = (price) => price.amount * (price.currency === 'divine' ? DIVINE_RATE : price.currency === 'chaos' ? CHAOS_RATE : 1);

/** A stand-in for the trade site that answers the same questions about the sample market. */
function demoFetch(url, init = {}) {
  const ok = (body) => Promise.resolve({ status: 200, headers: { get: () => null }, json: async () => body });
  if (/data\/leagues/.test(url)) {
    return ok({ result: ['Forbidden Rites', 'HC Forbidden Rites', 'Runes of Aldur', 'HC Runes of Aldur', 'Standard', 'Hardcore'].map((id) => ({ id, realm: 'poe2', text: id })) });
  }
  if (/data\/stats/.test(url)) return Promise.reject(new Error('the preview uses the built-in stat list'));
  if (/\/search\//.test(url)) {
    const body = JSON.parse(init.body);
    const category = body.query.filters.type_filters.filters.category.option;
    const local = category.startsWith('armour.') || category.startsWith('weapon.');
    const group = body.query.stats[0];
    const price = body.query.filters.trade_filters ? body.query.filters.trade_filters.filters.price : null;
    const rarity = (body.query.filters.type_filters.filters.rarity || {}).option || null;
    const wanted = (entry) => (rarity === 'unique' ? entry.item.rarity === 'Unique' : rarity === 'nonunique' ? entry.item.rarity !== 'Unique' : true);
    let found = (LISTINGS[category] || []).filter(wanted).map((entry) => {
      const have = statsOf(entry, local);
      let sum = 0;
      let count = 0;
      for (const f of group.filters) {
        if (!have.has(f.id)) continue;
        count += 1;
        sum += have.get(f.id) * (f.value && f.value.weight ? f.value.weight : 0);
      }
      return { entry, sum, count };
    });
    const min = group.value && group.value.min ? group.value.min : 0;
    found = found.filter((x) => (group.type === 'weight' ? x.sum >= min : x.count >= min));
    if (price) {
      found = found.filter((x) => {
        const p = x.entry.listing.price;
        if (price.option && p.currency !== price.option) return false;
        return (price.min === undefined || p.amount >= price.min) && (price.max === undefined || p.amount <= price.max);
      });
    }
    if (body.sort && body.sort['statgroup.0']) found.sort((a, b) => b.sum - a.sum);
    else found.sort((a, b) => inExalted(a.entry.listing.price) - inExalted(b.entry.listing.price));
    const ids = found.map((x) => x.entry.id);
    return ok({ id: `demo-${category}-${ids.length}`, total: ids.length, result: ids.slice(0, 100) });
  }
  if (/\/fetch\//.test(url)) {
    const ids = decodeURIComponent(url.split('/fetch/')[1].split('?')[0]).split(',');
    const all = Object.values(LISTINGS).flat();
    return ok({ result: ids.map((id) => { const e = all.find((l) => l.id === id); return e ? { id: e.id, listing: e.listing, item: e.item } : null; }) });
  }
  return Promise.reject(new Error(`unexpected ${url}`));
}

// --------------------------------------------------------------- recording

async function main() {
  const clock = { t: Date.UTC(2026, 10, 12, 19, 0, 0) };
  const crow = [];
  const acks = [];
  const lastAck = () => { const e = acks.splice(0).pop(); return e ? { ack: e.ack, spoken: Boolean(e.spoken) } : null; };
  let saved = {};
  const session = new Session({
    data,
    store: { load: () => saved, save: (s) => { saved = JSON.parse(JSON.stringify(s)); } },
    emit: (e) => {
      if (e.type === 'crow') crow.push(e);
      else if (e.type === 'item') acks.push(e);
    },
    fetch: demoFetch,
    now: () => clock.t,
    random: () => 0,
    limiterOptions: { sleep: async (ms) => { clock.t += ms; } },
    version: require('../package.json').version,
  });
  const snap = () => JSON.parse(JSON.stringify(session.getState()));
  // News from Rook's game is left out of the recorded lines: the preview plays that game itself, live.
  const said = () => crow.splice(0).flatMap((e) => e.actions);

  const fixtures = { recordedAt: clock.t, scenes: {}, crow: {}, acks: {}, coach: {}, market: { plain: {}, weighted: {} } };

  session.start();
  fixtures.crow.greeting = said();
  session.setLogStatus('C:\\Program Files (x86)\\Grinding Gear Games\\Path of Exile 2\\logs\\Client.txt', true);
  session.onLogLines(LOG.slice(0, 3), { silent: true });
  fixtures.scenes.fresh = snap();
  // The start without Path of Building: numbers typed from the character sheet.
  session.typeBuild({ level: 22, life: 600, fire: 10, cold: -5, lightning: 30, style: 'attack' });
  fixtures.scenes.typed = snap();
  // The build followed in the game's own Build Planner (0.36.0): what Rook makes of each of two build files, with
  // typed numbers and with none. Only what the plan changes is kept, so the preview can lay it over its own state.
  const PLANNER = 'C:\\Users\\you\\Documents\\My Games\\Path of Exile 2\\BuildPlanner';
  const PLAN_FILES = [
    { path: `${PLANNER}\\Lightning Arrow Deadeye [0.5].build`, name: 'Lightning Arrow Deadeye [0.5]', folder: '', at: clock.t - 3 * 3600 * 1000, fixture: 'lightning-arrow-deadeye.build' },
    { path: `${PLANNER}\\Archmage Spark Stormweaver.build`, name: 'Archmage Spark Stormweaver', folder: '', at: clock.t - 5 * 86400 * 1000, fixture: 'archmage-spark-stormweaver.build' },
  ];
  const planParts = () => { const st = snap(); return { plan: st.plan, style: st.style, weights: st.weights, weightRows: st.weightRows, weightNotes: st.weightNotes, links: st.links, notes: Object.fromEntries(st.slots.map((sl) => [sl.key, sl.planNote])), signals: st.build ? st.build.signals : null }; };
  fixtures.planFiles = { dir: PLANNER, files: PLAN_FILES.map(({ fixture, ...f }) => f) };
  fixtures.plans = {};
  for (const f of PLAN_FILES) {
    const text = fs.readFileSync(path.join(ROOT, 'test', 'fixtures', f.fixture), 'utf8');
    session.importPlan(text, { name: `${f.name}.build` });
    fixtures.plans[f.path] = { typed: planParts() };
  }
  session.forgetBuild();
  for (const f of PLAN_FILES) {
    const text = fs.readFileSync(path.join(ROOT, 'test', 'fixtures', f.fixture), 'utf8');
    session.importPlan(text, { name: `${f.name}.build` });
    fixtures.plans[f.path].fresh = planParts();
  }
  session.forgetPlan();

  session.onClipboardText(GLOVES_UPGRADE);
  fixtures.crow.nobuild = said();
  fixtures.acks.nobuild = lastAck();

  // A build code copied in Path of Building is offered, not imported.
  session.offerBuild(encodePobCode(BUILD_XML));
  fixtures.crow.buildOffer = said();
  fixtures.pendingBuild = snap().pendingBuild;
  session.dismissPendingBuild();

  // The build itself comes from the file Path of Building saves, which Rook follows.
  const BUILD_FILE = { path: 'C:\\Users\\you\\Documents\\Path of Building (PoE2)\\Builds\\Wrenna, Deadeye.xml', name: 'Wrenna, Deadeye' };
  session.importBuildFile(BUILD_XML, BUILD_FILE);
  fixtures.files = {
    dir: 'C:\\Users\\you\\Documents\\Path of Building (PoE2)\\Builds',
    files: [
      { ...BUILD_FILE, folder: '', at: clock.t - 4 * 60 * 1000 },
      { path: 'C:\\Users\\you\\Documents\\Path of Building (PoE2)\\Builds\\League start\\Ice Shot leveling.xml', name: 'Ice Shot leveling', folder: 'League start', at: clock.t - 26 * 3600 * 1000 },
      { path: 'C:\\Users\\you\\Documents\\Path of Building (PoE2)\\Builds\\Old Monk.xml', name: 'Old Monk', folder: '', at: clock.t - 9 * 86400 * 1000 },
    ],
  };
  // The league the snapshot was read in, the snapshot's rates, and a budget that suits them.
  session.setSettings({ league: 'Forbidden Rites', budget: { amount: 150 } });
  session.useRateSnapshot();
  said();
  session.onLogLines(LOG.slice(3));
  fixtures.crow.zone = said();

  session.onClipboardText(GLOVES_UPGRADE);
  fixtures.crow.upgrade = said();
  fixtures.acks.upgrade = lastAck();
  fixtures.scenes.build = snap();
  // What can be picked under "Choose the Modifiers you want" for each sample item; the way to the picks is worked out in the page.
  fixtures.wanted = { [session.lastItem.name]: session.craftWanted([]) };
  // What keeps killing you: what Rook says for each kind, on this build, and the summary to ask for help with.
  fixtures.killer = {};
  for (const kind of require('../data/killers.json').kinds) fixtures.killer[kind.id] = session.setKiller(kind.id).picked;
  session.setKiller('fire');
  fixtures.helpSummary = session.helpSummary();
  session.setKiller(null);

  // Junk gets the quiet note beside Rook, not a speech.
  session.onClipboardText(GLOVES_JUNK);
  fixtures.crow.junk = said();
  fixtures.acks.junk = lastAck();
  fixtures.scenes.junk = snap();
  fixtures.wanted[session.lastItem.name] = session.craftWanted([]);

  session.onLogLines(['2026/11/12 20:09:00 110 aa [INFO Client 1] : Wrenna has been slain.']);
  fixtures.crow.death = said();
  session.onLogLines([
    '2026/11/12 20:10:00 111 aa [INFO Client 1] : Wrenna (Ranger) is now level 40',
    '2026/11/12 20:11:00 112 aa [DEBUG Client 1] Generating level 44 area "G3_town" with seed 1',
    '2026/11/12 20:11:01 113 aa [INFO Client 1] [SCENE] Set Source [Ziggurat Encampment]',
  ]);
  fixtures.crow.flask = said();
  session.onLogLines([
    '2026/11/12 20:12:00 114 aa [DEBUG Client 1] Generating level 37 area "G3_6_1" with seed 78',
    "2026/11/12 20:12:01 115 aa [INFO Client 1] [SCENE] Set Source [Jiquani's Machinarium]",
  ]);
  said();

  // The crafting coach, one stage per copy.
  for (const recipe of data.recipes.recipes) {
    session.coachStart(recipe.id);
    said(); // starting a recipe speaks about the item already copied; the stages below are what matter
    lastAck();
    fixtures.coach[recipe.id] = [];
    for (const stage of CRAFT_STAGES) {
      session.onClipboardText(stage);
      const state = snap();
      fixtures.coach[recipe.id].push({ coach: state.coach, lastItem: state.lastItem, lastComparison: state.lastComparison, lastSlot: state.lastSlot, actions: said() });
    }
    session.coachStop();
  }

  // The market, first signed out (plain searches scored by Rook), then
  // signed in (searches the trade site ranks by weight).
  session.onClipboardText(GLOVES_UPGRADE);
  said();
  lastAck();
  await session.loadLeagues();
  fixtures.leagues = snap().trade.leagues;
  const SLOTS = ['weapon1', 'weapon2', 'helmet', 'body', 'gloves', 'boots', 'amulet', 'ring1', 'ring2', 'belt']; // the Off Hand is empty: quivers are searched for it
  const slotInfo = (state) => Object.fromEntries(state.slots.map((s) => [s.key, { searched: s.searched, best: s.best }]));

  const scoutAll = async () => {
    const lines = {};
    for (const slot of SLOTS) {
      await session.scout(slot);
      lines[slot] = said().slice(-1);
    }
    return lines;
  };

  session.setAuth({ signedIn: false });
  let lines = await scoutAll();
  let state = snap();
  fixtures.market.plain = { results: state.trade.results, slots: slotInfo(state), matrix: state.trade.matrix, say: lines };

  session.setAuth({ signedIn: true });
  lines = await scoutAll();
  fixtures.crow.deal = lines.gloves;
  state = snap();
  fixtures.market.weighted = { results: state.trade.results, slots: slotInfo(state), matrix: state.trade.matrix, say: lines };
  fixtures.tiers = state.trade.tiers;

  for (const scene of Object.values(fixtures.scenes)) {
    scene.trade.available = true; // the preview answers searches from the sample market
    scene.trade.leagues = fixtures.leagues;
    scene.trade.auth = { signedIn: false, mode: 'plain' };
  }

  // A build guide, taken last so that nothing above is coloured by it: what the
  // Guide tab shows, which slots it keeps, and what Rook says of an item that
  // would push a key piece out.
  const before = snap();
  await session.importGuide(encodePobCode(GUIDE_XML));
  said();
  state = snap();
  fixtures.guide = {
    view: state.guide,
    kept: Object.fromEntries(state.slots.map((s) => [s.key, s.kept])),
    unkept: Object.fromEntries(before.slots.map((s) => [s.key, s.kept])),
  };

  // Staged guides. The preview has one made-up guide, so its build a few levels on stands in for
  // "the build after this one": what the plan shows, the label on each worn item, and the view after "Switch now".
  await session.importGuide(encodePobCode(GUIDE_XML.replace('<Build level="90"', '<Build level="96"')), { as: 'next' });
  const planned = snap();
  session.switchGuide(1);
  const switched = snap();
  fixtures.guide.plan = {
    switch: planned.guide.switch,
    carry: Object.fromEntries(planned.slots.map((s) => [s.key, s.carry])),
    after: { view: switched.guide, kept: Object.fromEntries(switched.slots.map((s) => [s.key, s.kept])) },
  };
  if (!fixtures.guide.plan.switch) throw new Error('The preview needs a next build to show.');

  // What each preset sets, so the preview can switch between them as the app does.
  fixtures.presetSets = Object.fromEntries(data.overlayPresets.presets.map((x) => [x.id, x.sets]));

  fixtures.recordedAt = clock.t;
  // The budget planner itself goes along, so the preview works out best buys with the app's own code;
  // and so does the way to the Modifiers picked in the Crafting coach.
  const out = `'use strict';\n\n// Generated by scripts/make-demo-fixtures.js from the real app logic. Do not edit by hand.\nwindow.rookDemoFixtures = ${JSON.stringify(fixtures)};\nwindow.rookDemoPlan = ${planPurchases.toString()};\nwindow.rookDemoWanted = ${routeFor.toString()};\n`;
  const file = path.join(ROOT, 'src', 'renderer', 'js', 'demo-fixtures.js');
  fs.writeFileSync(file, out);
  console.log(`wrote ${path.relative(ROOT, file)} (${Math.round(out.length / 1024)} KB)`);
  console.log('crow lines recorded:', Object.fromEntries(Object.entries(fixtures.crow).map(([k, v]) => [k, v.map((a) => a.text)])));
  console.log('coach (ladder):', fixtures.coach.ladder.map((s) => `${s.coach.advice.status}: ${s.coach.advice.say}`));
  for (const mode of ['plain', 'weighted']) {
    const m = fixtures.market[mode];
    console.log(`${mode}:`, Object.entries(m.results).map(([slot, r]) => `${slot} ${r.points.length} listings, ${r.upgrades} upgrades, ${r.points.filter((p) => p.frontier).length} on the line${r.error ? ` ERROR ${r.error}` : ''}`).join(' | '));
    console.log(`${mode} matrix:`, m.matrix.rows.map((r) => `${r.slot}: ${r.cells.map((c) => (c.dealId ? `${c.gainPct}%/${c.priceText}` : '-')).join(' | ')}`).join('\n  '));
  }
  console.log('acks:', JSON.stringify(fixtures.acks));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
