'use strict';

/**
 * The app's brain, with no Electron in it.
 *
 * Inputs:  item text from the clipboard, new lines from Client.txt, and
 *          commands from the overlay windows.
 * Outputs: a state snapshot for the windows to draw, and actions for the crow.
 *
 * The Electron shell (src/main) feeds this and forwards what comes out, which
 * keeps everything here testable with plain Node.
 */

const { parseItemText, describeItem } = require('./item-parser');
const { parseLine, LogTracker, actOfCode } = require('./log-parser');
const crypto = require('node:crypto');
const { importBuild, importBuildXml, decodePobCode } = require('./pob-import');
const { itemTextForPob } = require('./item-text');
const { engineSentence } = require('./engine-verdict');
const { suggestWeights, detectStyle, resistSummary, RESIST_CAP, CAPPED, ELEMENTS } = require('./stat-weights');
const { quiverBoost, compareItems, pickComparison, scoreItem, resistRoom, needRoom, splitGain, sumStat, hasDefences, hasDps } = require('./upgrade-score');
const { lookupsFor } = require('./lookup');
const { GEAR_SLOTS, SLOT_BY_KEY, candidateSlots, categoryForSlot, classInfo, allCategories } = require('./slots');
const { StatsIndex } = require('./trade-stats');
const { resolveFilters, tradeComparableScore, buildSearchBody, buildUniqueBody, buildWearableUniquesBody, planPasses, WEIGHTED_FILTERS, MIN_WEIGHTED_FILTERS } = require('./trade-query');
const { checklist, stageFor } = require('./checklist');
const { checkup } = require('./checkup');
const { vendorSearch } = require('./vendor-search');
const { inGameResists, penaltyFor, nextStep } = require('./resists');
const { outdatedBy, outdatedText } = require('./game-version');
const { planFor, baseForSlot, prepare: prepareCrafting, findBase, readMods } = require('./craft-plan');
const { wantedFor } = require('./craft-wanted');
const { whatToDo } = require('./keep-sell');
const { survivalLines, pointWorth } = require('./survival');
const { findSignals, applySignals } = require('./signals');
const { overlay: overlayPrices, worthOf } = require('./price-feed');
const { orbHelp } = require('./orb-help');
const { priceBook, toFinish, stepsBetween, costOf, sayAmount, sayOrbs, sameCopy, copyShowsMore, stateOf, validateOrbPrices, pricesOf, UNIT: ORB_UNIT, RATE_FOR, MAX_PRICE } = require('./craft-cost');
const { styleOf } = require('./text');
const { compareTotals, guideLink, makeGuide, guideProgress, newlyWearable, modTexts, sameUnique, isUnique, carryOver, PAIRED } = require('./guide');
const { TradeClient, CLASS_BY_CATEGORY, exactQuery } = require('./trade-client');
const { RateLimiter } = require('./rate-limiter');
const { rankListings, highlightDeals, defaultTiers, buildMatrix, planJoint, parsePriceNote, formatPrice, priceInBase, currencyName, CURRENCY_NAMES } = require('./price-matrix');
const { needsFor, needsConfig, MOVE_KEY } = require('./needs');
const { mainSkillOf } = require('./main-skill');
const { parseBuildPlan, cleanPlan, planMain, planNote, planTitle, planStale } = require('./build-plan');
const { advise, validateRecipes, suggestRecipe, coachVerdict } = require('./crafting-engine');
const { LevelingGuide } = require('./leveling');
const { CrowBrain } = require('./crow-brain');
const { labelForKey, registerLabels, round } = require('./text');

const DEFAULT_SETTINGS = {
  chattiness: 'normal', // silent | quiet | normal | chatty
  tone: 'grim', // grim | gentle
  pet: 'calm', // lively | calm | still: how much Rook fidgets on his perch
  crowSize: 'medium', // small | medium | large
  league: 'Standard',
  tradeStatus: 'available', // available | securable | online | any
  budget: { amount: 50, currency: 'exalted' }, // the most one listing may cost; amount null: no limit
  planBudget: { amount: 250, currency: 'exalted' }, // what there is to spend in all, for "best buys for a budget"
  capResists: true, // stop counting Resistance past the maximum, using the build's totals
  needsFirst: true, // what the character is short of counts extra until the gap is closed (src/core/needs.js)
  logPath: '',
  rates: { divine: null, chaos: null }, // how many Exalted Orbs one of each is worth
  // summon: bring Rook's card and his last window up, or put them away again
  hotkeys: { summon: 'Shift+Tab', readClipboard: 'Alt+Shift+C', copyRead: 'Ctrl+C' },
  clipboardMode: 'one', // 'one': one key of Rook's copies the item and reads it; 'key': the game's copy key, then Rook's key
  perch: { x: 0.045, y: 0.745 }, // where Rook sits, as a fraction of the screen: lower left, under the game's stash and above the Life globe
  clearClipboard: false, // empty the clipboard after reading an item, so copying the same item twice is noticed
  noFocus: true, // the overlay can never take the keyboard by being clicked (off: it can, and gives it back when the pointer leaves)
  tradeIn: 'rook', // where trade site pages open: 'rook' (Rook's own window, signed in with him) or 'browser'
  // How Rook shows what he has to say: 'answers' (a line of text for replies to what the player did and for the
  // area they are in, a mark for everything else), 'line' (every note as a line of text), 'mark' (marks only).
  alerts: 'answers',
  preset: 'simple', // which of data/overlay-presets.json is in force; 'custom' once a setting it governs is changed by hand
  // What is shown. Each part of the overlay asks about its own switch and nothing else.
  show: { scores: false, graph: false, bestBuys: false, weights: false, coach: true, guide: true, costs: true, craftDetail: false },
  look: 'raven', // Rook's plumage, one of data/looks.json
  wearableOnly: true, // searches leave out items the character cannot wear yet
  includeUniques: true, // searches may return uniques, and while levelling also look for cheap ones the character can wear
  vendorSaved: [], // vendor search strings the player keeps of their own, most recent first
  orbPrices: {}, // the player's own price for a crafting orb, in Exalted Orbs; anything not here comes from data/orb-prices.json
  signals: 'greenred', // the two colours for better and worse: 'greenred', or 'blueorange' for players who cannot tell those apart
  tradeIntro: true, // the three-step introduction to trading is still to be shown
  pointAt: 'perch', // 'perch': he stays put; 'fly': he flies over to an item worth pointing at
  wake: 'auto', // when he answers the pointer: 'auto' (at once in town, after a rest elsewhere), 'rest' (always after a rest), 'touch' (at once)
  dock: 'inventory', // where his window opens: 'inventory' (between the game's stash and Inventory), 'auto' (the edge away from him), 'left' or 'right'
  placement: 2, // which default placement this install has been given (see the note where settings are read)
  room: 'regular', // how much of each screen edge he may use: slim | regular | roomy
  tidy: true, // put his window away when the character leaves town
  greeted: false,
  levelingNotices: false, // the Leveling buddy's remarks, kept switched off since its page was taken out (0.19.0)
  setupDone: false, // the Getting started guide has been finished or put away
  uiScale: 'auto', // how big everything is drawn: 'auto' (by the screen) or one of UI_SCALES
  frame: 'full', // on a wide screen, keep to: full | 21:9 | 16:9 (an area of that shape in the middle)
  opacity: 98, // how solid the window's background is, in percent (40 to 100); 0.39.0 replaced solid | glass with this
  tint: null, // the colour scheme: a hue on the colour wheel (0 to 359), or null for Rook's own bronze
  windowBox: null, // where the player dragged the window and how big they made it, as fractions of the screen ({x, y, w, h}); null: docked at an edge
  // (0.35.0) When Rook is on screen. 'call': only when called with the summon key
  // (and for a moment when he has something to say); 'always': perched at the edge, as before.
  presence: 'call',
  updates: true, // look for a newer Rook once when he starts (one request to his releases on GitHub); false: only when asked
  skipVersion: null, // a release the player said not to be told about again
  startWithWindows: false, // start Rook when Windows starts (the installed app only)
  contrast: 'normal', // normal | high (brighter secondary text and edges, for TVs and bright rooms)
  setupMarks: [], // its steps the player ticked by hand (the ones Rook cannot see for himself)
};

// The trade site's own names for who is selling.
// Up to this level cheap wearable uniques are looked for alongside the ordinary search.
const LEVELLING_UNTIL = 65;
// How many vendor search strings of the player's own are kept.
const MAX_VENDOR_SAVED = 5;
// "Read what I'm wearing" ends by itself this long after it began (seen when asked; no timer runs).
const SWEEP_MS = 10 * 60 * 1000;
const SIGNALS = ['greenred', 'blueorange'];
// How the clipboard is read: on a press of Rook's own key ('key'), which is what the game's makers
// ask of tools (one read for each manual key press), or by looking at it several times a second ('watch').
// 'one': a single key of Rook's sends the game's own copy key and reads the clipboard once (src/main/copy-key.js).
// Watching the clipboard several times a second ('watch') was removed in 0.28.0: the game's makers allow one read
// for each manual key press, and the one-key way made it unnecessary.
const CLIPBOARD_MODES = ['one', 'key'];
// Sites whose builds Rook will not fetch, and what the player is told to do instead.
const CLOSED_LINK = {
  'poe.ninja': 'Rook does not fetch builds from poe.ninja: the site keeps those pages for its own use. On the character’s page there, copy the build’s Path of Building code (not its link) and press this again.',
};
// The most stats that can carry a weight.
const MAX_WEIGHTS = 600;
// A character this many levels above the part of the campaign it stands in is passing through, not levelling there.
const REVISIT_MARGIN = 10;
// How far below the end of the part before it a character can be and still be believed to have reached a part.
const STAGE_LEVEL_SLACK = 10;
// A build this many levels below the level the game's log last gave is another character's.
const OTHER_CHARACTER_GAP = 20;
// How long a crafting count is kept for an item not copied again.
const CRAFT_KEPT_MS = 7 * 24 * 60 * 60 * 1000;
// Staged guides: the guide for now, the build that takes over later, and at most one after that.
const MAX_GUIDES = 3;
// "From maps onward": the level a next build takes over at until the player says otherwise.
const DEFAULT_SWITCH_LEVEL = 65;
// Within this many levels of the switch, money is better spent on what the next build can also use.
const SWITCH_NEAR = 5;
// How big Rook may be drawn, and the other look choices.
const UI_SCALES = [0.9, 1, 1.15, 1.3, 1.5, 1.75, 2];
const FRAMES = ['full', '21:9', '16:9'];
const cleanOpacity = (v) => (Number.isFinite(v) ? Math.min(100, Math.max(40, Math.round(v))) : null);
const cleanTint = (v) => (Number.isFinite(v) ? ((Math.round(v) % 360) + 360) % 360 : null);
/** A window's place and size as fractions of the screen: kept on the screen, and never smaller than can be used. */
function cleanBox(b) {
  if (!b || typeof b !== 'object' || ![b.x, b.y, b.w, b.h].every(Number.isFinite)) return null;
  const w = Math.min(1, Math.max(0.12, b.w));
  const h = Math.min(1, Math.max(0.15, b.h));
  const round = (n) => Math.round(n * 10000) / 10000;
  return { x: round(Math.min(1 - w, Math.max(0, b.x))), y: round(Math.min(1 - h, Math.max(0, b.y))), w: round(w), h: round(h) };
}
// The windows' dress: 'exile' (dark stone and bronze, to sit beside the game's own windows) or 'feather' (the original teal).
const CONTRASTS = ['normal', 'high'];
const cleanScale = (v) => (v === 'auto' ? 'auto' : UI_SCALES.includes(v) ? v : null);

// The Getting started steps a player can tick by hand.
const SETUP_MARKS = ['preset', 'pob', 'trade']; // a mark Rook no longer knows (an older version's 'music') is dropped
const cleanSetupMarks = (list) => (Array.isArray(list) ? [...new Set(list.filter((m) => SETUP_MARKS.includes(m)))] : null);
const SHOW_KEYS = ['scores', 'graph', 'bestBuys', 'weights', 'coach', 'guide', 'costs', 'craftDetail'];
// Settings that were taken out: dropped from a state file as it is read, and never set again.
// (surface and skin: the transparency slider and the colour wheel replaced them in 0.39.0. uniquesAfterFit: uniques are
// always listed after upgrades that fit the build. hotkeys.toggleOverlay: the summon key puts Rook away.)
const GONE_SETTINGS = ['music', 'spotify', 'surface', 'skin', 'uniquesAfterFit'];
const GONE_HOTKEYS = ['toggleOverlay'];
const ALERTS = ['answers', 'line', 'mark'];

const TRADE_STATUS = [
  { id: 'available', label: 'Instant Buyout and In Person' },
  { id: 'securable', label: 'Instant Buyout' },
  { id: 'online', label: 'In Person (Online)' },
  { id: 'any', label: 'Any' },
];

const BUDGET_CURRENCIES = ['exalted', 'divine', 'chaos'];
const MAX_POINTS = 60; // listings sent to the window for one slot
const MAX_UNDO = 20; // weight changes that can be taken back
const MAX_WEIGHT_SETS = 12; // builds whose hand-set weights are remembered
const MAX_SEEN_STATS = 60; // stats noticed on listings and offered for weighting

const STATS_CACHE_DAYS = 7;
const DAY = 24 * 60 * 60 * 1000;

/** The player's own vendor searches as they may be kept: text, within the box's length, no more than five. */
function cleanVendorSaved(list, limit) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const text = item.replace(/[\r\n\t]+/g, ' ').trim();
    if (text && text.length <= limit && !out.includes(text)) out.push(text);
  }
  return out.slice(0, MAX_VENDOR_SAVED);
}

function userError(message) {
  const err = new Error(message);
  err.userFacing = true;
  return err;
}

const STYLE_WORDS = { attack: 'attacks', spell: 'spells', minion: 'minions' };

/**
 * @param {object|null} item
 * @param {object} [weights]
 * @param {string|null} [style] how the build deals damage (attack, spell or minion), to mark Modifiers that do nothing for it
 */
function summariseItem(item, weights, style) {
  if (!item) return null;
  const w = weights || {};
  const wantedLine = (l) => w[l.key] > 0 || item.stats.some((s) => s.text === l.text && w[s.key] > 0);
  return {
    name: item.name,
    baseType: item.baseType,
    rarity: item.rarity,
    itemClass: item.itemClass,
    family: item.family,
    itemLevel: item.itemLevel,
    advanced: item.advanced,
    source: item.source,
    flags: item.flags,
    affixes: item.affixes,
    defences: item.defences,
    dps: item.weapon ? Math.round(item.weapon.dps) : 0,
    requirements: item.requirements,
    // where to read about it in the database (the page opens in the player's browser)
    lookups: lookupsFor(item),
    mods: item.mods.map((g) => ({
      kind: g.kind,
      affix: g.affix,
      tier: g.tier,
      fractured: Boolean(g.fractured),
      desecrated: Boolean(g.desecrated),
      lines: g.lines.map((l) => l.text),
      wanted: g.lines.some(wantedLine),
      // each value rolled and the range it could have rolled in, when the copy carried them
      rolls: g.lines.flatMap((l) => l.rolls || []),
      // a Modifier that only helps another way of dealing damage: "attacks" on a spell build's item
      idle: (() => {
        if (!STYLE_WORDS[style] || g.lines.some(wantedLine)) return null;
        const other = g.lines.map((l) => styleOf(l.text)).find((x) => x && x !== style);
        return other ? { only: STYLE_WORDS[other], build: STYLE_WORDS[style] } : null;
      })(),
    })),
  };
}

class Session {
  /**
   * @param {object} deps
   * @param {object} deps.data { recipes, leveling, lines, presets, seed }
   * @param {{load: () => object, save: (state: object) => void}} [deps.store]
   * @param {{load: () => object, save: (cache: object) => void}} [deps.statsStore] the downloaded trade stat list, kept apart because it is large
   * @param {Function} [deps.fetch] fetch implementation for the trade site
   * @param {(event: object) => void} [deps.emit]
   * @param {() => number} [deps.now]
   * @param {() => number} [deps.random]
   * @param {object} [deps.limiterOptions]
   * @param {string} [deps.version]
   */
  constructor(deps) {
    this.data = deps.data;
    this.store = deps.store || { load: () => ({}), save: () => {} };
    this.statsStore = deps.statsStore || { load: () => null, save: () => {} };
    this.emit = deps.emit || (() => {});
    this.now = deps.now || Date.now;
    this.version = deps.version || '0.0.0';

    const saved = this.store.load() || {};
    const savedSettings = saved.settings || {};
    this.settings = {
      ...DEFAULT_SETTINGS,
      ...savedSettings,
      rates: { ...DEFAULT_SETTINGS.rates, ...(savedSettings.rates || {}) },
      hotkeys: { ...DEFAULT_SETTINGS.hotkeys, ...(savedSettings.hotkeys || {}) },
      perch: { ...DEFAULT_SETTINGS.perch, ...(savedSettings.perch || {}) },
      budget: { ...DEFAULT_SETTINGS.budget, ...(savedSettings.budget || {}) },
      planBudget: { ...DEFAULT_SETTINGS.planBudget, ...(savedSettings.planBudget || {}) },
      show: { ...DEFAULT_SETTINGS.show, ...(savedSettings.show || {}) },
    };
    // 0.28.0: the one key is the way. Every install from before it is moved to it once (settings are saved whole,
    // so an old default looks the same as a choice); a player who then picks two keys keeps them.
    if (!CLIPBOARD_MODES.includes(savedSettings.clipboardMode) || savedSettings.oneKey !== 1) this.settings.clipboardMode = DEFAULT_SETTINGS.clipboardMode;
    this.settings.oneKey = 1;
    // 0.39.0: the copy key is Ctrl+C (Ryan: "ctrl+c should be the copy method"). An install still on the old
    // default is moved once; a player who then picks Ctrl+D, or any other key, keeps it.
    if (savedSettings.copyKeyC !== 1 && (!savedSettings.hotkeys || !savedSettings.hotkeys.copyRead || savedSettings.hotkeys.copyRead === 'Ctrl+D')) this.settings.hotkeys.copyRead = DEFAULT_SETTINGS.hotkeys.copyRead;
    this.settings.copyKeyC = 1;
    // Someone already using Rook before the Getting started guide existed is not sent through it again.
    if (typeof savedSettings.setupDone !== 'boolean') this.settings.setupDone = Boolean(savedSettings.greeted);
    this.settings.setupMarks = cleanSetupMarks(this.settings.setupMarks) || [];
    // Music was removed in 0.27.0: anything a state file still says about it is dropped, not carried along.
    // 0.24.0 moved the default places: the window beside the game's Inventory, Rook at the lower left, where neither
    // covers the stash or the Inventory. An install that never moved them from the old defaults is moved once;
    // one whose owner chose a place keeps it.
    if (savedSettings.placement !== 2 && Object.keys(savedSettings).length) {
      const oldPerch = savedSettings.perch && savedSettings.perch.x === 0.9 && savedSettings.perch.y === 0.78;
      const untouched = (!savedSettings.dock || savedSettings.dock === 'auto') && (!savedSettings.perch || oldPerch);
      if (untouched) {
        this.settings.dock = DEFAULT_SETTINGS.dock;
        this.settings.perch = { ...DEFAULT_SETTINGS.perch };
      } else if (!savedSettings.dock) this.settings.dock = 'auto';
    }
    this.settings.placement = 2;
    if (!cleanScale(this.settings.uiScale)) this.settings.uiScale = 'auto';
    if (!FRAMES.includes(this.settings.frame)) this.settings.frame = 'full';
    // 0.39.0: see-through became a slider, and the two window styles a colour wheel. What was chosen carries over once.
    if (!('opacity' in savedSettings) && savedSettings.surface === 'glass') this.settings.opacity = 80;
    if (!('tint' in savedSettings) && savedSettings.skin === 'feather') this.settings.tint = 183;
    this.settings.opacity = cleanOpacity(this.settings.opacity) || DEFAULT_SETTINGS.opacity;
    this.settings.tint = cleanTint(this.settings.tint);
    // Music was removed in 0.27.0, and other settings since: anything a state file still says about them is dropped, not carried along.
    for (const gone of GONE_SETTINGS) delete this.settings[gone];
    for (const gone of GONE_HOTKEYS) delete this.settings.hotkeys[gone];
    // The Quiet stage was Standard with less talk, and was taken out: whoever chose it is on Standard, and Rook
    // talks as little as he did for them (how much he says, and how, are left as they were saved).
    if (this.settings.preset === 'quiet') this.settings.preset = 'standard';
    if (this.settings.offerPending === 'quiet') this.settings.offerPending = null;
    this.settings.windowBox = cleanBox(this.settings.windowBox);
    if (!['call', 'always'].includes(this.settings.presence)) this.settings.presence = 'call';
    if (!CONTRASTS.includes(this.settings.contrast)) this.settings.contrast = 'normal';
    // A settings file edited by hand, or written by an older version, is put right as it is read.
    if (!SIGNALS.includes(this.settings.signals)) this.settings.signals = DEFAULT_SETTINGS.signals;
    this.settings.vendorSaved = cleanVendorSaved(this.settings.vendorSaved, this._vendorLimit());
    this.settings.orbPrices = cleanOrbPrices(this.settings.orbPrices, this.data.orbPrices);
    for (const key of Object.keys(this.settings.show)) {
      if (!SHOW_KEYS.includes(key) || typeof this.settings.show[key] !== 'boolean') {
        if (SHOW_KEYS.includes(key)) this.settings.show[key] = DEFAULT_SETTINGS.show[key];
        else delete this.settings.show[key];
      }
    }
    this.build = saved.build || null;
    // Where the build came from: { kind: 'file', path, name, at } while a saved
    // Path of Building file is being followed, { kind: 'code', at } for a pasted code.
    this.buildSource = saved.buildSource || null;
    // The build as Path of Building wrote it, for Path of Building's own calculator (src/main/pob-engine.js).
    // Held in memory only; state.json keeps just a short mark of which build it was (engineKey).
    this.engineXml = null;
    this.engineKey = typeof saved.engineKey === 'string' ? saved.engineKey : null;
    this.engineAsk = null;
    this.engineSeq = 0;
    this.lastItemText = null;
    this.weightsCustom = Boolean(saved.weightsCustom); // the player has changed a weight by hand
    this.pendingBuild = null; // a build code seen on the clipboard, waiting for a yes
    this.lastBuildKey = null;
    this.weights = saved.weights || null;
    this.style = saved.style || null;
    this.weightNotes = saved.weightNotes || [];
    this.unlinked = saved.unlinked || {}; // link group id -> true when its stats are set one by one
    // Weights set by hand, remembered for each build, so switching builds and back loses nothing.
    this.weightSets = saved.weightSets || {};
    this.weightHistory = []; // earlier weights, newest last, for Undo
    this.lastPrice = null; // the price on the last copied item, when its note carries one
    this.overrides = saved.overrides || {}; // slot key -> item copied in game
    this.categoryOverrides = saved.categoryOverrides || {}; // slot key -> trade category
    this.rewardsDone = saved.rewardsDone || {}; // character name -> [reward ids]
    this.statsCache = this.statsStore.load() || null; // { at, seed }

    registerLabels(this.data.seed && this.data.seed.labels);
    this.recipeProblems = validateRecipes(this.data.recipes.recipes);
    // The orb prices file is one a player is invited to edit, so a mistake in it is reported, not fatal.
    this.shippedPrices = this.data.orbPrices; // as shipped (or hand-edited); the Currency Exchange's figures are laid over a copy
    this.publishedPrices = null;
    this.priceProblems = this.data.orbPricesError ? [String(this.data.orbPricesError)] : validateOrbPrices(this.data.orbPrices);
    this.levelGuide = new LevelingGuide(this.data.leveling);
    this.tracker = new LogTracker();
    // Settings saved before presets existed start on the default preset.
    if (!savedSettings.preset) this._presetSets('simple');
    if (!ALERTS.includes(this.settings.alerts)) this.settings.alerts = DEFAULT_SETTINGS.alerts;
    if (!this._looks().some((l) => l.id === this.settings.look)) this.settings.look = 'raven';
    delete this.settings.game;
    this.brain = new CrowBrain({ lines: this.data.lines, settings: this.settings, now: this.now, random: deps.random, dismissed: saved.dismissed });
    this.weightsFromGuide = Boolean(saved.weightsFromGuide);
    // The build the player follows in the game's own Build Planner (a .build file, src/core/build-plan.js): a plan,
    // never the character. Kept small: names and node numbers, not the file. A state file is put right as it is read.
    this.plan = (() => {
      const plan = cleanPlan(saved.plan, { gems: this.data.gems, book: this.data.book });
      if (!plan) return null;
      const file = saved.plan && typeof saved.plan.file === 'string' ? saved.plan.file.slice(0, 120) : null;
      return { ...plan, file, at: Number.isFinite(saved.plan.at) ? saved.plan.at : null };
    })();
    this.slotUse = saved.slotUse && typeof saved.slotUse === 'object' ? { ...saved.slotUse } : {}; // the player's say on a slot: true used, false not used
    // Per character: the furthest part of the campaign Rook has seen it in. The Resistance penalty never comes back.
    this.stageReached = saved.stageReached && typeof saved.stageReached === 'object' && !Array.isArray(saved.stageReached) ? { ...saved.stageReached } : {};
    this.zonesSeen = saved.zonesSeen && typeof saved.zonesSeen === 'object' ? saved.zonesSeen : {}; // per character: areas with rewards that Rook saw entered
    // A build guide to gear towards, and the slots whose item is to be kept (true) or may be replaced (false).
    this.fetchText = deps.fetchText || null;
    this.guide = null;
    this.guideSource = null;
    this.keep = saved.keep && typeof saved.keep === 'object' ? { ...saved.keep } : {};
    // How many items the player has shown Rook, ever: what he goes by when offering to say less.
    this.copies = Number.isFinite(saved.copies) && saved.copies > 0 ? Math.floor(saved.copies) : 0;
    // What the player says keeps killing them (data/killers.json), and where Rook has already asked.
    this.killer = saved.killer && typeof saved.killer.kind === 'string' && this._killerKind(saved.killer.kind) ? { kind: saved.killer.kind, at: Number(saved.killer.at) || 0 } : null;
    this.areaDeaths = { code: null, n: 0, asked: false };
    // The guides, in the order they take over, and which one is the guide for now. A state file from
    // before 0.16.0 holds one guide.
    this.guideList = [];
    this.guideAt = 0;
    const plan = saved.guides && typeof saved.guides === 'object' ? saved.guides : null;
    const savedGuides = plan && Array.isArray(plan.list) ? plan.list : !plan && saved.guide && saved.guide.build ? [{ build: saved.guide.build, source: saved.guide.source, from: 1 }] : [];
    const wasAt = plan ? Number(plan.at) : 0;
    // An entry that cannot be read is dropped; the guide for now stays the one it was, whatever was dropped before it.
    let at = 0;
    savedGuides.slice(0, MAX_GUIDES).forEach((entry, index) => {
      const build = soundGuideBuild(entry && entry.build, this._stages());
      if (!build) return;
      if (index === wasAt) at = this.guideList.length;
      const from = entry.from === null || entry.from === '' ? NaN : Number(entry.from);
      const first = this.guideList.length === 0;
      this.guideList.push({ build, source: entry.source || null, from: first ? 1 : Number.isFinite(from) ? Math.min(100, Math.max(2, Math.round(from))) : DEFAULT_SWITCH_LEVEL, at: Number.isFinite(entry.at) ? entry.at : null });
    });
    this.guideAt = at;
    this.switchPrices = {}; // what Rook found a missing piece of the next build listed for, by slot; for the sitting only
    this.switchSaid = saved.switchSaid === true; // he has said, and the player has been shown, that the next build's level is reached
    this._switchQueued = false; // that notice is waiting for town; not saved, so a restart raises it again
    this._activateGuide();
    this.limiter = new RateLimiter({ now: this.now, ...(deps.limiterOptions || {}) });
    this.trade = deps.fetch ? new TradeClient({ fetch: deps.fetch, limiter: this.limiter }) : null;
    this.statsIndex = null;

    this.log = { path: this.settings.logPath || '', found: false };
    this.lastItem = null;
    // "Read what I'm wearing": null, or { startedAt, read: { slot key: item name }, last: { text, tone } | null }. Never saved.
    this.sweep = null;
    this.lastComparison = null;
    this.lastUnseen = false;
    this.lastSlot = null;
    this.clip = { count: 0, at: null, name: null, problem: null, check: null };
    this.coach = { active: false, recipeId: null, advice: null, item: null };
    // The item being crafted on, as last copied, and the orbs counted on it so far. Kept for the sitting only.
    this.craft = soundCraft(saved.craft);
    this.tradeState = { leagues: [], busy: false, progress: null, results: {}, error: null, statsSource: null };
    // signedIn: true, false, or null while nobody has checked.
    // weighted: whether the site has accepted a weighted search this run.
    this.auth = { signedIn: null, weighted: 'unknown' };
    this.filterLimit = WEIGHTED_FILTERS;

    if (!this.weights) this._resetWeights(null, false);
    else this._fillWeightDefaults();
  }

  // ----------------------------------------------------------------- helpers

  _save() {
    this.store.save({
      settings: this.settings,
      build: this.build,
      buildSource: this.buildSource,
      engineKey: this.engineKey,
      weightsCustom: this.weightsCustom,
      weights: this.weights,
      style: this.style,
      weightNotes: this.weightNotes,
      unlinked: this.unlinked,
      weightSets: this.weightSets,
      overrides: this.overrides,
      categoryOverrides: this.categoryOverrides,
      rewardsDone: this.rewardsDone,
      guide: this.guide ? { build: this.guide.build, source: this.guideSource } : null,
      guides: { at: this.guideAt, list: this.guideList },
      switchSaid: this.switchSaid,
      keep: this.keep,
      copies: this.copies,
      killer: this.killer,
      dismissed: [...this.brain.dismissed],
      zonesSeen: this.zonesSeen,
      stageReached: this.stageReached,
      // the crafting count under way, so that closing Rook does not lose it
      craft: this.craft && this.craft.orbs.length ? { item: this.craft.item, orbs: this.craft.orbs, atLeast: this.craft.atLeast, at: this.craft.at || this.now() } : null,
      slotUse: this.slotUse,
      weightsFromGuide: Boolean(this.weightsFromGuide),
      plan: this.plan,
    });
  }

  /** What the app knows of a newer Rook (src/main/updater.js). Kept here only so the page is shown it. */
  /**
   * Rook's published price file (poe.ninja's figures, league by league), read once at start by the main process.
   * Laid over the shipped prices for the player's league; the player's own figures still win.
   */
  setPublishedPrices(published) {
    this.publishedPrices = published && typeof published === 'object' ? published : null;
    this._applyPrices();
    this._changed();
  }

  /** What a copied stackable item is worth in the chosen league, or null. `text` is the item as copied. */
  _worth(item, text) {
    const raw = String(text || '');
    const level = /^Level:\s*(\d+)/m.exec(raw);
    const found = worthOf(this.publishedPrices, this.settings.league, item.name || item.baseType, level ? Number(level[1]) : NaN)
      || (item.baseType && item.baseType !== item.name ? worthOf(this.publishedPrices, this.settings.league, item.baseType, level ? Number(level[1]) : NaN) : null);
    if (!found) return null;
    const stackText = /^Stack Size:\s*([\d,.\u00a0 ]+?)\s*\//m.exec(raw);
    const stack = stackText ? Number(stackText[1].replace(/[^\d]/g, '')) : 1;
    const many = Number.isFinite(stack) && stack > 1 ? stack : 1;
    const isUnit = found.name === ORB_UNIT;
    let say;
    if (isUnit) say = 'The Exalted Orb is what Rook counts prices in.';
    else if (found.each >= 1) say = `Worth ${sayAmount(found.each)} each${many > 1 ? `, ${sayAmount(found.each * many)} for these ${many}` : ''}.`;
    else say = `About ${Math.max(2, Math.round(1 / found.each))} of these make 1 ${ORB_UNIT}${many > 1 ? `; these ${many} are worth ${sayAmount(found.each * many)}` : ''}.`;
    if (!isUnit) say += ` ${found.thin ? 'Few are traded, so that is rough. ' : ''}(poe.ninja, ${this.settings.league}, ${found.made}.)`;
    return { name: found.name, each: found.each, stack: many, total: found.each * many, thin: found.thin, made: found.made, league: this.settings.league, say };
  }

  _applyPrices() {
    this.data.orbPrices = overlayPrices(this.publishedPrices, this.settings.league, this.shippedPrices) || this.shippedPrices;
    this._craftMemo = null;
    // Listings already read are priced again with the rates now in force.
    if (this.tradeState && Object.keys(this.tradeState.results || {}).length) this._rerankDeals();
  }

  setUpdate(update) {
    this.update = update || null;
    this._changed();
  }

  _changed() {
    this.emit({ type: 'state', state: this.getState() });
  }

  _crow(actions, cursor) {
    if (!actions || !actions.length) return;
    // The notice that the next build's level is reached counts as said only once it has been shown.
    if (!this.switchSaid && actions.some((a) => a && a.category === 'switchDue')) {
      this.switchSaid = true;
      this._switchQueued = false;
      this._save();
    }
    this.emit({ type: 'crow', actions, cursor: cursor || null });
  }

  /**
   * The level the next build takes over at is reached: Rook says so once. Like his other notices it waits
   * for town, so it is raised again after a restart, or once he may speak again, until it has been shown.
   */
  _raiseSwitchDue() {
    const coming = this.guideList[this.guideAt + 1];
    const level = this._level();
    if (!coming || this.switchSaid || this._switchQueued || !Number.isFinite(level) || level < coming.from || !this._nextGuide()) return [];
    const out = this.brain.handle({ type: 'switchDue', level, from: coming.from });
    this._switchQueued = out.length > 0 || this.brain.queue.some((a) => a.category === 'switchDue');
    return out;
  }

  /** A notice about a plan that has since changed is not left waiting. */
  _dropSwitchNotice() {
    this._switchQueued = false;
    this.brain.queue = this.brain.queue.filter((a) => a.category !== 'switchDue');
  }


  // ------------------------------------------------------------- the guide

  _stages() {
    const stages = this.data.leveling && Array.isArray(this.data.leveling.stages) ? this.data.leveling.stages : [];
    return stages.filter((s) => s && s.id && s.name && Number.isFinite(s.level));
  }

  /**
   * Take a build as the guide to gear towards.
   * @param {string} text a build code, or a link to a build shared on poe.ninja or pobb.in
   */
  async importGuide(text, opts = {}) {
    const asNext = Boolean(opts && opts.as === 'next');
    const noGuide = () => userError('Take a guide for now first: the next build is the one you switch to later.');
    if (asNext && !this.guide) throw noGuide();
    if (asNext && this.guideAt + 1 >= MAX_GUIDES) throw userError('Rook keeps three builds. Drop one, or forget them all, before adding another.');
    const raw = String(text || '').trim();
    if (!raw) throw userError(`The clipboard is empty. Copy a Path of Building code${this._contact() ? ' (or a pobb.in link)' : ''} first.`);
    let code = raw;
    let source = { kind: 'code', label: 'a copied build code' };
    const link = guideLink(raw);
    if (link && link.closed) throw userError(CLOSED_LINK[link.site] || 'Rook does not fetch builds from that site. Copy the build’s Path of Building code instead.');
    if (link) {
      if (!this.fetchText) throw userError('Rook cannot fetch build links here. Copy the build code itself instead.');
      // The site asks every tool to say who it is and how to reach its author. Without that, Rook does not ask.
      if (!this._contact()) throw userError(`Rook has no contact to show ${link.site}, which asks every tool for one, so he will not fetch from it. Copy the build’s Path of Building code instead.`);
      try {
        code = await this.fetchText(link.url);
      } catch (err) {
        throw userError(`Could not fetch that build from ${link.site}. Check the link, or copy the build code itself instead.`);
      }
      source = { kind: 'link', label: link.site, page: link.page };
    } else if (/^https?:\/\//i.test(raw)) {
      if (/^https?:\/\/(?:www\.)?poe2?\.ninja\//i.test(raw)) throw userError(CLOSED_LINK['poe.ninja']);
      throw userError(this._contact() ? 'Rook reads build links from pobb.in. For a build from anywhere else, copy its Path of Building code instead.' : 'Rook does not read build links here. Copy the build’s Path of Building code instead.');
    }
    let build;
    try {
      build = importBuild(code);
    } catch (err) {
      throw userError(link ? `What ${link.site} sent back is not a build Rook can read.` : `That is not a build Rook can read: ${err.message}`);
    }
    if (!Object.keys(build.equipped).length) throw userError('That build has no gear in it, so there is nothing to aim for.');
    const slim = { game: build.game, character: build.character, stats: build.stats, equipped: build.equipped, config: build.config };
    if (asNext) {
      // The guide may have been forgotten while a link was being fetched.
      if (!this.guide || !this.guideList[this.guideAt]) throw noGuide();
      // The build to switch to later. The guide for now, its kept pieces, its searches and the weights stay as they are.
      const had = this.guideList[this.guideAt + 1];
      this.guideList[this.guideAt + 1] = { build: slim, source, from: had ? had.from : DEFAULT_SWITCH_LEVEL, at: this.now() };
      this.guideList = this.guideList.slice(0, MAX_GUIDES);
      this._nextMade = null;
      this.switchPrices = {};
      this.switchSaid = false;
      this._dropSwitchNotice();
      const made = this._nextGuide();
      if (!made) throw userError('That build could not be read as a guide.');
      this._save();
      this._changed();
      return { pieces: made.pieces.length, keys: made.pieces.filter((p) => p.key).length, weighted: false, warnings: build.warnings, next: true };
    }
    if (!this.guideList.length) this.guideAt = 0;
    const was = this.guideList[this.guideAt];
    this.guideList[this.guideAt] = { build: slim, source, from: was ? was.from : 1, at: this.now() };
    this._activateGuide();
    this.keep = {}; // choices made about another guide's pieces do not carry over
    this.tradeState.results = {};
    // Value gear the way the guide's finished build does, unless the player has set weights of their own.
    const weighted = !this.weightsCustom;
    if (weighted) this._guideWeights(false);
    this._save();
    this._changed();
    return { pieces: this.guide.pieces.length, keys: this.guide.pieces.filter((p) => p.key).length, weighted, warnings: build.warnings };
  }

  /** Set the stat weights from the guide's finished build. */
  _guideWeights(remember) {
    if (!this.guide) throw userError('There is no guide yet.');
    if (remember) this._rememberWeights();
    const suggestion = suggestWeights(this.data.presets, { equipped: this.guide.equipped, stats: this.guide.stats }, { capAware: this.settings.capResists !== false, others: true });
    this.weights = suggestion.weights;
    this.style = suggestion.style;
    this.weightNotes = [`Weights taken from the guide’s finished build (${suggestion.style}).`, ...suggestion.notes];
    this.weightsFromGuide = true;
    this._fillWeightDefaults();
    this.unlinked = {};
    for (const group of this._links()) {
      const values = group.keys.filter((k) => k in this.weights).map((k) => this.weights[k]);
      if (values.some((v) => v !== values[0])) this.unlinked[group.id] = true;
    }
    this.tradeState.results = {};
  }

  useGuideWeights() {
    this._guideWeights(true);
    this.weightsCustom = false;
    this._save();
    this._changed();
  }

  /** Make the guide for now from its place in the list. */
  _activateGuide() {
    const entry = this.guideList[this.guideAt] || null;
    this.guide = null;
    this.guideSource = null;
    this._nextMade = null;
    if (!entry) return;
    try {
      this.guide = makeGuide(entry.build, this._stages());
      this.guide.build = entry.build;
      this.guideSource = entry.source || null;
    } catch (_) {
      this.guide = null;
    }
  }

  /** The build that takes over next, made into a guide; null when there is none. */
  _nextGuide() {
    const entry = this.guideList[this.guideAt + 1] || null;
    if (!entry || !this.guide) return null;
    if (!this._nextMade || this._nextMade.entry !== entry) {
      try {
        this._nextMade = { entry, guide: makeGuide(entry.build, this._stages()) };
      } catch (_) {
        return null;
      }
    }
    return this._nextMade.guide;
  }

  /** The level the next build takes over at. */
  setGuideFrom(level) {
    const entry = this.guideList[this.guideAt + 1];
    if (!entry) throw userError('There is no next build to set a level for.');
    const n = Number(level);
    if (level === null || level === '' || !Number.isFinite(n)) throw userError('The level must be a number.');
    entry.from = Math.min(100, Math.max(2, Math.round(n)));
    this.switchSaid = false;
    this._dropSwitchNotice();
    this._save();
    this._changed();
  }

  /** Take the next build off the plan. */
  dropNextGuide() {
    if (!this.guideList[this.guideAt + 1]) return;
    this.guideList.splice(this.guideAt + 1, 1);
    this._nextMade = null;
    this.switchPrices = {};
    this.switchSaid = false;
    this._dropSwitchNotice();
    this._save();
    this._changed();
  }

  /**
   * "Switch now": the next build becomes the guide (1), or the one before it does again (-1).
   * Rook only ever suggests; this is the player's decision.
   */
  switchGuide(direction) {
    if (direction !== 1 && direction !== -1) throw userError('The direction must be 1 or -1.');
    const step = direction;
    if (step === 1 && !this.guideList[this.guideAt + 1]) throw userError('There is no next build to switch to.');
    if (step === -1 && this.guideAt === 0) throw userError('There is no earlier build to go back to.');
    this.guideAt += step;
    this._activateGuide();
    this.keep = {}; // choices made about another guide's pieces do not carry over
    this.tradeState.results = {};
    this.switchPrices = {};
    // Forward: whatever comes after has not been spoken of. Back: the build just left has, and is not announced again.
    this.switchSaid = step === -1;
    this._dropSwitchNotice();
    if (this.guide && !this.weightsCustom) this._guideWeights(false);
    this._save();
    this._changed();
  }

  /**
   * The switch: when the next build takes over, how far off that is, what to spend on meanwhile, and
   * which of its pieces are in hand. Null when there is no next build.
   */
  _switchView() {
    const entry = this.guideList[this.guideAt + 1];
    const next = this._nextGuide();
    if (!entry || !next) return null;
    const level = this._level();
    const progress = guideProgress(next, (slot) => this._equipped(slot), level, (item, slot) => this._wornScore(item, slot));
    const wornIn = (slot) => this._equipped(slot);
    const pieces = progress.pieces.map((p) => {
      const found = this.switchPrices[p.slot];
      // One rule for the checklist and for the label on the slot. A unique is had or not, on either finger or
      // hand. A rare is "had" when what is worn there can serve the next build (carryOver's judgement); how it
      // scores for the build being played says nothing about the next one.
      const piece = next.pieces.find((x) => x.slot === p.slot);
      const worn = wornIn(p.slot);
      const paired = PAIRED[p.slot] ? wornIn(PAIRED[p.slot]) : null;
      const carried = worn ? carryOver(next, p.slot, worn, wornIn) : null;
      const have = p.key
        ? sameUnique(worn, piece.item) || sameUnique(paired, piece.item)
        : Boolean(carried && carried.label === 'carries');
      return {
        slot: p.slot,
        label: p.label,
        name: p.name,
        rarity: p.rarity,
        key: p.key,
        wearAt: p.wearAt,
        share: p.share,
        status: have ? 'have' : p.status === 'later' ? 'later' : 'need',
        price: found && found.name === p.name ? { cost: found.cost, text: found.text, at: found.at } : null,
      };
    });
    const have = pieces.filter((p) => p.status === 'have').length;
    const away = Number.isFinite(level) ? entry.from - level : null;
    const due = away !== null && away <= 0;
    const near = !due && away !== null && away <= SWITCH_NEAR;
    const levels = (n) => `${n} level${n === 1 ? '' : 's'}`;
    let advice = `Your next build takes over at level ${entry.from}.`;
    if (due) {
      const keysMissing = pieces.filter((p) => p.key && p.status !== 'have').length;
      const ready = have === pieces.length
        ? `All ${pieces.length} of its pieces are ready: switch when you like.`
        : `${have} of its ${pieces.length} pieces ${have === 1 ? 'is' : 'are'} ready; ${keysMissing ? `get its ${keysMissing} key piece${keysMissing === 1 ? '' : 's'} first, then switch.` : 'what is missing can be replaced after you switch.'}`;
      advice = `You are level ${level} and your next build is for level ${entry.from} on. ${ready}`;
    }
    else if (near) advice = `Your next build takes over at level ${entry.from}, ${levels(away)} away: buy only what it can also use.`;
    else if (away !== null) advice = `Your next build takes over at level ${entry.from}, ${levels(away)} away: upgrade freely until then.`;
    // What the missing pieces cost, as far as Rook has looked.
    const missing = pieces.filter((p) => p.status !== 'have');
    const priced = missing.filter((p) => p.price && Number.isFinite(p.price.cost));
    const unpricedKeys = missing.filter((p) => p.key && !(p.price && Number.isFinite(p.price.cost))).length;
    const sum = priced.reduce((n, p) => n + p.price.cost, 0);
    const costLine = priced.length
      ? `The ${priced.length} piece${priced.length === 1 ? '' : 's'} Rook has priced cost${priced.length === 1 ? 's' : ''} ${sayAmount(sum)}.${unpricedKeys ? ` ${unpricedKeys} more key piece${unpricedKeys === 1 ? ' is' : 's are'} not priced yet.` : ''}`
      : null;
    const c = next.character || {};
    return {
      title: [c.ascendancy || c.className || 'A build', c.level ? `level ${c.level}` : null].filter(Boolean).join(', '),
      source: entry.source || null,
      outdated: outdatedText(outdatedBy(this.data.gameVersion, entry.at, this.now()), 'build', 'taken'),
      from: entry.from,
      level,
      away,
      due,
      near,
      advice,
      total: pieces.length,
      have,
      pieces,
      costLine,
    };
  }

  /**
   * Look up what one missing piece of the next build is listed for. One search, started by the player,
   * for one unique by name; it goes through the same request limits as every other search.
   */
  async priceSwitchPiece(slotKey) {
    const next = this._nextGuide();
    const piece = next ? next.pieces.find((p) => p.slot === slotKey) : null;
    if (!piece) throw userError('The next build has nothing in that slot.');
    if (!piece.key) throw userError('Only a Unique can be looked up by name. A Rare cannot be bought again as the same item.');
    if (!this.trade) throw userError('Rook cannot reach the trade site here, so he cannot price this.');
    if (this.tradeState.busy) throw userError('A search is already running.');
    const name = piece.item.name || piece.item.baseType;
    this.tradeState.busy = true;
    this.cancelScout = false;
    this.tradeState.progress = { slot: slotKey, label: piece.label, step: `Looking for ${name}`, pass: 1, passes: 1, found: 0 };
    this.tradeState.error = null;
    this._changed();
    try {
      const listings = [];
      const found = await this.trade.scout({
        league: this.settings.league,
        body: buildUniqueBody({ name, baseType: piece.item.baseType, status: this.settings.tradeStatus, price: null }),
        category: categoryForSlot(slotKey, piece.item),
        take: 10,
        onListings: (batch) => {
          listings.push(...batch);
          return !this.cancelScout;
        },
      });
      const asked = listings.filter((l) => l && l.price && Number.isFinite(Number(l.price.amount)));
      const priced = asked
        .map((l) => ({ listing: l, cost: priceInBase(l.price, this._rates().used) }))
        .filter((x) => Number.isFinite(x.cost))
        .sort((a, b) => a.cost - b.cost);
      const cheapest = priced[0] || null;
      // Listings in a currency with no rate set cannot be compared: said, since one of them may be the cheapest.
      const unrated = asked.length - priced.length;
      const others = unrated === 1 ? 'another is' : `${unrated} others are`;
      let text = 'none listed';
      if (cheapest) text = `listed from ${formatPrice(cheapest.listing.price)}${unrated ? `; ${others} priced in a currency you have set no rate for, and may be cheaper` : ''}`;
      else if (unrated) text = 'listed, but only in a currency you have set no rate for';
      else if (listings.length) text = 'listed, but with no price on it';
      this.switchPrices[slotKey] = {
        name,
        at: this.now(),
        cost: cheapest ? Math.max(0.01, Math.round(cheapest.cost * 100) / 100) : null,
        text,
        total: (found && found.total) || listings.length,
      };
      return this.switchPrices[slotKey];
    } catch (err) {
      const message = err && (err.userFacing || err.name === 'TradeError') ? err.message : 'The search failed unexpectedly.';
      this.tradeState.error = message;
      throw err && err.userFacing ? err : userError(message);
    } finally {
      this.tradeState.busy = false;
      this.tradeState.progress = null;
      this._changed();
    }
  }

  forgetGuide() {
    this.guide = null;
    this.guideSource = null;
    this.guideList = [];
    this.guideAt = 0;
    this._nextMade = null;
    this.switchPrices = {};
    this.keep = {};
    this.tradeState.results = {};
    this._save();
    this._changed();
  }

  /**
   * Whether a slot's item is to be kept, and why. A slot is kept when the
   * guide wears a unique there, when the player wears a unique there, or when
   * the player says so. The player's word (keep, or let go) wins.
   * @returns {{name: string, baseType: string|null, source: 'guide'|'worn'|'kept', held: boolean, unique: boolean, mods: string[]}|null}
   */
  _lock(slotKey) {
    const choice = this.keep[slotKey];
    if (choice === false) return null;
    const mine = this._equipped(slotKey);
    // The guide's unique claims the slot once it is worn, or once the character is high enough to wear it.
    // Until then the slot is open to ordinary upgrades: there is a campaign to get through first.
    const level = this._level();
    const found = this.guide ? this.guide.pieces.find((p) => p.slot === slotKey && p.key) : null;
    const piece = found && (sameUnique(mine, found.item) || !found.wearAt || !Number.isFinite(level) || level >= found.wearAt) ? found : null;
    if (piece) return { name: piece.item.name, baseType: piece.item.baseType || null, source: 'guide', held: sameUnique(mine, piece.item), unique: true, mods: modTexts(piece.item, 4) };
    if (isUnique(mine)) return { name: mine.name, baseType: mine.baseType || null, source: 'worn', held: true, unique: true, mods: modTexts(mine, 4) };
    if (choice === true && mine) return { name: mine.name || mine.baseType, baseType: mine.baseType || null, source: 'kept', held: true, unique: false, mods: modTexts(mine, 4) };
    return null;
  }

  /** The player's say on a slot: true to keep its item, false to let it be replaced, null to leave it to Rook. */
  setKeep(slotKey, choice) {
    if (!SLOT_BY_KEY[slotKey]) throw userError('Unknown slot.');
    if (choice === null || choice === undefined) delete this.keep[slotKey];
    else this.keep[slotKey] = Boolean(choice);
    delete this.tradeState.results[slotKey];
    this.lastComparison = null;
    this.lastUnseen = false;
    this._save();
    this._changed();
  }

  _guideView() {
    if (!this.guide) return null;
    const progress = guideProgress(this.guide, (slot) => this._equipped(slot), this._level(), (item, slot) => this._wornScore(item, slot));
    const c = this.guide.character || {};
    // Slot by slot: what is worn against the guide's piece, with the stats that part them, heaviest first.
    const context = this._buildContext();
    for (const p of progress.pieces) {
      const theirs = this.guide.pieces.find((x) => x.slot === p.slot).item;
      const mine = this._equipped(p.slot);
      p.mine = mine ? { name: mine.name || mine.baseType, rarity: mine.rarity || 'Rare' } : null;
      p.scoreMine = this._wornScore(mine);
      p.scoreGuide = this._wornScore(theirs, p.slot);
      let gaps = [];
      if (p.status !== 'worn' || !p.key) {
        try {
          gaps = compareItems(theirs, mine, this.weights, context).headline || [];
        } catch (_) {
          gaps = [];
        }
      }
      const weight = (g) => Math.abs(g.diff) * (this.weights[g.key] || 0.01);
      p.gaps = gaps.slice().sort((a, b) => weight(b) - weight(a)).slice(0, 5).map((g) => ({ label: g.label, unit: g.unit || '', mine: g.from, guide: g.to, diff: g.diff }));
      p.behind = p.scoreGuide !== null ? Math.round((p.scoreGuide - (p.scoreMine || 0)) * 10) / 10 : null;
    }
    const order = progress.pieces.slice().sort((a, b) => (b.behind || 0) - (a.behind || 0));
    return {
      mine: this.build ? [this.build.character.ascendancy || this.build.character.className || 'Your build', this._level() ? `level ${this._level()}` : null].filter(Boolean).join(', ') : null,
      // Both sides under the penalty the character has met: a guide saved for the endgame is not marked down for it.
      totals: this.build ? compareTotals(this._buildStats(), this._asShown(this.guide.stats, this.guide.config)) : [],
      // The guide's Resistances were moved to the penalty the character has met: the table says so.
      resistsRebased: Boolean(this.build && this._penalty() && !this._penalty().unknown && this._penaltyOf(this.guide.config) !== null && this._penaltyOf(this.guide.config) !== this._penalty().game),
      // One side's penalty setting was never kept (a build or guide taken by an older Rook): the two columns may not be on the same footing.
      resistsUnknown: Boolean(this.build && this._penalty() && (this._penalty().unknown || this._penaltyOf(this.guide.config) === null)),
      bySlot: order,
      title: [c.ascendancy || c.className || 'A build', c.level ? `level ${c.level}` : null].filter(Boolean).join(', '),
      // The plan: the build that takes over next, and whether there is one to go back to.
      switch: this._switchView(),
      earlier: this.guideAt > 0,
      // taken before a release that leaves saved builds out of date (data/game-version.json)
      outdated: outdatedText(outdatedBy(this.data.gameVersion, (this.guideList[this.guideAt] || {}).at, this.now()), 'guide', 'taken'),
      canAddNext: this.guideAt + 1 < MAX_GUIDES,
      source: this.guideSource,
      level: this._level(),
      total: progress.pieces.length,
      done: progress.done,
      next: progress.next,
      stages: progress.stages,
      keys: progress.pieces.filter((p) => p.key),
    };
  }

  /** The voluntary donation link, if the person sharing Rook has set one. */
  _support() {
    const s = this.data.support || {};
    const url = typeof s.donateUrl === 'string' && /^https:\/\/[^\s]+$/.test(s.donateUrl.trim()) && s.donateUrl.length <= 300 ? s.donateUrl.trim() : null;
    return { donateUrl: url, donateLabel: typeof s.donateLabel === 'string' && s.donateLabel.trim() ? s.donateLabel.trim().slice(0, 40) : 'Support Rook', hasContact: Boolean(this._contact()) };
  }


  _characterKey() {
    const c = this.tracker.character;
    return c && c.name ? c.name : '_';
  }

  _done() {
    return this.rewardsDone[this._characterKey()] || [];
  }

  _level() {
    const c = this.tracker.character;
    if (c && Number.isFinite(c.level)) return c.level;
    return this.build && this.build.character ? this.build.character.level : null;
  }

  _equipped(slotKey) {
    return this.overrides[slotKey] || (this.build && this.build.equipped ? this.build.equipped[slotKey] : null) || null;
  }

  _equippedMap() {
    const map = {};
    for (const slot of GEAR_SLOTS) map[slot.key] = this._equipped(slot.key);
    return map;
  }

  _hasGear() {
    return GEAR_SLOTS.some((s) => this._equipped(s.key));
  }

  _buildContext() {
    // A bow like Widowhail makes the worn quiver stronger: comparisons in either hand need both.
    const offHand = this._equipped('weapon2');
    return {
      stats: this._buildStats(),
      level: this._level(),
      capResists: this.settings.capResists !== false,
      needs: this._needs(),
      // What an upgrade brings beyond its score, and where uniques stand beside one that brings something.
      fit: { data: this.data.fit || null, signature: this._signature(), weights: this.weights },
      uniquesAfterFit: true, // always: a unique is never ranked above an upgrade that brings utility, tech or synergy (src/core/fit.js)
      quiver: offHand && offHand.itemClass === 'Quivers' ? offHand : null,
      bowBoost: quiverBoost(this._equipped('weapon1')),
    };
  }

  /** The build's main skill as Path of Building names it, with its tags from the gem list; null when it names none Rook knows. */
  _mainSkill() {
    if (this.build && !this.build.typed) return mainSkillOf(this.build.mainSkill, this.data.gems);
    // No Path of Building: the build followed in game names the skills, and Rook takes the likeliest for the main one.
    const main = this._planMain();
    const skill = main ? mainSkillOf({ name: main.name }, this.data.gems) : null;
    return skill ? { ...skill, from: 'plan', style: main.style } : null;
  }

  /** Whether the build followed in game (a plan) is what Rook goes by for skills and passives: only without Path of Building. */
  _planLeads() {
    return Boolean(this.plan && (!this.build || this.build.typed));
  }

  /** The plan's main skill and how it deals damage, while the plan leads; else null. */
  _planMain() {
    return this._planLeads() ? planMain(this.plan, this.data.gems, this._level()) : null;
  }

  /** The build's own damage stats: the ones its way of dealing damage gives weight to, that the player has not put to nothing. */
  _signature() {
    const style = this.style && this.data.presets.styles[this.style];
    return style ? Object.keys(style.weights).filter((key) => !key.startsWith('@') && this.weights[key] > 0) : [];
  }

  /**
   * What the character has a target for, and how far under it stands: the checklist's Resistance and
   * Life for where it is, attributes its gear and gems require, movement speed on boots. Null when the
   * player has switched this off or there is no build to read totals from.
   */
  _needs(weights) {
    if (this.settings.needsFirst === false || !this.build) return null;
    const stage = this.data.checklist ? this._stage().id : null;
    let targets = stage && this.data.checklist.targets ? this.data.checklist.targets[stage] || null : null;
    // A build whose Resistance penalty cannot be told (imported by an older Rook) has totals Rook does not
    // vouch for: no Resistance gap is claimed from them.
    const penalty = this._penalty();
    if (targets && penalty && penalty.unknown) targets = { ...targets, resist: null };
    // Chaos Resistance is asked for only from the part of the campaign the check-up names.
    const chaos = this.data.checklist && this.data.checklist.checkup && this.data.checklist.checkup.chaos;
    if (targets && chaos && stage in chaos) targets = { ...targets, chaos: chaos[stage] };
    // What keeps killing the player is leaned on: that Resistance up to its maximum, or more Life than the act asks.
    const kind = this.killer ? this._killerKind(this.killer.kind) : null;
    const cap = this._killerCap();
    let focus = null;
    if (kind && targets) {
      if (kind.focus === 'ChaosResist') { if (!(Number(this._buildStats().Life) === 1)) targets = { ...targets, chaos: cap }; }
      else if (kind.focus === 'Life') { if (kind.id === 'physical' && Number.isFinite(Number(targets.life))) targets = { ...targets, life: Math.round(Number(targets.life) * this._killerLifeBoost()) }; }
      else if (kind.focus === 'ChaosResist') { /* set above */ }
      else focus = { stat: kind.focus, target: cap };
    }
    const boots = this._equipped('boots');
    // Boots kept as a key piece of the build are not called slow (the checklist does the same).
    const lock = this._lock('boots');
    const list = needsFor({
      stats: this._buildStats(),
      targets,
      weights: weights || this.weights,
      config: this.data.needs,
      focus,
      // Boots Rook has not been shown (typed numbers) are not counted as having no speed.
      bootsSpeed: (lock && lock.held) || (!boots && this.build && this.build.typed) ? null : boots ? sumStat(boots, MOVE_KEY) : 0,
    });
    return list.length ? list : null;
  }

  /** The Resistances counted as needs just now, for the weights: one that scoring counts extra is not weighted up too. */
  _shortResists() {
    return (this._needs(this.data.presets.base) || []).filter((n) => n.short > 0 && n.unit === '%' && /resistance$/.test(n.key)).map((n) => n.key);
  }

  /** The gaps as a slot sees them: how far under each target the character would be with the slot empty. */
  _gaps(equipped, itemClass) {
    const room = needRoom(this._needs(), equipped, itemClass);
    return room ? Object.entries(room).filter(([, n]) => n.short > 0).map(([key, n]) => ({ key, short: n.short, extra: n.extra })) : [];
  }

  /** How much of each Resistance still counts in a slot, or null when that is switched off or not known. */
  _room(equipped) {
    return this.settings.capResists !== false ? resistRoom(this._buildStats(), equipped) : null;
  }

  /**
   * The weights to search the trade site with. A Resistance that is at its
   * maximum even without the worn item is left out: the site cannot know
   * about the maximum, and would rank listings by a stat that buys nothing.
   */
  _searchWeights(equipped, itemClass) {
    const room = this._room(equipped);
    const gaps = this._gaps(equipped, itemClass);
    if (!room && !gaps.length) return this.weights;
    const out = { ...this.weights };
    for (const [key, left] of Object.entries(room || {})) if (left <= 0 && out[key] > 0) out[key] = 0;
    // A stat the character is short of is asked for at what a point of it is worth while the gap is open.
    // (The site cannot know where the gap ends; Rook scores what comes back with that in mind.)
    for (const gap of gaps) if (out[gap.key] > 0) out[gap.key] = round(out[gap.key] + gap.extra, 2);
    return out;
  }

  _budget() {
    const b = this.settings.budget || {};
    const amount = Number(b.amount);
    if (!Number.isFinite(amount) || amount <= 0) return null;
    return { amount, currency: BUDGET_CURRENCIES.includes(b.currency) ? b.currency : 'exalted' };
  }

  _links() {
    return Array.isArray(this.data.presets.links) ? this.data.presets.links : [];
  }

  /** Weights saved by an older version may lack stats added since. */
  _fillWeightDefaults() {
    for (const key of ['@openPrefix', '@openSuffix']) {
      if (!(key in this.weights)) this.weights[key] = 0;
    }
  }

  _resetWeights(style, save = true) {
    const equipped = this._equippedMap();
    const main = this._mainSkill();
    const pseudoBuild = { equipped: Object.fromEntries(Object.entries(equipped).filter(([, v]) => v)), stats: this._buildStats(), mainSkill: main };
    // Asked for a style, that is the one. Else the build followed in game says how it deals damage, where it leads.
    const planStyle = !style && main && main.from === 'plan' && this.data.presets.styles[main.style] ? main.style : null;
    if (planStyle) style = planStyle;
    const suggestion = suggestWeights(this.data.presets, pseudoBuild, { ...(style ? { style } : {}), capAware: this.settings.capResists !== false, short: this._shortResists(), focus: this.killer && this._killerKind(this.killer.kind) ? this._killerKind(this.killer.kind).focus : null });
    // How the build scales when it is not the obvious way (a gem, passive or item that makes one stat count
    // as another): applied on top of the suggestion, and said, as a judgement.
    const scaled = this._signals(suggestion.weights, suggestion.style);
    this.weights = scaled.weights;
    this.style = suggestion.style;
    this.weightNotes = [
      ...(planStyle ? [`Rook takes ${main.name} for the main skill of the build you follow in game (the damage skill with the most supports): a judgement. If that is wrong, pick how you deal damage yourself.`] : []),
      ...suggestion.notes,
      ...scaled.signals.map((sig) => `${sig.say} A judgement: Rook cannot size it.`),
      ...scaled.held.map((sig) => sig.say),
    ];
    this.weightsFromGuide = false;
    this._fillWeightDefaults();
    // A group stays linked only while its stats share one weight. The
    // suggestions weight a Resistance up on its own when the build is short
    // of it, and that must not be flattened by the link.
    this.unlinked = {};
    for (const group of this._links()) {
      const values = group.keys.filter((k) => k in this.weights).map((k) => this.weights[k]);
      if (values.some((v) => v !== values[0])) this.unlinked[group.id] = true;
    }
    if (save) this._save();
  }

  /**
   * An item's score as the gear checker counts it, with what it is made of. A worn item is scored where it
   * sits; one that is not worn (a guide's piece) is scored as the slot named sees it, like a listing: how
   * much of a maximum is left, and how far under a target the character is, are the slot's with its own item off.
   */
  _wornParts(item, slotKey) {
    if (!item) return null;
    const ctx = this._buildContext();
    const weapon = item.local === 'weapon';
    const inSlot = slotKey ? this._equipped(slotKey) : item;
    return scoreItem(item, this.weights, {
      useDefences: hasDefences(item),
      useDps: hasDps(item),
      room: this._room(inSlot),
      needs: needRoom(this._needs(), inSlot, item.itemClass),
      quiver: weapon ? ctx.quiver : null,
      bowBoost: item.itemClass === 'Quivers' ? ctx.bowBoost : 0,
    });
  }

  /** The item's score as the gear checker counts it, or null for an empty slot. */
  _wornScore(item, slotKey) {
    const scored = this._wornParts(item, slotKey);
    return scored ? scored.total : null;
  }

  // ---------------------------------------------------- weights: undo, sets

  _weightSnapshot() {
    return { weights: { ...this.weights }, unlinked: { ...this.unlinked }, style: this.style, weightNotes: this.weightNotes, custom: this.weightsCustom };
  }

  /** Remember the weights as they are, so the change about to be made can be undone. */
  _rememberWeights() {
    this.weightHistory.push(this._weightSnapshot());
    if (this.weightHistory.length > MAX_UNDO) this.weightHistory.shift();
  }

  /** Take back the last change to the weights. */
  undoWeights() {
    const last = this.weightHistory.pop();
    if (!last) throw userError('Nothing to undo.');
    this.weights = last.weights;
    this.unlinked = last.unlinked;
    this.style = last.style;
    this.weightNotes = last.weightNotes;
    this.weightsCustom = last.custom;
    this._rerankDeals();
    this._save();
    this._changed();
  }

  /** What a build's weights are filed under: its saved file, or else what kind of character it is. */
  _weightSetKey(build, source) {
    if (source && source.kind === 'file' && source.path) return `file:${source.path}`;
    const c = build && build.character;
    if (source && source.kind === 'sample') return null;
    return c && c.className ? `code:${c.className}/${c.ascendancy || ''}` : null;
  }

  /** File the current weights under the current build, if the player set any by hand. */
  _stashWeights() {
    const key = this._weightSetKey(this.build, this.buildSource);
    if (!key || !this.weightsCustom) return;
    this.weightSets[key] = { weights: { ...this.weights }, unlinked: { ...this.unlinked }, style: this.style, at: this.now() };
    const keys = Object.keys(this.weightSets);
    if (keys.length > MAX_WEIGHT_SETS) {
      keys.sort((a, b) => this.weightSets[a].at - this.weightSets[b].at);
      for (const old of keys.slice(0, keys.length - MAX_WEIGHT_SETS)) delete this.weightSets[old];
    }
  }

  /** The weights as text, to keep somewhere safe or hand to a friend. */
  exportWeights() {
    const weights = {};
    for (const [key, w] of Object.entries(this.weights)) if (w !== 0) weights[key] = w;
    return JSON.stringify({ rook: 'weights', version: 1, style: this.style, weights, unlinked: Object.keys(this.unlinked) });
  }

  /** Take weights from text made by exportWeights(). */
  importWeights(text) {
    let data = null;
    try {
      data = JSON.parse(String(text || '').trim());
    } catch (_) {
      /* reported below */
    }
    if (!data || data.rook !== 'weights' || !data.weights || typeof data.weights !== 'object') {
      throw userError('The clipboard does not hold weights copied from Rook. Press “Copy these weights” first, on this PC or another.');
    }
    const entries = Object.entries(data.weights).filter(([key, w]) => typeof key === 'string' && key.length <= 120 && Number.isFinite(Number(w)));
    if (!entries.length || entries.length > 300) throw userError('Those weights could not be read.');
    this._rememberWeights();
    const next = {};
    for (const key of Object.keys(this.weights)) next[key] = 0; // stats on your gear stay listed, at nothing
    for (const [key, w] of entries) next[key] = Math.max(-1000, Math.min(1000, Math.round(Number(w) * 100) / 100));
    this.weights = next;
    this._fillWeightDefaults();
    if (typeof data.style === 'string' && this.data.presets.styles[data.style]) this.style = data.style;
    this.unlinked = {};
    for (const group of this._links()) {
      const values = group.keys.filter((k) => k in this.weights).map((k) => this.weights[k]);
      if (values.some((v) => v !== values[0]) || (Array.isArray(data.unlinked) && data.unlinked.includes(group.id))) this.unlinked[group.id] = true;
    }
    this.weightNotes = ['These weights were pasted in.'];
    this.weightsCustom = true;
    this._rerankDeals();
    this._save();
    this._changed();
    return { stats: entries.length };
  }

  // -------------------------------------------------------- where to start

  /** Where a build stands on Resistances, from Path of Building's totals. */
  _health() {
    const resists = resistSummary(this._buildStats());
    return resists.length ? { cap: RESIST_CAP, resists } : null;
  }

  /**
   * One suggestion for where to look first: an empty slot, else the biggest
   * upgrade a search has found, else the lowest-value piece of armour or
   * jewellery (weapons are scored on a different scale, so they are left out).
   */
  _start(wornOnly = false) {
    // An empty slot the character could fill comes before any upgrade: anything in it is a gain.
    // Once it has been searched, what was found for it stands with the other finds.
    const gap = wornOnly ? null : this._emptySlots().find((e) => e.searchable && !this.tradeState.results[e.key]);
    if (gap) return { kind: 'empty', slot: gap.key, label: gap.label };
    let best = null;
    for (const [slot, r] of Object.entries(this.tradeState.results)) {
      if (wornOnly && !this._equipped(slot)) continue;
      const deals = r.deals || [];
      const top = deals.find((d) => r.tags && r.tags[d.id] === 'Best value') || deals.find((d) => d.upgrade && d.cost !== null && !d.after);
      if (top && (!best || top.gain > best.deal.gain)) best = { slot, deal: top };
    }
    if (best) {
      const d = best.deal;
      return { kind: 'found', slot: best.slot, label: SLOT_BY_KEY[best.slot].label, gain: d.gain, gainPct: d.gainPct, priceText: d.priceText };
    }
    let lowest = null;
    let count = 0;
    for (const slot of GEAR_SLOTS) {
      const item = this._equipped(slot.key);
      if (!item || slot.families.includes('weapon') || slot.families.includes('offhand')) continue;
      count += 1;
      const score = this._wornScore(item);
      if (!lowest || score < lowest.score) lowest = { slot: slot.key, label: slot.label, score };
    }
    return lowest && count >= 3 ? { kind: 'lowest', ...lowest } : null;
  }

  // ------------------------------------------------------ rates and budgets

  /** The dated reading of exchange rates that ships with the app, and how far to trust it today. */
  _snapshot() {
    const snap = this.data.rates;
    if (!snap || !snap.rates) return null;
    const at = Date.parse(snap.asOf);
    const days = Number.isFinite(at) ? Math.max(0, Math.floor((this.now() - at) / DAY)) : null;
    return {
      asOf: snap.asOf,
      league: snap.league || null,
      rates: { divine: Number(snap.rates.divine) || null, chaos: Number(snap.rates.chaos) || null },
      days,
      // Rates start again with every league and drift every day.
      otherLeague: Boolean(snap.league && this.settings.league && snap.league !== this.settings.league),
      old: days !== null && days > 21,
    };
  }

  /**
   * The exchange rates in force: the player's own where they set one, and otherwise Rook's published prices
   * (poe.ninja's figures) for the chosen league, for every currency the trade site prices in. Never another league's.
   */
  _rates() {
    const key = `${this.settings.league}|${this.publishedPrices && this.publishedPrices.made}|${JSON.stringify(this.settings.rates || {})}`;
    if (this._ratesMemo && this._ratesMemo.key === key) return this._ratesMemo;
    const used = {};
    const from = {};
    let made = null;
    for (const [id, names] of Object.entries(CURRENCY_NAMES)) {
      if (id === 'exalted') continue;
      const found = worthOf(this.publishedPrices, this.settings.league, names[0], NaN);
      if (found && found.each > 0) { used[id] = found.each; from[id] = 'published'; made = found.made; }
    }
    for (const [id, value] of Object.entries(this.settings.rates || {})) {
      const n = Number(value);
      if (Number.isFinite(n) && n > 0) { used[id] = n; from[id] = 'yours'; }
    }
    this._ratesMemo = { key, used, from, made, league: this.settings.league };
    return this._ratesMemo;
  }

  /** Take the shipped snapshot as the exchange rates. The player asked for it; they can change the numbers after. */
  useRateSnapshot() {
    const snap = this._snapshot();
    if (!snap) throw userError('This copy of Rook has no rate snapshot.');
    return this.setSettings({ rates: snap.rates });
  }

  _planBudget() {
    const b = this.settings.planBudget || {};
    const amount = Number(b.amount);
    if (!Number.isFinite(amount) || amount <= 0) return null;
    return { amount, currency: BUDGET_CURRENCIES.includes(b.currency) ? b.currency : 'exalted' };
  }

  /** The best set of purchases, one for each slot at most, for what there is to spend in all. */
  _plan(dealsBySlot) {
    const budget = this._planBudget();
    if (!budget || !Object.keys(dealsBySlot).length) return null;
    // Worked out once for each state of the listings, not on every redraw.
    const key = JSON.stringify([
      budget,
      this._rates().used,
      this.settings.capResists !== false,
      this._needs(),
      Object.entries(this.tradeState.results).map(([slot, r]) => [slot, r.at, r.rev || 0, (r.deals || []).length]),
    ]);
    if (this._planMemo && this._planMemo.key === key) return this._planMemo.plan;
    const plan = this._planFor(budget, dealsBySlot);
    this._planMemo = { key, plan };
    return plan;
  }

  _planFor(budget, dealsBySlot) {
    const inBase = priceInBase(budget, this._rates().used);
    if (inBase === null) return { budget, needsRate: budget.currency, picks: [], spent: 0, gain: 0, notes: [] };
    // The pieces are valued together: a Resistance has one maximum and a gap closes once, however many
    // pieces bring it. Each stat with a maximum or a target is counted against the character's own total.
    const stats = this._buildStats();
    const pools = {};
    if (this.settings.capResists !== false) {
      for (const el of CAPPED) {
        if (!Number.isFinite(stats[el.stat]) || !(this.weights[el.key] > 0)) continue;
        const over = Number.isFinite(stats[`${el.stat}OverCap`]) ? stats[`${el.stat}OverCap`] : 0;
        pools[el.key] = { label: `${el.label} Resistance`, unit: '%', total: stats[el.stat] + over, cap: RESIST_CAP, target: null, weight: this.weights[el.key], extra: 0 };
      }
    }
    const only = {}; // a need judged on one class of item is a shared total for that class alone
    for (const n of this._needs() || []) {
      pools[n.key] = { ...(pools[n.key] || { label: n.label, unit: n.unit, total: n.total, cap: Infinity, weight: this.weights[n.key] }), target: n.target, extra: n.extra };
      if (n.only) only[n.key] = n.only;
    }
    const context = this._buildContext();
    // A unique listed after the upgrades that fit the build is not bought over them by the plan either.
    const choosable = {};
    for (const [slot, deals] of Object.entries(dealsBySlot)) choosable[slot] = deals.filter((d) => !d.after);
    const plan = planJoint(choosable, inBase, {
      pools,
      split: (slot, deal) => splitGain(deal.listing.item, this._equipped(slot), this.weights, context, Object.keys(pools).filter((key) => !only[key] || only[key] === deal.listing.item.itemClass)),
    });
    // Listed in the order the slots sit in the Inventory, like a shopping list.
    const order = (slot) => GEAR_SLOTS.findIndex((s) => s.key === slot);
    const picks = plan.picks.slice().sort((a, b) => order(a.slot) - order(b.slot)).map(({ slot, deal }) => ({
      slot,
      label: SLOT_BY_KEY[slot] ? SLOT_BY_KEY[slot].label : slot,
      id: deal.id,
      name: describeItem(deal.listing.item).replace(/ \([^)]*\)$/, ''),
      rarity: deal.listing.item.rarity,
      gain: deal.gain,
      gainPct: deal.gainPct,
      cost: deal.cost,
      priceText: deal.priceText,
    }));
    // Where the set leaves each stat the character has a target for, said in a sentence apiece.
    const notes = [];
    // A Resistance adds up exactly. Life and attributes are the build file's total with the pieces' own numbers
    // put on or taken off, which leaves out what the passive tree does with them: "about".
    const say = (n, unit) => `${unit === '%' ? '' : 'about '}${Math.round(n)}${unit}`;
    const want = (t) => `${Math.round(t.target)}${t.unit}`;
    for (const t of plan.totals) {
      if (t.target === null || t.from === t.to) continue;
      const reached = Math.round(t.to) === Math.round(t.target) ? `: the ${want(t)} you want here.` : `, past the ${want(t)} you want here.`;
      if (t.from < t.target && t.to >= t.target) notes.push(`Together these take your ${t.label} from ${say(t.from, t.unit)} to ${say(t.to, t.unit)}${reached}`);
      else if (t.to < t.target && t.to > t.from) notes.push(`Together these take your ${t.label} from ${say(t.from, t.unit)} to ${say(t.to, t.unit)}. You want ${want(t)} here.`);
      else if (t.to < t.target && t.to < t.from) notes.push(`These leave your ${t.label} at ${say(t.to, t.unit)}, down from ${say(t.from, t.unit)}. You want ${want(t)} here.`);
    }
    return { budget, inBase: round(inBase, 2), spent: plan.spent, left: round(inBase - plan.spent, 2), gain: plan.gain, picks, notes, totals: plan.totals };
  }

  // ------------------------------------------------------------------- state

  getState() {
    const area = this.tracker.area;
    const character = this.tracker.character;
    const done = new Set(this._done());
    const zone = area ? this.levelGuide.zone(area.code, area.name) : null;
    const level = this._level();
    const tiers = defaultTiers(this._rates().used);
    const results = this._publicResults();
    const dealsBySlot = {};
    for (const [slot, r] of Object.entries(this.tradeState.results)) if (r.deals) dealsBySlot[slot] = r.deals;
    const suggestion = this.coach.active ? null : suggestRecipe(this.data.recipes.recipes, this.lastItem);

    const first = coachVerdict(this.lastItem, { recipes: this.data.recipes.recipes, weights: this.weights, comparison: this.lastComparison, slotLabel: this.lastSlot ? SLOT_BY_KEY[this.lastSlot].label : null, level });
    const craftCost = this._craftCost(first);
    const plan = this._craftPlan();
    // Craft or buy weighs the whole plan against the cheapest better item for sale.
    const planCost = plan && plan.total && plan.steps.length
      ? { next: { name: plan.steps[0].orb, each: plan.steps[0].each }, finish: { total: plan.total.sum, unpriced: plan.total.unpriced, orbs: plan.steps.map((st) => ({ name: st.orb, count: st.count })) } }
      : null;
    return {
      version: this.version,
      settings: this.settings,
      // 'town' (a town or hideout), 'field' (anywhere else), or 'unknown' while the log has not said
      where: area ? (area.town ? 'town' : 'field') : 'unknown',
      looks: this._looks(),
      // Game words explained on hover: the word, its other spellings, one plain sentence.
      glossary: this.data.glossary && Array.isArray(this.data.glossary.terms) ? this.data.glossary.terms : [],
      presets: this._presets().map((x) => ({ id: x.id, name: x.name, for: x.for || '', blurb: x.blurb || '' })),
      guide: this._guideView(),
      // The build followed in the game's own Build Planner: a plan, worded as "the build you follow", never as the character.
      plan: this._planView(),
      support: this._support(),
      log: { ...this.log, area, character, deaths: this.tracker.deaths },
      clip: { ...this.clip },
      build: this.build
        ? {
            game: this.build.game,
            character: this.build.character,
            stats: this._buildStats(), // Resistances as the game shows them now
            // The skill the damage weights are fitted to; `named` is what the file says even when Rook does not know the gem.
            mainSkill: (() => { const s = this._mainSkill(); const named = this.build.mainSkill && this.build.mainSkill.name ? this.build.mainSkill.name : null; return named ? { name: named, known: Boolean(s), type: s ? s.type : null } : null; })(),
            penalty: this._penalty(),
            warnings: this.build.warnings,
            importedAt: this.build.importedAt || null,
            typed: this.build.typed || null, // typed in from the character sheet: when
            // How the build scales, where it is not the obvious way: one sentence each, naming what does it.
            // `applied`: whether the weights in use already carry them (hand-set weights and a guide's are left as they are, and the page says so).
            signals: (() => { const found = this._signals(this.weights); return { list: found.signals, unread: found.unread, applied: Object.keys(found.weights).every((key) => found.weights[key] === this.weights[key]) }; })(),
            source: this.buildSource,
            health: this._health(),
          }
        : null,
      start: this._start(),
      // The one next thing, for Rook's card: what to do now, why, and where.
      whatNow: this._whatNow(),
      dataStale: this._dataStale(),
      update: this.update || null,
      stageOffer: this._pendingOffer(),
      // What keeps killing the player: the kinds to pick from, and what Rook says about the one picked.
      killer: this._killerView(),
      level: this._level(),
      levelling: Number.isFinite(this._level()) && this._level() <= LEVELLING_UNTIL,
      checklist: this._checklist(),
      // What counts extra just now because the character is short of it (needs before wants).
      needs: (this._needs() || []).filter((n) => n.short > 0).map((n) => ({ key: n.key, label: n.label, unit: n.unit, have: Math.round(n.have), target: Math.round(n.target) })),
      vendor: this._vendor(),
      pendingBuild: this.pendingBuild ? { at: this.pendingBuild.at, who: this.pendingBuild.who } : null,
      slots: GEAR_SLOTS.map((s) => {
        const item = this._equipped(s.key);
        const result = results[s.key];
        const nextGuide = this._nextGuide();
        const best = result ? result.points.find((p) => result.tags[p.id] === 'Best value') || result.points.find((p) => p.upgrade) || null : null;
        const scored = this._wornParts(item);
        return {
          key: s.key,
          label: s.label,
          families: s.families,
          item: summariseItem(item, this.weights, this.style),
          score: scored ? scored.total : null,
          // where that value comes from, biggest share first
          parts: scored ? scored.parts.slice(0, 8).map((p) => ({ label: p.label, value: p.value, of: p.of === undefined ? null : p.of, weight: p.weight, points: p.points })) : [],
          source: this.overrides[s.key] ? 'copied in game' : item ? 'Path of Building' : null,
          // what the author of the build followed in game wrote for this slot: one plain line, theirs, not Rook's
          planNote: planNote(this.plan, s.key, level),
          // kept: its item is not offered up for an upgrade (see _lock); choice is the player's own say, if any
          kept: (() => { const lock = this._lock(s.key); return lock ? { name: lock.name, source: lock.source, held: lock.held, unique: lock.unique } : null; })(),
          choice: s.key in this.keep ? this.keep[s.key] : null,
          // what this item is worth once the next build takes over, when there is a next build
          carry: carryText(carryOver(nextGuide, s.key, item, (slot) => this._equipped(slot))),
          category: this._categoryFor(s.key),
          // a slot the character cannot use (both hands on the weapon), or one the player said they do not use
          unused: (() => { const use = this._slotUse(s.key); return use.unused ? { reason: use.reason, said: use.said } : null; })(),
          useSaid: s.key in this.slotUse ? this.slotUse[s.key] : null,
          searched: Boolean(result && !result.error),
          best: best ? { gainPct: best.gainPct, gain: best.gain, priceText: best.priceText } : null,
        };
      }),
      categories: allCategories(),
      weights: this.weights,
      weightRows: this._weightRows(),
      links: this._links().map((g) => ({ id: g.id, label: g.label, keys: g.keys.filter((k) => k in this.weights), linked: !this.unlinked[g.id] })).filter((g) => g.keys.length > 1),
      style: this.style,
      styles: Object.entries(this.data.presets.styles).map(([id, s]) => ({ id, label: s.label, short: s.short || s.label })),
      weightNotes: this.weightNotes,
      weightsCustom: this.weightsCustom,
      canUndoWeights: this.weightHistory.length > 0,
      lastPrice: this.lastPrice,
      // "Read what I'm wearing": whether it is on, and which slots it has filled so far.
      sweep: this._sweepView(),
      lastItem: summariseItem(this.lastItem, this.weights, this.style),
      lastComparison: this.lastComparison,
      // What to do with the item last copied: wear it, keep it, price it first, or get rid of it (src/core/keep-sell.js).
      lastWhat: this._whatToDo(),
      lastSlot: this.lastSlot,
      coach: {
        active: this.coach.active,
        recipeId: this.coach.recipeId,
        advice: this.coach.advice,
        item: summariseItem(this.coach.item, this.weights),
        suggested: suggestion,
        // The coach's own reading of the item last copied, before any recipe is picked.
        first,
        // What the craft has cost and would cost, and whether buying is cheaper.
        cost: craftCost,
        // The plan for the item last copied, and what to craft next (0.19.0).
        plan,
        next: this._nextCraft(),
        // Spent so far on the item, when Rook has followed it from one copy to the next.
        spent: craftCost && craftCost.spent ? craftCost.spent : null,
        prices: this._priceList(),
        // A recipe started by hand keeps its own sums; otherwise the plan's, when the coach would go on at all.
        // No plan for the item (a plain copy, say) means no sum to weigh either: the older reading counts lines.
        market: this._craftOrBuy(!this.coach.active && plan && plan.kind === 'cannot' ? null : this.coach.active || !craftCost || !(craftCost.next || craftCost.finish) ? craftCost : planCost || craftCost),
        priceProblems: this.priceProblems,
      },
      leveling: {
        asOf: this.data.leveling.asOf,
        zone: zone ? { code: zone.code, name: zone.name, rewards: (zone.rewards || []).map((r) => ({ ...r, done: done.has(r.id) })) } : null,
        rewards: this.levelGuide.allRewards().map((r) => ({ id: r.id, what: r.what, reward: r.reward, zone: r.zone, done: done.has(r.id) })),
        passed: this._passed(),
        flask: Number.isFinite(level) ? this.levelGuide.flaskAdvice(level) : null,
        gap: area && !area.town ? LevelingGuide.levelGap(character ? character.level : null, area.level) : { state: 'unknown', diff: 0 },
        level,
      },
      trade: {
        leagues: this.tradeState.leagues,
        busy: this.tradeState.busy,
        progress: this.tradeState.progress,
        error: this.tradeState.error,
        statsSource: this.tradeState.statsSource,
        statsAt: this.statsCache && this.statsCache.at ? this.statsCache.at : null,
        // false once the trade site's own list no longer has the chosen league (a league has ended)
        leagueKnown: !this.tradeState.leagues.length || this.tradeState.leagues.some((l) => l.id === this.settings.league),
        results,
        available: Boolean(this.trade),
        auth: { signedIn: this.auth.signedIn, mode: this._searchMode() },
        statusOptions: TRADE_STATUS,
        currencies: BUDGET_CURRENCIES.map((id) => ({ id, one: currencyName(id, 1), many: currencyName(id, 2) })),
        budget: this._budget(),
        planBudget: this._planBudget(),
        plan: this._plan(dealsBySlot),
        snapshot: this._snapshot(),
        rates: (({ used, from, made, league }) => ({ used, from, made, league }))(this._rates()),
        tiers,
        matrix: Object.keys(dealsBySlot).length ? buildMatrix(dealsBySlot, tiers) : null,
      },
    };
  }

  /** Every weighted stat with the name the game gives it, heaviest first. */
  _weightRows() {
    const groupOf = new Map();
    for (const g of this._links()) for (const k of g.keys) groupOf.set(k, g.id);
    return Object.entries(this.weights)
      .map(([key, weight]) => ({ key, label: labelForKey(key), weight, link: groupOf.get(key) || null, total: key.startsWith('@') }))
      .sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight) || a.label.localeCompare(b.label));
  }

  /** Search results trimmed to what the windows draw (full listings stay here). */
  _publicResults() {
    const out = {};
    for (const [slot, r] of Object.entries(this.tradeState.results)) {
      const deals = r.deals || [];
      out[slot] = {
        at: r.at,
        mode: r.mode || 'weighted',
        partial: Boolean(r.partial),
        url: r.url || null,
        total: r.total || 0,
        fetched: (r.listings || []).length,
        error: r.error || null,
        note: r.note || null,
        unresolved: (r.unresolved || []).map((key) => labelForKey(key)),
        dropped: r.dropped || 0,
        current: r.current === undefined ? null : r.current,
        tags: r.tags || {},
        unpriced: deals.filter((d) => d.cost === null).length,
        upgrades: deals.filter((d) => d.upgrade).length,
        points: deals.slice(0, MAX_POINTS).map((d) => ({
          id: d.id,
          score: r.current === null || r.current === undefined ? d.score : round(r.current + d.gain, 1),
          gain: d.gain,
          gainPct: d.gainPct,
          cost: d.cost,
          value: d.value,
          upgrade: d.upgrade,
          frontier: d.frontier,
          priceText: d.priceText,
          warnings: d.warnings,
          // What it would switch off (so it is not offered as an upgrade), and what it does to survival.
          gates: d.gates || [],
          survival: this._survival(d.headline, d.listing.item, this._equipped(slot)),
          notes: d.notes || [],
          headline: d.headline,
          seller: d.listing.seller,
          online: d.listing.online,
          instantBuyout: d.listing.instantBuyout,
          whisper: Boolean(d.listing.whisper),
          unique: d.listing.item.rarity === 'Unique',
          fits: d.fits || [],
          after: Boolean(d.after),
          indexed: d.listing.indexed,
          item: summariseItem(d.listing.item, this.weights, this.style),
        })),
      };
    }
    return out;
  }

  // ---------------------------------------------------------------- settings

  setSettings(patch) {
    const p = patch || {};
    const next = { ...this.settings, ...p };
    if (p.rates) next.rates = { ...this.settings.rates, ...cleanRates(p.rates) };
    if (p.hotkeys) next.hotkeys = { ...this.settings.hotkeys, ...p.hotkeys };
    if (p.perch) next.perch = { ...this.settings.perch, ...p.perch };
    if (p.budget) next.budget = cleanBudget({ ...this.settings.budget, ...p.budget });
    if (p.planBudget) next.planBudget = cleanBudget({ ...this.settings.planBudget, ...p.planBudget });
    if (p.show) {
      next.show = { ...this.settings.show };
      for (const key of SHOW_KEYS) if (typeof p.show[key] === 'boolean') next.show[key] = p.show[key];
    }
    if ('look' in p && !this._looks().some((l) => l.id === p.look)) next.look = this.settings.look;
    if ('alerts' in p && !ALERTS.includes(p.alerts)) next.alerts = this.settings.alerts;
    if ('signals' in p && !SIGNALS.includes(p.signals)) next.signals = this.settings.signals;
    if ('clipboardMode' in p && !CLIPBOARD_MODES.includes(p.clipboardMode)) next.clipboardMode = this.settings.clipboardMode;
    if ('vendorSaved' in p) next.vendorSaved = cleanVendorSaved(p.vendorSaved, this._vendorLimit());
    // A price set to nothing goes back to the shipped one.
    if ('setupMarks' in p) next.setupMarks = cleanSetupMarks(p.setupMarks) || this.settings.setupMarks;
    if ('setupDone' in p) next.setupDone = p.setupDone === true;
    // Anything else is refused and the setting stands.
    if ('uiScale' in p) next.uiScale = cleanScale(p.uiScale) || this.settings.uiScale;
    if ('frame' in p && !FRAMES.includes(p.frame)) next.frame = this.settings.frame;
    for (const gone of GONE_SETTINGS) delete next[gone];
    for (const gone of GONE_HOTKEYS) delete next.hotkeys[gone];
    for (const key of ['updates', 'startWithWindows']) if (key in p && typeof p[key] !== 'boolean') next[key] = this.settings[key];
    if ('skipVersion' in p && !(p.skipVersion === null || /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(String(p.skipVersion)))) next.skipVersion = this.settings.skipVersion;
    if ('opacity' in p) next.opacity = cleanOpacity(p.opacity) || this.settings.opacity;
    if ('tint' in p) next.tint = cleanTint(p.tint);
    if ('windowBox' in p) next.windowBox = cleanBox(p.windowBox);
    // Sent to an edge again, the window gives up the place it was dragged to.
    if ('dock' in p && !('windowBox' in p)) next.windowBox = null;
    if ('presence' in p && !['call', 'always'].includes(p.presence)) next.presence = this.settings.presence;
    if ('contrast' in p && !CONTRASTS.includes(p.contrast)) next.contrast = this.settings.contrast;
    if ('orbPrices' in p) next.orbPrices = cleanOrbPrices({ ...this.settings.orbPrices, ...(p.orbPrices && typeof p.orbPrices === 'object' && !Array.isArray(p.orbPrices) ? p.orbPrices : {}) }, this.data.orbPrices);
    // A setting a preset governs, changed by hand: the player is on their own set-up now.
    next.preset = this.settings.preset;
    if (!p._preset && ('alerts' in p || 'tidy' in p || 'chattiness' in p || p.show)) next.preset = this._presetFor(next);
    delete next._preset;
    // Only a true or a false moves the switch for what the character is short of.
    if ('needsFirst' in p && typeof p.needsFirst !== 'boolean') next.needsFirst = this.settings.needsFirst !== false;
    const capChanged = ('capResists' in p && Boolean(p.capResists) !== (this.settings.capResists !== false)) || next.needsFirst !== (this.settings.needsFirst !== false);
    const leagueChanged = next.league !== this.settings.league;
    this.settings = next;
    if (leagueChanged) this._applyPrices();
    this.brain.setSettings(this.settings);
    if (capChanged) {
      // The suggestions lean on this too; weights set by hand are left alone.
      if (!this.weightsCustom) {
        if (this.guide && this.weightsFromGuide) this._guideWeights(false);
        else this._resetWeights(this.style, false);
      }
      this._rerankDeals();
    }
    if (p.rates) this._rerankDeals();
    this._save();
    this._changed();
    return this.settings;
  }

  // ----------------------------------------------------- presets and looks

  _presets() {
    const list = this.data.overlayPresets && Array.isArray(this.data.overlayPresets.presets) ? this.data.overlayPresets.presets : [];
    return list.filter((x) => x && x.id && x.name && x.sets && typeof x.sets === 'object');
  }

  _looks() {
    const list = this.data.looks && Array.isArray(this.data.looks.looks) ? this.data.looks.looks : [];
    const looks = list.filter((l) => l && typeof l.id === 'string' && typeof l.name === 'string').map((l) => ({ id: l.id, name: l.name, colours: l.colours && typeof l.colours === 'object' ? l.colours : {} }));
    return looks.length ? looks : [{ id: 'raven', name: 'Raven black', colours: {} }];
  }

  /** The settings a preset has a say over, in one comparable shape. */
  _governed(settings) {
    const show = {};
    for (const x of this._presets()) for (const key of Object.keys(x.sets.show || {})) show[key] = Boolean(settings.show && settings.show[key]);
    return { alerts: settings.alerts, tidy: settings.tidy !== false, chattiness: settings.chattiness, show };
  }

  /** The preset these settings amount to, or 'custom' when the player has made a set-up of their own. */
  _presetFor(settings) {
    const governed = JSON.stringify(this._governed(settings));
    const match = this._presets().find((x) => JSON.stringify(this._governed({ ...settings, ...x.sets, show: { ...settings.show, ...(x.sets.show || {}) } })) === governed);
    return match ? match.id : 'custom';
  }

  _presetSets(id, voice) {
    const preset = this._presets().find((x) => x.id === id);
    if (!preset) return false;
    const sets = preset.sets;
    const show = { ...this.settings.show };
    for (const key of SHOW_KEYS) if (sets.show && typeof sets.show[key] === 'boolean') show[key] = sets.show[key];
    this.settings = {
      ...this.settings,
      ...(ALERTS.includes(sets.alerts) ? { alerts: sets.alerts } : {}),
      ...(typeof sets.tidy === 'boolean' ? { tidy: sets.tidy } : {}),
      // How much he says of his own accord goes with the stage: picking one puts his voice back to that stage's.
      // (Only when the player picks a stage: settings read at start-up keep the loudness they were saved with.)
      ...(voice && ['quiet', 'normal', 'chatty'].includes(sets.chattiness) ? { chattiness: sets.chattiness } : {}),
      show,
      preset: preset.id,
    };
    return true;
  }

  /**
   * The stages (docs/design.md, "Staying useful as the player improves"): Rook offers the next one, once, when he
   * has seen enough of the player's play, and never switches by himself. What "enough" is, is data.
   * @returns {{to: string, name: string, line: string}|null} the stage to offer now (not yet marked: see _stageOffered)
   */
  _stageOffer() {
    const offers = this.data.overlayPresets && Array.isArray(this.data.overlayPresets.offers) ? this.data.overlayPresets.offers : [];
    const offered = Array.isArray(this.settings.offered) ? this.settings.offered : [];
    for (const offer of offers) {
      if (!offer || offer.from !== this.settings.preset || offered.includes(offer.to)) continue;
      const preset = this._presets().find((x) => x.id === offer.to);
      if (!preset) continue;
      if (!(Number.isFinite(offer.copies) && this.copies >= offer.copies)) continue;
      if (offer.firstTrade && this.settings.tradeIntro !== false) continue;
      return { to: preset.id, name: preset.name, line: offer.line === 'more' ? 'more' : 'less' };
    }
    return null;
  }

  /** The offer was really put to the player: it is not made again, and it waits in Settings until it is answered. */
  _stageOffered(to) {
    const offered = Array.isArray(this.settings.offered) ? this.settings.offered : [];
    this.settings = { ...this.settings, offered: [...offered, to].slice(-10), offerPending: to };
    this._save();
  }

  /** An offer made and not yet answered, for Settings (a mark on Rook that was never read does not outlast a restart). */
  _pendingOffer() {
    const to = this.settings.offerPending;
    if (typeof to !== 'string' || to === this.settings.preset) return null;
    const preset = this._presets().find((x) => x.id === to);
    return preset ? { to: preset.id, name: preset.name } : null;
  }

  /** Put a preset in force. Everything it does not govern (hotkeys, the league, Rook's look) is left alone. */
  applyPreset(id) {
    if (!this._presetSets(String(id || ''), true)) throw userError('That preset does not exist.');
    if (this.settings.offerPending) this.settings = { ...this.settings, offerPending: null }; // any choice of stage answers the offer
    this.brain.setSettings(this.settings);
    this._save();
    this._changed();
    return this.settings;
  }

  /** The player waved one of Rook's questions away. */
  dismissNotice(subject) {
    this.brain.dismiss(subject);
    if (/^stage:/.test(String(subject)) && this.settings.offerPending) {
      this.settings = { ...this.settings, offerPending: null };
      this._changed();
    }
    this._save();
  }

  /**
   * Whether a slot is one the character can use. The Off Hand is not when the
   * Main Hand weapon takes both hands (a bow leaves it to a quiver). Rook
   * cannot see the passive tree, so the player's own say on a slot wins:
   * a passive that frees or blocks a slot is told to him with one click.
   * @returns {{unused: boolean, reason: string|null, said: boolean}}
   */
  _slotUse(slotKey) {
    if (slotKey in this.slotUse) {
      // "I do not use it" said of a slot that now holds an item no longer stands: the item is the answer.
      const unused = this.slotUse[slotKey] === false && !this._equipped(slotKey);
      return { unused, reason: unused ? 'You told Rook you do not use this slot.' : null, said: true };
    }
    if (slotKey === 'weapon2') {
      const main = this._equipped('weapon1');
      const info = this._mainHandInfo();
      if (info && info.twoHanded && info.category !== 'weapon.bow' && !this._equipped('weapon2')) {
        return { unused: true, reason: `Your ${(main && (main.baseType || main.name)) || 'weapon'} takes both hands.`, said: false };
      }
    }
    return { unused: false, reason: null, said: false };
  }

  /**
   * The kind of weapon in the Main Hand: from the item itself, or from the
   * type the player picked for the slot (Path of Building gives no item
   * class, so a base type Rook does not know by name has only that). Null
   * when neither says.
   */
  _mainHandInfo() {
    const category = this.categoryOverrides.weapon1 || categoryForSlot('weapon1', this._equipped('weapon1'));
    return category ? classInfo(CLASS_BY_CATEGORY[category]) || null : null;
  }

  /** The player's say on a slot: true it is used, false it is not, null to leave it to Rook. */
  setSlotUse(slotKey, use) {
    if (!SLOT_BY_KEY[slotKey]) throw userError('Unknown slot.');
    // Kept only where it differs from Rook's own reading, so "I use it" on a slot Rook already counts leaves nothing behind.
    delete this.slotUse[slotKey];
    if (use === true || use === false) {
      if (this._slotUse(slotKey).unused !== (use === false)) this.slotUse[slotKey] = use;
    }
    delete this.tradeState.results[slotKey];
    this._save();
    this._changed();
  }

  /**
   * The kind of item a slot takes: what the player picked, else what is worn
   * there, else (for an empty slot) what fits: a quiver beside a bow, a focus
   * beside a wand, a shield beside any other one-handed weapon, and for an
   * empty Main Hand the kind of weapon the guide uses.
   */
  _categoryFor(slotKey) {
    const equipped = this._equipped(slotKey);
    const known = this.categoryOverrides[slotKey] || categoryForSlot(slotKey, equipped);
    if (known || equipped) return known;
    if (slotKey === 'weapon2') {
      const info = this._mainHandInfo();
      if (!info) return null;
      if (info.category === 'weapon.bow') return 'armour.quiver';
      if (info.twoHanded) return null;
      return info.category === 'weapon.wand' ? 'armour.focus' : 'armour.shield';
    }
    if (slotKey === 'weapon1' && this.guide) {
      const piece = this.guide.pieces.find((x) => x.slot === 'weapon1');
      const info = classInfo(piece && piece.item.itemClass);
      return info ? info.category : null;
    }
    return null;
  }

  /**
   * How many of the build's stats a signed-out search may ask a listing to
   * carry. Gear for the first acts has one or two Modifiers; asking for three
   * finds nothing. Null where the usual number stands.
   */
  _statsToAsk() {
    const level = this._level();
    if (!Number.isFinite(level)) return null;
    return level <= 15 ? 1 : level <= 35 ? 2 : null;
  }

  /** Slots with nothing in them that the character could fill. */
  _emptySlots() {
    if (!this._hasGear() || (this.build && this.build.typed)) return [];
    // Beside a Main Hand weapon of a kind Rook cannot tell, the Off Hand may or may not be free:
    // it is not called empty until the weapon's type is known.
    const unsure = Boolean(this._equipped('weapon1')) && !this._mainHandInfo();
    const empty = GEAR_SLOTS.filter((s) => !this._equipped(s.key) && !this._slotUse(s.key).unused && !(s.key === 'weapon2' && unsure))
      .map((s) => ({ key: s.key, label: s.label, searchable: Boolean(this._categoryFor(s.key)) }));
    // Those Rook can search straight away come first: the first is where "Find a fix" goes.
    return [...empty.filter((e) => e.searchable), ...empty.filter((e) => !e.searchable)];
  }

  /**
   * The vendor search string for the build as it stands, with what it lights
   * up and why; null without a build. See src/core/vendor-search.js.
   */
  _vendorSearch() {
    if (!this.build || !this.data.vendorSearch) return null;
    return vendorSearch({
      data: this.data.vendorSearch,
      empty: this._emptySlots().map((e) => ({ key: e.key, label: e.label, category: this._categoryFor(e.key) })),
      weapon: this._categoryFor('weapon1'),
      checklist: this._checklist(),
      weights: this._weightRows(),
    });
  }

  /** The most characters the game's search box takes. */
  _vendorLimit() {
    const limit = this.data.vendorSearch && this.data.vendorSearch.limit;
    return Number.isFinite(limit) && limit > 10 ? Math.floor(limit) : 250;
  }

  /** What the overlay shows of it: Rook's string, and the player's own. */
  _vendor() {
    const made = this._vendorSearch();
    const limit = this._vendorLimit();
    const saved = Array.isArray(this.settings.vendorSaved) ? this.settings.vendorSaved : [];
    // Without a build there is no string of Rook's, but the player's own can still be kept and copied.
    return {
      text: made ? made.text : null,
      length: made ? made.length : 0,
      limit,
      terms: made ? made.terms : [],
      left: made ? made.left : [],
      saved,
      maxSaved: MAX_VENDOR_SAVED,
    };
  }

  /** The text to put on the clipboard: Rook's own string, or one of the player's by its place in the list. */
  vendorText(which) {
    if (Number.isInteger(which)) {
      const saved = (this.settings.vendorSaved || [])[which];
      if (!saved) throw userError('That search is no longer in your list.');
      return saved;
    }
    const made = this._vendorSearch();
    if (!made) throw userError(this.build ? 'Your build gives Rook nothing to search a vendor for yet.' : 'Rook needs your build before he can write a vendor search.');
    return made.text;
  }

  /** Keep a string of the player's own, newest first; the same text twice is kept once. With `which`, change that one. */
  saveVendorSearch(text, which) {
    const limit = this._vendorLimit();
    const clean = String(text || '').replace(/[\r\n\t]+/g, ' ').trim();
    if (!clean) throw userError('There is nothing to keep.');
    if (clean.length > limit) throw userError(`The game's search box takes ${limit} characters; that is ${clean.length}.`);
    const saved = (this.settings.vendorSaved || []).slice();
    // Changing one already kept leaves it where it is in the list.
    if (Number.isInteger(which) && which >= 0 && which < saved.length) {
      saved[which] = clean;
      this.setSettings({ vendorSaved: saved.filter((x, i) => x !== clean || i === which) });
      return true;
    }
    this.setSettings({ vendorSaved: [clean, ...saved.filter((x) => x !== clean)].slice(0, MAX_VENDOR_SAVED) });
    return true;
  }

  forgetVendorSearch(which) {
    const list = (this.settings.vendorSaved || []).slice();
    if (!Number.isInteger(which) || which < 0 || which >= list.length) throw userError('That search is no longer in your list.');
    list.splice(which, 1);
    this.setSettings({ vendorSaved: list });
    return true;
  }

  /** The parts of the campaign the checklist has targets for, in order. */
  _stageOrder() {
    const targets = (this.data.checklist && this.data.checklist.targets) || {};
    return this._stages().slice().sort((a, b) => a.level - b.level).filter((s) => targets[s.id]);
  }

  /** The part of the campaign an area belongs to, or null (a hideout, an area with no row). */
  _stageOfArea(area) {
    if (!area || !area.act || !this.data.checklist) return null;
    const known = stageFor(area.act, null, this.data.checklist.targets, this._stages());
    if (known) return known;
    // An act the data has no row for yet (Acts 5 and 6 arrive with 1.0) is judged by the character's level.
    const level = this._level();
    return /^act\d+$/.test(area.act) && Number.isFinite(level) ? stageFor(null, level, this.data.checklist.targets, this._stages()) : null;
  }

  /**
   * The furthest part of the campaign Rook has seen this character in, if that is still believable.
   * It is kept by character name; before the game's log has named the character it is kept under one
   * shared key, so a level far too low for it means a new character has been started.
   */
  _stageReached() {
    const saved = this.stageReached[this._characterKey()];
    const order = this._stageOrder();
    const rank = order.findIndex((s) => s.id === saved);
    if (rank < 0) return null;
    const level = this._level();
    // Believed only at a level that part of the campaign is played at: within ten levels of the end of the
    // part before it. Anything lower is another character's record (the shared key, or a name heard earlier).
    if (rank >= 1 && Number.isFinite(level) && level <= order[rank - 1].level - STAGE_LEVEL_SLACK) return null;
    return saved;
  }

  /**
   * The game's log has named the character. What was recorded before it had a name is carried to the name,
   * and not left under the shared key for the next unnamed character to inherit.
   */
  _nameLearned() {
    const key = this._characterKey();
    if (key === '_' || !('_' in this.stageReached)) return;
    const unnamed = this.stageReached._;
    delete this.stageReached._;
    const order = this._stageOrder().map((s) => s.id);
    if (order.indexOf(unnamed) > order.indexOf(this.stageReached[key])) this.stageReached[key] = unnamed;
    // Kept only if this character could have got that far: _stageReached() judges it by level from here on.
    this._save();
  }

  /** Remember the area the character is in, if it is further on than any seen before. */
  _noteStage() {
    const here = this._stageOfArea(this.tracker.area);
    if (!here) return;
    const order = this._stageOrder().map((s) => s.id);
    if (order.indexOf(here) > order.indexOf(this._stageReached())) {
      this.stageReached[this._characterKey()] = here;
      this._save();
    }
  }

  /**
   * The part of the campaign the character has reached (act1 ... endgame), and whether that is known
   * from the game's log or read off the character's level.
   *
   * It is the furthest of: the area it stands in, the furthest area seen before, and, when the character
   * is far above the level of that (an endgame character walking through Act 1), its level. A character
   * that goes back to an earlier act has not got its Resistance back, so this never goes down.
   */
  _stage() {
    if (!this.data.checklist) return { id: null, guessed: false };
    const order = this._stageOrder();
    const rank = (id) => order.findIndex((s) => s.id === id);
    const level = this._level();
    const byLevel = Number.isFinite(level) ? stageFor(null, level, this.data.checklist.targets, this._stages()) : null;
    let best = null;
    for (const id of [this._stageOfArea(this.tracker.area), this._stageReached()]) if (id && rank(id) > rank(best)) best = id;
    if (best === null) return { id: byLevel, guessed: Boolean(byLevel) };
    if (byLevel && rank(byLevel) > rank(best) && level > order[rank(best)].level + REVISIT_MARGIN) return { id: byLevel, guessed: true };
    return { id: best, guessed: false };
  }

  _stageId() {
    return this._stage().id;
  }

  /**
   * The Resistance penalty the build file was worked out with, the one the
   * character has really met, and the next step. See src/core/resists.js.
   *
   * `unknown`: a build saved by a version of Rook that did not keep the file's setting. Its totals
   * are then shown as they are; guessing the setting would correct some builds twice.
   */
  _penalty() {
    if (!this.build || !this.data.checklist) return null;
    const stage = this._stage();
    const game = penaltyFor(this.data.checklist, stage.id, this._level());
    if (game === null) return null;
    const config = this.build.config;
    let pob = config && Number.isFinite(config.resistancePenalty) ? config.resistancePenalty : null;
    if (this.build.typed && pob === null) {
      // Typed numbers are the game's own, so they already carry the penalty of the act they were typed in.
      // Which act that was is fixed the first time the log says it; while it is only a guess from the level,
      // the numbers are shown as typed and nothing is added or taken.
      if (!stage.guessed) this.build.config = { ...(config || {}), resistancePenalty: game };
      pob = game;
    }
    return { pob, game, unknown: pob === null, typed: Boolean(this.build.typed), guessed: stage.guessed, next: nextStep(this.data.checklist, stage.id, this._level(), this._stages()) };
  }

  /**
   * The build's totals with Resistances as the game shows them now. Everything that judges the
   * character (the checklist, Resistance past the maximum, the bars under the gear) reads these.
   */
  _buildStats() {
    const stats = (this.build && this.build.stats) || {};
    const penalty = this._penalty();
    return penalty ? inGameResists(stats, penalty.pob, penalty.game) : stats;
  }

  /** The penalty another build's totals (the guide's) were worked out with; null when its file did not say. */
  _penaltyOf(config) {
    return config && Number.isFinite(config.resistancePenalty) ? config.resistancePenalty : null;
  }

  /** Another build's totals (the guide's) as they would show at the point the character has reached. */
  _asShown(stats, config) {
    const penalty = this._penalty();
    if (!penalty) return stats || {};
    return inGameResists(stats || {}, this._penaltyOf(config), penalty.game);
  }

  /** The penalty changed (a new act, a level past a step): everything worked out from the Resistances is redone. */
  _penaltyMoved() {
    if (!this.build) return;
    // Weights the player set by hand are theirs; suggested ones follow the character.
    // A guide's weights come from the guide's own totals, which the character's penalty does not touch.
    if (!this.weightsCustom && !(this.guide && this.weightsFromGuide)) this._resetWeights(this.style, false);
    this._rerankDeals();
    this._save();
  }

  /** The floor checklist for where the character is now; null without a build to read totals from. */
  _checklist() {
    if (!this.build || !this.data.checklist) return null;
    // Life and Resistances are looked for in a slot that has something to beat; an empty slot has a line of its own.
    const start = this._start(true);
    const result = checklist({
      stats: this._buildStats(),
      penalty: this._penalty(),
      style: this.style || detectStyle(this.build),
      worn: (slot) => this._equipped(slot),
      level: this._level(),
      // The furthest part of the campaign reached: in town that is the act just entered, the one to be ready for.
      act: this._stageId(),
      data: this.data.checklist,
      stages: this._stages(),
      kept: GEAR_SLOTS.filter((s) => { const lock = this._lock(s.key); return lock && lock.held; }).map((s) => s.key),
      startSlot: start && start.slot ? start.slot : null,
      // From typed numbers Rook has seen only the gear copied to him: a slot he has not seen is not called empty.
      empty: this.build.typed ? null : this._emptySlots(),
      unseen: Boolean(this.build.typed),
      buildLevel: this.build.character ? this.build.character.level : null,
    });
    // A build saved before a release that rebuilt the game's builds: its totals are not to be trusted.
    const savedAt = this.buildSource && Number.isFinite(this.buildSource.savedAt) ? this.buildSource.savedAt : this.build.importedAt;
    if (result) result.outdated = this.build.typed ? null : outdatedText(outdatedBy(this.data.gameVersion, savedAt, this.now()), 'build', 'saved');
    // The full check-up: everything else the build file's totals say is still needed.
    if (result) {
      result.checkup = checkup({
        stats: this._buildStats(),
        style: this.style || detectStyle(this.build),
        level: this._level(),
        stageId: result.stage.id,
        data: this.data.checklist.checkup,
        worn: (slot) => this._equipped(slot),
        slots: GEAR_SLOTS.map((s) => ({ key: s.key, label: s.label })),
        startSlot: start && start.slot ? start.slot : null,
        elementalShifted: (() => { const p = this._penalty(); return Boolean(p && (p.unknown || p.pob !== p.game)); })(),
        // Chaos Inoculation: Life is 1 and Chaos damage does nothing, so neither is asked for.
        noLife: this._hasSignal('no-life') || Number(this._buildStats().Life) === 1,
        // Flasks in the build file (they are not gear, so they sit apart), against the tiers each level allows.
        flasks: this.build.other ? Object.values(this.build.other).filter((it) => it && /flask/i.test(`${it.itemClass || ''} ${it.baseType || ''}`)) : null,
        flaskTiers: this.data.leveling && Array.isArray(this.data.leveling.flasks) ? this.data.leveling.flasks : null,
      });
    }
    return result;
  }

  /** A link to a shared build was copied: Rook asks whether to fetch it as the guide. */
  offerGuideLink(link) {
    const known = guideLink(link);
    if (!known) return false;
    // A site that keeps its builds to itself: Rook says so and asks for the code. Nothing to fetch, nothing to press.
    if (known.closed) this._crow(this.brain.handle({ type: 'guideClosed', site: known.site }));
    // A site that asks tools to say who they are, and Rook has nothing to say yet: he does not offer what he would not do.
    else if (!this._contact()) this._crow(this.brain.handle({ type: 'guideClosed', site: known.site, why: 'contact' }));
    else this._crow(this.brain.handle({ type: 'guideLink', link: String(link).trim() }));
    return true;
  }

  /**
   * Rook's own lists (passives, gems) made before a release that rebuilt the game: he says so, in one line, until
   * they are made again from a Path of Building of that release. (The lists carry the day they were made.)
   */
  _dataStale() {
    const made = [this.data.book && this.data.book.madeAt, this.data.gems && this.data.gems.made].map((d) => Date.parse(d)).filter(Number.isFinite);
    if (!made.length) return null;
    const reset = outdatedBy(this.data.gameVersion, Math.min(...made), this.now());
    return reset ? { name: reset.name, text: `Rook’s game data is from before ${reset.name}: some passives, gems and modifiers may be missing or changed.` } : null;
  }

  /** How to reach Rook's author, as the sites he fetches from ask to be told. Empty until it is set in data/support.json. */
  _contact() {
    const c = this.data.support && this.data.support.contact;
    return typeof c === 'string' && c.trim().length >= 5 && c.length <= 200 && !/[\r\n]/.test(c) ? c.trim() : '';
  }

  hush() {
    const actions = this.brain.handle({ type: 'hush' });
    this.settings = { ...this.settings, chattiness: 'quiet' };
    this.settings.preset = this._presetFor(this.settings);
    this._save();
    this._changed();
    this._crow(actions);
  }

  start() {
    const actions = this.brain.handle({ type: 'startup', greeted: this.settings.greeted });
    if (!this.settings.greeted) {
      this.settings = { ...this.settings, greeted: true };
      this._save();
    }
    this._changed();
    this._crow(actions);
  }

  /** The player stroked the crow. He may say so, rarely. */
  petted() {
    const said = this.brain.level >= 2 && this.brain._cooled('petted', 5 * 60 * 1000) ? [this.brain._say('petted', {}, { mood: 'pleased' })].filter(Boolean) : [];
    this._crow(said);
  }

  // ------------------------------------------------------------------- items

  /**
   * Text arrived on the clipboard. Returns true if it was a game item.
   * Every item gets an answer the player can see: a speech from Rook when it
   * matters (an upgrade, a coaching step), a short note beside him otherwise.
   */
  onClipboardText(text, cursor) {
    let item = null;
    try {
      item = parseItemText(text);
    } catch (err) {
      this.clip = { ...this.clip, problem: 'Rook saw an item on the clipboard but could not read it.', at: this.now() };
      this._changed();
      this.emit({ type: 'item', ack: { title: 'Unreadable item', sub: '', text: 'Rook could not read that item. Copy it again; if it happens again, the details are in rook.log (tray icon, Open the data folder).', tone: 'warn' }, cursor: cursor || null });
      throw err;
    }
    if (!item) return false;
    this.lastItem = item;
    this.lastItemText = String(text);
    this.engineAsk = null;
    this._trackCraft(item);
    this.clip = { ...this.clip, count: this.clip.count + 1, at: this.now(), name: describeItem(item), problem: null };
    this.copies += 1;

    // --- "Read what I'm wearing" (sweep): begin. While it is on, a piece of gear is what is worn, not a candidate.
    if (this._sweepOn() && candidateSlots(item.itemClass).length) return this._sweepTake(item, cursor);
    // --- sweep: end

    const slots = candidateSlots(item.itemClass, this.build ? this._equippedMap() : null);
    let comparison = null;
    let slot = null;
    // From typed numbers Rook knows only the gear shown to him. An item for a slot he has not seen is not
    // compared with nothing (that would call anything an upgrade): he asks whether it is what is worn.
    const typed = Boolean(this.build && this.build.typed);
    let unseen = false;
    const pick = slots.length && !item.flags.unidentified && (this._hasGear() || typed) ? pickComparison(item, this._equippedMap(), slots, this.weights) : null;
    if (pick && typed && !pick.equipped && !this._slotUse(pick.slot).unused) {
      slot = pick.slot;
      unseen = true;
    } else if (pick && this._hasGear()) {
      slot = pick.slot;
      comparison = compareItems(item, pick.equipped, this.weights, this._buildContext());
      // A slot whose item is kept: higher numbers are not an upgrade if they cost the build its unique.
      const lock = this._lock(slot);
      if (lock && lock.held && !(lock.unique && isUnique(item) && String(item.name).toLowerCase() === String(lock.name).toLowerCase())) {
        const why = lock.source === 'guide' ? 'the guide’s build runs on it' : lock.source === 'worn' ? 'it is a unique, and its own modifiers may be what your build runs on' : 'you asked Rook to keep it';
        const loses = lock.mods.length ? ` Swapping it out would lose: ${lock.mods.join('; ')}.` : '';
        comparison.warnings.unshift(`You keep ${lock.name} in this slot: ${why}.${loses}`);
        if (comparison.verdict === 'upgrade' || comparison.verdict === 'gated') {
          comparison.verdict = 'sidegrade';
        }
        comparison.kept = { name: lock.name, source: lock.source };
      }
      // Where each Resistance would stand with this item on, against the maximum.
      const stats = this._buildStats();
      // How much bigger a hit of each kind would be survived with it on: a sum, where it is one.
      comparison.survival = this._survival(comparison.headline, item, pick.equipped);
      comparison.totals = ELEMENTS.concat([{ key: '#% to chaos resistance', stat: 'ChaosResist', label: 'Chaos' }]).map((el) => {
        const d = (comparison.headline || []).find((x) => x.key === el.key);
        const now = Number(stats[el.stat]);
        if (!d || !d.diff || !Number.isFinite(now)) return null;
        const whole = now + (Number(stats[`${el.stat}OverCap`]) || 0);
        return { label: `${el.label} Resistance`, now: Math.round(Math.min(whole, RESIST_CAP)), after: Math.round(Math.min(whole + d.diff, RESIST_CAP)), cap: RESIST_CAP };
      }).filter(Boolean);
    }
    this.lastComparison = comparison;
    this.lastSlot = slot;
    this.lastUnseen = unseen;
    // Path of Building's calculator is asked about the same item against the same slot (the shell does the asking).
    if (comparison && slot && this.engineXml && !this.coach.active) this.engineAsk = { copyId: ++this.engineSeq, slot };
    const slotLabel = slot ? SLOT_BY_KEY[slot].label : '';
    // An item priced in a Merchant's Tab or a stash carries its price in a note.
    const price = parsePriceNote(item.note);
    this.lastPrice = price ? { amount: price.amount, currency: price.currency, text: formatPrice(price), cost: priceInBase(price, this._rates().used) } : null;
    const forPrice = this.lastPrice ? `, for ${this.lastPrice.text}` : '';

    let actions = [];
    let note = 'Rook only judges equipment.';
    let tone = 'info';
    if (this.coach.active) {
      const recipe = this._recipe(this.coach.recipeId);
      if (recipe) {
        this.coach.item = item;
        this.coach.advice = advise(recipe, item, this.weights);
        actions = this.brain.handle({ type: 'craft', advice: this.coach.advice });
        note = this.coach.advice.say;
      }
    } else if (item.flags.unidentified) {
      note = 'Unidentified. Identify it, then copy it again.';
    } else if (slots.length) {
      if (comparison) {
        const pct = comparison.deltaPct !== null ? `${Math.abs(comparison.deltaPct)}%` : `${Math.abs(comparison.delta)} points`;
        // Better, but for a level not yet reached: he says to keep it, not to put it on.
        const needsLevel = Number(item.requirements && item.requirements.level);
        const later = comparison.verdict === 'upgrade' && Number.isFinite(needsLevel) && Number.isFinite(this._level()) && needsLevel > this._level();
        actions = this.brain.handle({
          type: 'item',
          verdict: later ? 'later' : comparison.verdict,
          gate: comparison.gates && comparison.gates[0] ? comparison.gates[0].text : null,
          gainText: pct,
          slotLabel,
          needsLevel: later ? needsLevel : null,
          warning: comparison.warnings[0] || null,
        });
        if (comparison.verdict === 'gated') {
          note = `Do not wear it yet. ${comparison.gates[0].text}`;
          tone = 'same';
        } else if (comparison.verdict === 'upgrade') {
          note = `${pct} better than your ${slotLabel}${forPrice}.`;
          tone = 'up';
        } else if (comparison.verdict === 'downgrade') {
          note = `${pct} worse than your ${slotLabel}.`;
          tone = 'down';
        } else {
          note = `About the same as your ${slotLabel}.`;
          tone = 'same';
        }
      } else if (unseen) {
        actions = this.brain.handle({ type: 'item', verdict: 'unseen', slotLabel });
        note = `Rook has not seen your ${slotLabel}. If this is what you wear, say so on the Compare tab.`;
      } else {
        actions = this.brain.handle({ type: 'item', verdict: 'nobuild' });
        note = 'Tell Rook about your character in the Gear checker and he can compare it.';
      }
    }

    // What to do with it, when it is not simply an upgrade to put on: the note says so in a few words; the rest is on the Compare tab.
    if (!this.coach.active && slots.length) {
      const what = this._whatToDo();
      // (For a slot he has not seen, the two sentences about showing him give way to the one about pricing.)
      if (what && what.kind === 'price' && unseen) note = `Rook has not seen your ${slotLabel}. ${what.title}.`;
      else if (what && (what.kind === 'price' || what.kind === 'later')) note = `${note} ${what.title}.`;
    }

    // Something that stacks (an orb, an essence, a rune, an omen, an uncut gem): what it is worth, in the
    // player's own league, when Rook's published prices have it. Said as a rough figure, with its source.
    if (!slots.length && !this.coach.active && !item.flags.unidentified) {
      const worth = this._worth(item, text);
      // And, for an orb he knows, what it does and whether to use it or keep it (data/orbs.json), said first.
      const help = orbHelp(this.data.orbs, item.name) || (item.baseType && item.baseType !== item.name ? orbHelp(this.data.orbs, item.baseType) : null);
      if (help || worth) { note = [help && help.say, worth && worth.say].filter(Boolean).join(' '); tone = 'info'; }
      this.lastWorth = worth;
      this.lastOrb = help;
    } else {
      this.lastWorth = null;
      this.lastOrb = null;
    }

    this._changed();
    this._crow(actions, cursor);
    // When Rook says nothing aloud, a short note still shows the copy landed.
    this.emit({
      type: 'item',
      spoken: actions.length > 0,
      ack: { title: item.name || item.baseType || 'Item', sub: [item.rarity, item.itemClass].filter(Boolean).join(' '), text: note, tone },
      cursor: cursor || null,
    });
    // With nothing of his own to say about this item, and enough seen, he may offer the next stage (once). It comes
    // after the item's own answer and never instead of it, and counts as made only if he really put it.
    if (!actions.length && !this.coach.active) {
      const offer = this._stageOffer();
      const asked = offer ? this.brain.handle({ type: 'stageOffer', to: offer.to, name: offer.name, line: offer.line }) : [];
      if (asked.length) {
        this._stageOffered(offer.to);
        this._changed();
        this._crow(asked);
      }
    }
    return true;
  }

  // ------------------------------------------------- scaling signals

  /** What the build has that a signal rule could match: its passives (by the book), its gems, its worn items' lines. */
  _signalSources() {
    const lead = this._planLeads();
    if (!this.build && !lead) return { sources: [], unread: null, planned: new Set() };
    const sources = [];
    let unread = null;
    // (Gems first: where a gem and a passive do the same thing, the gem is the one the player knows by name.)
    for (const name of this.build && Array.isArray(this.build.gems) ? this.build.gems : []) sources.push({ kind: 'gem', name });
    const book = this.data.book;
    // The build followed in game, where there is no Path of Building to say what the character has: its gems and
    // its passives are a plan. They are marked so, to be said as "the build you follow" and never as the character's.
    const planned = new Set();
    if (lead) {
      const add = (source) => { planned.add(`${source.kind}:${source.name}`); sources.push(source); };
      for (const skill of this.plan.skills) {
        add({ kind: 'gem', name: skill.name });
        for (const name of skill.supports) add({ kind: 'gem', name });
      }
      for (const id of this.plan.passives) {
        const node = book && book.nodes ? book.nodes[id] : null;
        if (node && Array.isArray(node.stats)) for (const text of node.stats) add({ kind: 'passive', name: node.name, text });
      }
    }
    const tree = this.build ? this.build.tree : null;
    if (tree && Array.isArray(tree.nodes) && tree.nodes.length) {
      // The numbers mean something only for the tree they were saved for.
      if (book && book.nodes && tree.version && book.treeVersion === tree.version) {
        for (const id of tree.nodes) {
          const node = book.nodes[id];
          if (node && Array.isArray(node.stats)) for (const text of node.stats) sources.push({ kind: 'passive', name: node.name, text });
        }
      } else if (book && book.treeVersion) {
        unread = `Your passives were not read: the build is saved for another version of the passive tree (${tree.version ? tree.version.replace('_', '.') : 'not named'}) than Rook knows (${String(book.treeVersion).replace('_', '.')}).`;
      }
    }
    for (const slot of GEAR_SLOTS) {
      const item = this._equipped(slot.key);
      for (const stat of (item && item.stats) || []) if (typeof stat.text === 'string') sources.push({ kind: 'item', name: item.name || item.baseType || slot.label, text: stat.text });
    }
    return { sources, unread, planned };
  }

  /**
   * The signals found on the build, and the weights with them applied.
   * @returns {{weights: Record<string, number>, signals: Array<{id: string, say: string, planned?: boolean}>, held: Array<{id: string, say: string}>, unread: string|null}}
   *   held: what the build followed in game does later that would put a stat to nothing or turn one into another.
   *   Rook cannot tell when the character takes it, so the weights are left alone and it is only said.
   */
  _signals(weights, style) {
    const rules = this.data.signals && Array.isArray(this.data.signals.rules) ? this.data.signals.rules : [];
    const { sources, unread, planned } = this._signalSources();
    if (!rules.length || !sources.length) return { weights: { ...(weights || {}) }, signals: [], held: [], unread };
    // A rule for spells (Archmage, "Spell Damage per…") holds only for a build of spells: the style is the one the weights were suggested for.
    const hits = findSignals(sources, rules, { style: style === undefined ? this.style : style });
    // From the plan alone: nothing on the character itself (a worn item) sets the rule off.
    const fromPlan = (hit) => planned.size > 0 && hit.sources.every((s) => planned.has(`${s.kind}:${s.name}`));
    const lowers = (hit) => { const rule = rules.find((r) => r && r.id === hit.id); return Boolean(rule && ((Array.isArray(rule.zero) && rule.zero.length) || (Array.isArray(rule.fold) && rule.fold.length))); };
    const later = hits.filter((hit) => fromPlan(hit) && lowers(hit));
    const now = hits.filter((hit) => !later.includes(hit));
    const applied = applySignals(weights || {}, now, rules);
    const signals = applied.signals.map((sig, i) => (fromPlan(now[i])
      ? { id: sig.id, say: `In the build you follow: ${sig.say.replace(' for you', '')}`, planned: true }
      : { id: sig.id, say: sig.say }));
    const held = applySignals({}, later, rules).signals.map((sig) => ({ id: sig.id, say: `Later in the build you follow: ${sig.say} Rook has left your weights as they are for it: he cannot tell when you take it.` }));
    return { weights: applied.weights, signals, held, unread };
  }

  // ------------------------------------------------- the build followed in game

  /**
   * Take a build file of the game's own Build Planner (.build) as the build the player follows.
   * It is a plan: Rook reads names from it and no numbers. With Path of Building's build loaded it only adds
   * the author's notes on slots; without, it also says which skill the damage weights are fitted to and how
   * the build scales. Weights set by hand, and a guide's, are left as they are.
   * @param {string} text the file's contents
   * @param {{name?: string}} [file]
   */
  importPlan(text, file) {
    const fileName = file && typeof file.name === 'string' ? file.name.slice(0, 120) : null;
    let plan;
    try {
      plan = parseBuildPlan(text, { gems: this.data.gems, book: this.data.book, fileName: fileName || '' });
    } catch (err) {
      throw userError(err.message);
    }
    this.plan = { ...plan, file: fileName, at: this.now() };
    const weighted = this._planReweigh();
    this._save();
    this._changed();
    const main = this._planMain();
    return { plan: true, name: plan.name, skills: plan.skills.length, passives: plan.passives.length, notes: Object.keys(plan.slotNotes).length, mainSkill: main ? main.name : null, weighted, stale: planStale(plan) };
  }

  /** Stop following the build file. What it set (the main skill, how the build scales) goes with it. */
  forgetPlan() {
    if (!this.plan) return false;
    const led = this._planLeads();
    this.plan = null;
    if (led) this._planReweigh(true);
    this._save();
    this._changed();
    return true;
  }

  /** The plan came or went: suggest the weights again, unless they are the player's own or a guide's, or the plan does not lead. */
  _planReweigh(gone) {
    if (!(gone || this._planLeads()) || this.weightsCustom || (this.guide && this.weightsFromGuide)) return false;
    this._rememberWeights();
    // A typed build's own say on how it fights is kept only where the plan names no damage skill.
    this._resetWeights(gone || !this._planMain() ? this.style : null, false);
    this._rerankDeals();
    return true;
  }

  /** The plan as the page shows it. */
  _planView() {
    const plan = this.plan;
    if (!plan) return null;
    const leads = this._planLeads();
    const main = this._planMain();
    const found = leads ? this._signals(this.weights) : null;
    const notes = GEAR_SLOTS.filter((s) => planNote(plan, s.key, this._level())).length;
    return {
      name: plan.name,
      author: plan.author || null,
      title: planTitle(plan),
      ascendancy: plan.ascendancy,
      className: plan.className,
      description: plan.description || null,
      file: plan.file,
      at: plan.at,
      // false while a Path of Building build is loaded: that says what the character has, and the plan only adds its notes
      leads,
      mainSkill: main ? main.name : null,
      skills: plan.skills.slice(0, 12).map((s) => ({ name: s.name, supports: s.supports.slice() })),
      passives: plan.passives.length,
      notes,
      stale: planStale(plan),
      signals: found ? { list: found.signals.filter((sig) => sig.planned), held: found.held, applied: Object.keys(found.weights).every((key) => found.weights[key] === this.weights[key]) } : null,
    };
  }

  /** Whether a signal holds for the build (Chaos Inoculation's "no-life", say): other parts of Rook read it too. */
  _hasSignal(id) {
    return this._signals(this.weights).signals.some((sig) => sig.id === id);
  }

  // ------------------------------------------------- the survival calculator

  /**
   * What a swap does to survival, in sentences that are sums (src/core/survival.js): from the same changes
   * the comparison shows, against the character's own totals. Nothing for a Resistance whose maximum either
   * piece changes (Rook does not do that sum).
   */
  _survival(headline, candidate, equipped) {
    if (!this.build || !Array.isArray(headline)) return [];
    // (Energy Shield and Strength are passed for their direction only: both move the pool a hit is taken from.)
    const names = { '#% to fire resistance': 'FireResist', '#% to cold resistance': 'ColdResist', '#% to lightning resistance': 'LightningResist', '#% to chaos resistance': 'ChaosResist', '# to maximum life': 'Life', '# to maximum energy shield': 'EnergyShield', '@energyShield': 'EnergyShield', '# to strength': 'Strength' };
    const diffs = {};
    for (const d of headline) if (names[d.key] && Number.isFinite(d.diff)) diffs[names[d.key]] = (diffs[names[d.key]] || 0) + d.diff;
    // Energy Shield that is the piece's own (an armour's) and Strength, which are not always among the headline lines.
    const own = (item, key) => ((item && item.stats) || []).filter((st) => st.key === key).reduce((sum, st) => sum + (Number(st.value) || 0), 0);
    const shieldOf = (item) => own(item, '# to maximum energy shield') + (item && item.defences && Number(item.defences.energyShield) > 0 ? Number(item.defences.energyShield) : 0);
    if (!('EnergyShield' in diffs)) { const d = shieldOf(candidate) - shieldOf(equipped); if (d) diffs.EnergyShield = d; }
    if (!('Strength' in diffs)) { const d = own(candidate, '# to strength') - own(equipped, '# to strength'); if (d) diffs.Strength = d; }
    if (!Object.keys(diffs).length) return [];
    // A line that moves Resistances in a way the figures above do not carry ("to all Resistances"): nothing is sized.
    const unsure = [candidate, equipped].some((item) => ((item && item.stats) || []).some((st) => /all resistances/.test(String(st.key || ''))));
    const maxChanged = [];
    for (const item of [candidate, equipped]) {
      for (const stat of (item && item.stats) || []) {
        const key = String(stat.key || '');
        if (!/maximum/.test(key) || !/resistance/.test(key)) continue;
        const one = ['fire', 'cold', 'lightning', 'chaos'].filter((el) => key.includes(el));
        for (const el of one.length ? one : ['fire', 'cold', 'lightning', 'chaos']) maxChanged.push(`${el[0].toUpperCase()}${el.slice(1)}Resist`);
      }
    }
    return survivalLines({ stats: this._buildStats(), diffs, maxChanged, unsure });
  }

  // ------------------------------------------------- what to do with a copied item

  /** The copied item's Modifiers with their tiers, from the crafting data; null when Rook cannot place them. */
  _modTiers(item) {
    if (!item || !this.data.crafting) return null;
    try {
      if (!this._craftReady || this._craftReadyFor !== this.data.crafting) {
        this._craftReady = prepareCrafting(this.data.crafting);
        this._craftReadyFor = this.data.crafting;
      }
      const base = findBase(item, this._craftReady);
      if (!base) return null;
      // readMods gives one entry for each of the item's own Modifiers, in order: whether the game stated its tier is kept beside it.
      const own = (item.mods || []).filter((g) => g.kind === 'explicit');
      const read = readMods(item, base, this._craftReady, this.weights);
      if (read.length !== own.length) return null;
      return read.map((m, i) => ({ ...m, stated: Number.isFinite(own[i].tier) }));
    } catch (_) {
      return null; // unread tiers are a thing Rook says, not a reason to fail a copy
    }
  }

  _whatToDo() {
    const item = this.lastItem;
    // (While the Crafting coach is working on an item, what to do with it is the coach's to say.)
    if (!item || !this.build || this.coach.active) return null;
    const slots = candidateSlots(item.itemClass, this.build ? this._equippedMap() : null);
    if (!slots.length) return null;
    // The very piece that is worn (copied to show Rook, or to look at it): nothing to do with it.
    const same = (a, b) => Boolean(a && b) && a.name === b.name && a.baseType === b.baseType && JSON.stringify((a.mods || []).map((g) => g.lines.map((l) => [l.key, l.value]))) === JSON.stringify((b.mods || []).map((g) => g.lines.map((l) => [l.key, l.value])));
    if (slots.some((key) => same(item, this._equipped(key)))) return null;
    // A slot whose piece is kept on purpose: the comparison says why, and Rook does not second-guess it here.
    if (this.lastComparison && this.lastComparison.kept) return null;
    const slot = this.lastSlot && SLOT_BY_KEY[this.lastSlot] ? this.lastSlot : null;
    const what = whatToDo({
      item,
      comparison: this.lastComparison,
      unseen: Boolean(this.lastUnseen),
      mods: this._modTiers(item),
      slotLabel: slot ? SLOT_BY_KEY[slot].label : null,
      level: this._level(),
      config: this.data.keepSell,
    });
    // A weapon set against an empty Off Hand "beats" nothing: whether it could even be held there beside the
    // Main Hand weapon is not something Rook can tell, so he does not say to wear it.
    if (what && (what.kind === 'wear' || what.kind === 'later') && slot === 'weapon2' && !this._equipped('weapon2')) return null;
    return what;
  }

  // ------------------------------------------------- what keeps killing you

  _killerKinds() {
    const list = this.data.killers && Array.isArray(this.data.killers.kinds) ? this.data.killers.kinds : [];
    return list.filter((k) => k && typeof k.id === 'string' && typeof k.label === 'string' && typeof k.focus === 'string' && typeof k.say === 'string');
  }

  _killerKind(id) {
    return this._killerKinds().find((k) => k.id === id) || null;
  }

  _killerCap() {
    const cap = this.data.killers && Number(this.data.killers.cap);
    return Number.isFinite(cap) && cap > 0 && cap <= RESIST_CAP ? cap : RESIST_CAP;
  }

  _killerLifeBoost() {
    const boost = this.data.killers && Number(this.data.killers.lifeBoost);
    return Number.isFinite(boost) && boost >= 1 && boost <= 2 ? boost : 1.25;
  }

  /** The player says what keeps killing them (or, with null, that it has stopped). */
  setKiller(kind) {
    if (kind === null || kind === undefined || kind === '') this.killer = null;
    else {
      if (!this._killerKind(String(kind))) throw userError('Rook does not know that kind of damage.');
      this.killer = { kind: String(kind), at: this.now() };
    }
    // He has been answered (or told it stopped) here: no asking again in this place.
    this.areaDeaths.asked = true;
    // What counts extra has changed. Suggested weights follow it (a Resistance now counted as a need is not
    // weighted up as well; one no longer a need gets its weight back); hand-set ones are the player's.
    if (!this.weightsCustom && !(this.guide && this.weightsFromGuide)) this._resetWeights(this.style, false);
    this._rerankDeals();
    this._save();
    this._changed();
    return this._killerView();
  }

  /** The kinds on offer and, for the one picked, what Rook says: the player's own figure in a sentence that is true of it. */
  _killerView() {
    const kinds = this._killerKinds().map((k) => ({ id: k.id, label: k.label }));
    const kind = this.killer ? this._killerKind(this.killer.kind) : null;
    if (!kind) return { kinds, picked: null };
    const stats = this._buildStats();
    const have = Number(stats[kind.focus]);
    const known = Boolean(this.build) && Number.isFinite(have);
    const isLife = kind.focus === 'Life';
    const whole = known ? have + (Number(stats[`${kind.focus}OverCap`]) || 0) : null;
    // Rounded down, so a Resistance just under its maximum is never said to be at it.
    const shown = known ? (isLife ? Math.round(have) : Math.floor(Math.min(whole, RESIST_CAP))) : null;
    const capped = known && !isLife && whole >= this._killerCap();
    // A build that lives on Energy Shield: "more Life" is not the answer, and Rook does not count Life as its need.
    const onShield = isLife && Number(stats.EnergyShield) > Number(stats.Life);
    // Chaos Inoculation: Chaos damage cannot be what is killing that character.
    const noLife = Number(stats.Life) === 1 || this._hasSignal('no-life');
    const immune = kind.focus === 'ChaosResist' && noLife;
    // Whether the fix really is counted for more just now: it is, when it is one of the needs with a gap.
    const key = { FireResist: '#% to fire resistance', ColdResist: '#% to cold resistance', LightningResist: '#% to lightning resistance', ChaosResist: '#% to chaos resistance', Life: '# to maximum life' }[kind.focus];
    const need = (this._needs() || []).find((n) => n.key === key && n.short > 0) || null;
    const counted = Boolean(need) && !capped && !(isLife && kind.id !== 'physical') && !immune;
    const vendor = this._vendorSearch();
    const name = kind.name || kind.label;
    const inVendor = Boolean(counted && vendor && Array.isArray(vendor.terms) && vendor.terms.some((t) => t && typeof t.label === 'string' && t.label.toLowerCase().includes(name.toLowerCase().replace(' resistance', ''))));
    let say;
    if (immune) say = 'You have Chaos Inoculation: Chaos damage cannot hurt you. Pick what else it might be.';
    else if (capped) say = `Your ${name} is already at its maximum (${shown}%), so the fix is elsewhere: more Life, and stepping out of what hits you.`;
    else if (onShield && kind.shield) say = kind.shield;
    else if (!known) say = kind.unknown || kind.say.replace(/\s*\{have\}%?/g, '').replace(/\{takes\}/g, '');
    else say = kind.say.replace(/\{have\}/g, String(shown)).replace(/\{takes\}/g, String(100 - shown));
    if (counted && kind.extra && !onShield) say = `${say} ${kind.extra}`;
    // What one more point is worth just now (a sum): more, the nearer the maximum.
    if (known && !isLife && !capped && !immune) {
      const worth = Math.round(pointWorth(shown) * 1000) / 10;
      if (worth > 0) say = `${say} One more point lets you survive a ${kind.label} hit about ${worth}% bigger.`;
    }
    return {
      kinds,
      picked: { id: kind.id, label: kind.label, name, say, capped: Boolean(capped), counted, inVendor, at: this.killer.at },
    };
  }

  /**
   * A few lines about the character that a stranger can read, for asking for help on a forum or in chat.
   * Only what is on the character sheet and what Rook's checklist says: no account, no file, no place on disk.
   */
  helpSummary() {
    if (!this.build) throw userError('Tell Rook about your character first: then there is something to summarise.');
    const c = this.build.character || {};
    const stats = this._buildStats();
    const level = this._level();
    const stage = this._stage();
    const stageName = ((this._stages().find((s) => s.id === stage.id) || {}).name || '').replace(/^by the end of\s+/i, '') || null;
    const pct = (key, label) => (Number.isFinite(Number(stats[key])) ? `${label} ${Math.round(Number(stats[key]))}%` : null);
    const res = [pct('FireResist', 'Fire'), pct('ColdResist', 'Cold'), pct('LightningResist', 'Lightning'), pct('ChaosResist', 'Chaos')].filter(Boolean);
    const weapon = this._equipped('weapon1');
    const skill = this.build.mainSkill && this.build.mainSkill.name ? this.build.mainSkill.name : null;
    const list = this._checklist();
    const wrong = list ? [...list.lines, ...((list.checkup && list.checkup.lines) || [])].filter((l) => l.pass === false).map((l) => l.problem || l.label) : [];
    const unsure = list ? list.lines.filter((l) => l.pass !== true && l.pass !== false).length : 0;
    const kind = this.killer ? this._killerKind(this.killer.kind) : null;
    const style = this.style && this.data.presets.styles[this.style] ? this.data.presets.styles[this.style].label : null;
    const lines = [
      'Path of Exile 2: I am stuck and would like advice. (Summary made by Rook, a helper overlay.)',
      `Character: ${[c.ascendancy || c.className, Number.isFinite(level) ? `level ${level}` : null].filter(Boolean).join(', ') || 'level not known'}.${stageName ? ` Campaign: ${stage.guessed ? 'about ' : ''}${stageName}${stage.guessed ? ', going by level' : ''}.` : ''}`,
      [Number.isFinite(Number(stats.Life)) ? `Life ${Math.round(Number(stats.Life))}` : null, Number.isFinite(Number(stats.EnergyShield)) && Number(stats.EnergyShield) > 0 ? `Energy Shield ${Math.round(Number(stats.EnergyShield))}` : null, res.length ? `Resistances: ${res.join(', ')}` : null].filter(Boolean).join('. ') + '.',
      weapon ? `Weapon: ${[weapon.name, weapon.baseType].filter(Boolean).join(', ')}${Number.isFinite(Number(weapon.requirements && weapon.requirements.level)) ? ` (needs level ${weapon.requirements.level})` : ''}.` : null,
      skill ? `Main skill: ${skill}.` : style ? `I fight with: ${style.replace(/\s*\(.*$/, '').toLowerCase()}.` : null,
      this.tracker.deaths && this.tracker.character ? `Deaths this session: ${this.tracker.deaths}.` : null,
      kind && kind.id !== 'unsure' ? `Keeps killing me: ${kind.label === 'Big hits' ? 'big Physical hits' : `${kind.label} damage`}.` : null,
      wrong.length ? `Rook's checklist says: ${wrong.join('; ')}.` : list ? (unsure ? `Rook's checklist: nothing failing, but ${unsure} of ${list.lines.length} lines he cannot judge yet.` : 'Rook\'s checklist finds nothing wrong.') : null,
      this.build.typed ? '(Numbers typed in from my character sheet; Rook has not seen all my gear.)' : null,
      'My question: ',
    ];
    return lines.filter(Boolean).join('\n');
  }

  /** What a manual "read the clipboard now" found, for the troubleshooting panel. */
  noteClipboardCheck(kind) {
    this.clip = { ...this.clip, check: { at: this.now(), kind: ['item', 'item-foreign', 'build-code', 'build-link', 'other', 'empty'].includes(kind) ? kind : 'other' } };
    this._changed();
    return this.clip.check;
  }

  /** Remember the last copied item as what is worn in a slot. */
  setEquippedFromLastItem(slotKey) {
    this.lastUnseen = false;
    if (!this.lastItem) throw userError(`Copy an item in game first: hover it and press ${this.brain._copyKeys()}.`);
    const slot = SLOT_BY_KEY[slotKey];
    const info = classInfo(this.lastItem.itemClass);
    if (!slot) throw userError('Unknown slot.');
    if (!info || !slot.families.includes(info.family)) {
      throw userError(`${describeItem(this.lastItem)} does not go in the ${slot.label} slot.`);
    }
    this._wear(slotKey, this.lastItem);
    this._save();
    this._changed();
  }

  /** An item copied in game is what is worn in a slot (the caller saves and tells the page). */
  _wear(slotKey, item) {
    this.overrides[slotKey] = item;
    delete this.categoryOverrides[slotKey];
    delete this.tradeState.results[slotKey];
    if (!this.build) this._resetWeights(this.style);
    this.lastComparison = null;
    this.lastUnseen = false;
  }

  // ----------------------------------------------- "Read what I'm wearing"
  // One press in Rook, then the player hovers each piece worn and presses the copy key on it, in any order.
  // Rook does nothing in the game for it: he only puts what is copied in its slot.

  sweepStart() {
    this.sweep = { startedAt: this.now(), read: {}, last: null };
    this._changed();
  }

  /** Done: what was read stays. */
  sweepStop() {
    this.sweep = null;
    this._changed();
  }

  /** Whether it is on. Ten minutes after it began it is over: found out here, when asked, never by a timer. */
  _sweepOn() {
    if (this.sweep && this.now() - this.sweep.startedAt >= SWEEP_MS) this.sweep = null;
    return Boolean(this.sweep);
  }

  /** The slots it waits for: all but one the character cannot use (both hands on the weapon) or the player said is not used. */
  _sweepSlots() {
    return GEAR_SLOTS.filter((s) => !this._slotUse(s.key).unused);
  }

  _sweepView() {
    const on = this._sweepOn();
    const read = on ? this.sweep.read : {};
    const wanted = this._sweepSlots();
    return {
      on,
      slots: GEAR_SLOTS.map((s) => ({ key: s.key, label: s.label, read: s.key in read, name: s.key in read ? read[s.key] : null, unused: !wanted.includes(s) })),
      count: wanted.filter((s) => s.key in read).length,
      total: wanted.length,
      last: on ? this.sweep.last : null,
    };
  }

  /** A piece of gear copied while it is on: into the first slot it fits that this sweep has not filled. No verdict is made. */
  _sweepTake(item, cursor) {
    const sweep = this.sweep;
    const same = (a, b) => {
      const sig = (it) => JSON.stringify([it.itemClass, it.rarity, it.name, it.baseType, (it.mods || []).flatMap((m) => (m.lines || []).map((l) => [l.key, l.values]))]);
      return Boolean(a && b) && sig(a) === sig(b);
    };
    const labels = (keys) => keys.map((key) => SLOT_BY_KEY[key].label).join(' and ');
    // (Where the game allows it: a two-handed weapon is not put beside another unless one is already held in the off hand.)
    const fits = candidateSlots(item.itemClass, this._equippedMap());
    const twice = Object.keys(sweep.read).find((key) => same(this.overrides[key], item));
    const slot = fits.find((key) => !(key in sweep.read));
    let text;
    let tone = 'info';
    this.lastComparison = null;
    this.lastUnseen = false;
    this.lastSlot = null;
    this.lastPrice = null;
    if (item.flags.unidentified) {
      text = 'Unidentified: identify it, then copy it again.';
      tone = 'warn';
    } else if (twice) {
      text = `Already read: ${SLOT_BY_KEY[twice].label}.`;
    } else if (!slot) {
      const full = fits.length ? fits : candidateSlots(item.itemClass);
      text = `Not placed: ${labels(full)} ${full.length > 1 ? 'are' : 'is'} already read.`;
      tone = 'warn';
    } else {
      this._wear(slot, item);
      this.lastSlot = slot;
      sweep.read[slot] = item.name || item.baseType || 'Item';
      const wanted = this._sweepSlots();
      const count = wanted.filter((s) => s.key in sweep.read).length;
      const all = count >= wanted.length;
      text = all ? `${SLOT_BY_KEY[slot].label} read. That is all ${wanted.length}: Rook knows what you wear.` : `${SLOT_BY_KEY[slot].label} read. ${count} of ${wanted.length}.`;
      if (all) this.sweep = null;
      this._save();
    }
    sweep.last = { text, tone };
    this._changed();
    this.emit({ type: 'item', spoken: false, ack: { title: item.name || item.baseType || 'Item', sub: [item.rarity, item.itemClass].filter(Boolean).join(' '), text, tone }, cursor: cursor || null });
    return true;
  }

  clearEquipped(slotKey) {
    delete this.overrides[slotKey];
    if (this.sweep) delete this.sweep.read[slotKey];
    // What was said about the last copied item was said against the piece just taken off.
    this.lastComparison = null;
    this.lastUnseen = false;
    delete this.tradeState.results[slotKey];
    this._save();
    this._changed();
  }

  setCategory(slotKey, category) {
    if (!SLOT_BY_KEY[slotKey]) throw userError('Unknown slot.');
    if (category && !allCategories().some((c) => c.id === category)) throw userError('Unknown item type.');
    if (category) this.categoryOverrides[slotKey] = category;
    else delete this.categoryOverrides[slotKey];
    delete this.tradeState.results[slotKey];
    this._save();
    this._changed();
  }

  // ------------------------------------------------------------------- build

  /** What is worn in each slot according to a build, as one comparable string. */
  _gearSignature(build) {
    if (!build || !build.equipped) return '';
    return GEAR_SLOTS.map((s) => {
      const item = build.equipped[s.key];
      return item ? [item.name, item.baseType, item.stats.map((x) => `${x.key}=${x.value}`).join(',')].join('|') : '';
    }).join('~');
  }

  /**
   * Take a parsed build as the player's build.
   *
   * A fresh build starts everything over. An update to the build already
   * loaded (the followed file was saved again, or a new code for the same
   * character) is gentler: weights the player set by hand are kept, and so
   * are items they told Rook they are wearing.
   */
  _applyBuild(build, source, xml) {
    const old = this.build;
    this._setEngineBuild(xml);
    const sameFile = Boolean(source && this.buildSource && source.kind === 'file' && this.buildSource.kind === 'file' && source.path === this.buildSource.path);
    const sameCharacter = Boolean(
      old && old.character && build.character &&
      old.character.className === build.character.className &&
      old.character.ascendancy === build.character.ascendancy,
    );
    const update = sameFile || (sameCharacter && this.buildSource && source && this.buildSource.kind === source.kind);
    const gearChanged = this._gearSignature(old) !== this._gearSignature(build);
    // What was worn, to tell afterwards whether the change put an upgrade on.
    // Leaving one build for another: file its hand-set weights so they are there on the way back.
    if (!update) this._stashWeights();
    this.weightHistory = [];

    build.importedAt = this.now();
    this.build = build;
    this.buildSource = { kind: 'code', ...(source || {}), at: this.now() };
    this.pendingBuild = null;
    // The game's log names a character only when it levels. A build for another character (another class,
    // or simply not an update of the one held) means the name and level last heard belong to someone else.
    // A build file often lags the character by a few levels; one more than twenty levels behind the level
    // last heard is taken for another character of the same class.
    const heard = this.tracker.character;
    const theirs = build.character || {};
    const otherClass = Boolean(heard && heard.className && theirs.className && heard.className !== theirs.className);
    const farBelow = Boolean(heard && Number.isFinite(heard.level) && Number.isFinite(theirs.level) && heard.level - theirs.level > OTHER_CHARACTER_GAP);
    if (heard && (!update || otherClass || farBelow)) this.tracker.character = null;
    if (!update) {
      this.overrides = {};
      this.categoryOverrides = {};
      // What was said about another character's slots and items does not carry over.
      this.slotUse = {};
      this.keep = {};
      this.killer = null; // what kept killing another character
    }
    if (!update || gearChanged) this.tradeState.results = {};
    let restored = false;

    if (update && this.weightsCustom) {
      // Keep the player's numbers; just make room for stats on new gear.
      const custom = this.weights;
      const unlinked = this.unlinked;
      this._resetWeights(this.style, false);
      // A weight Rook put to nothing because the build's main skill gets nothing from it (levels for skills it
      // does not use) stays at nothing, unless the player gave that stat a number of their own: one still at the
      // figure Rook first suggested was never theirs.
      const suggested = (this.style && this.data.presets.styles[this.style] && this.data.presets.styles[this.style].weights) || {};
      const unfit = Object.keys(this.weights).filter((key) => this.weights[key] === 0 && suggested[key] > 0 && custom[key] === suggested[key]);
      this.weights = { ...this.weights, ...custom };
      for (const key of unfit) this.weights[key] = 0;
      this.unlinked = unlinked;
      for (const group of this._links()) {
        const values = group.keys.filter((k) => k in this.weights).map((k) => this.weights[k]);
        if (values.some((v) => v !== values[0])) this.unlinked[group.id] = true;
      }
    } else {
      this._resetWeights(null, false);
      this.weightsCustom = false;
      // A build Rook has seen before gets back the weights set for it then.
      const kept = update ? null : this.weightSets[this._weightSetKey(build, this.buildSource)];
      if (kept && kept.weights) {
        this.weights = { ...this.weights, ...kept.weights };
        if (kept.style && this.data.presets.styles[kept.style]) this.style = kept.style;
        this.unlinked = { ...(kept.unlinked || {}) };
        for (const group of this._links()) {
          const values = group.keys.filter((k) => k in this.weights).map((k) => this.weights[k]);
          if (values.some((v) => v !== values[0])) this.unlinked[group.id] = true;
        }
        this.weightNotes = ['These are the weights you set for this build before.'];
        this.weightsCustom = true;
        restored = true;
      }
    }
    this.lastComparison = null;
    this.lastUnseen = false;

    this._save();
    this._changed();
    return { slots: Object.keys(build.equipped).length, warnings: build.warnings, update, gearChanged, ...(restored ? { weightsRestored: true } : {}) };
  }

  // ------------------------------------------- Path of Building's calculator

  _setEngineBuild(xml) {
    this.engineXml = typeof xml === 'string' && xml.trim() ? xml : null;
    this.engineKey = this.engineXml ? engineKeyOf(this.engineXml) : null;
    this.engineAsk = null;
  }

  /** The build's XML for the calculator, with its mark: for the shell to keep across a restart. Null for a typed or sample build. */
  engineBuild() {
    return this.engineXml ? { key: this.engineKey, xml: this.engineXml } : null;
  }

  /** After a restart: take back the XML of the build already held, if it is that build's. */
  restoreEngineBuild(xml) {
    const text = typeof xml === 'string' ? xml : '';
    const from = this.buildSource && this.buildSource.kind;
    if (!this.build || this.build.typed || (from !== 'code' && from !== 'file') || !this.engineKey || !text.trim() || engineKeyOf(text) !== this.engineKey) return false;
    this.engineXml = text;
    return true;
  }

  /** What the player has told Rook they wear in place of what the build file says, as text Path of Building reads. */
  _engineWorn() {
    return GEAR_SLOTS.filter((s) => this.overrides[s.key]).map((s) => ({ slot: s.pob, item: itemTextForPob(this.overrides[s.key]) }));
  }

  /**
   * The slot the calculator tries the copied item in. It is the slot Rook compared it with, except for a
   * weapon Rook weighed against the off hand: one that takes both hands can only go in the main hand, and a
   * one-handed weapon cannot go beside a weapon that takes both (then nothing is asked).
   */
  _engineSlot(slotKey) {
    const info = classInfo(this.lastItem && this.lastItem.itemClass);
    if (slotKey === 'weapon2' && info && info.family === 'weapon') {
      if (info.twoHanded) return 'weapon1';
      const main = this._mainHandInfo();
      if (main && main.twoHanded) return null;
    }
    return slotKey;
  }

  /**
   * What to ask Path of Building's calculator about the item last copied, or null when there is nothing to ask:
   * no build from Path of Building, nothing worn to compare with, or the Crafting coach has the item.
   * @returns {{copyId: number, key: string, xml: string, worn: {slot: string, item: string}[], item: string, slot: string}|null}
   */
  engineRequest() {
    const ask = this.engineAsk;
    if (!ask || !this.engineXml || !this.lastComparison || !this.lastItemText || !SLOT_BY_KEY[ask.slot]) return null;
    const slot = this._engineSlot(ask.slot);
    if (!slot) return null;
    const worn = this._engineWorn();
    return { copyId: ask.copyId, key: `${this.engineKey}|${engineKeyOf(JSON.stringify(worn))}`, xml: this.engineXml, worn, item: this.lastItemText, slot: SLOT_BY_KEY[slot].pob };
  }

  /**
   * The calculator's answer for a request. Dropped when it is no longer about the item on show (another item
   * was copied, the build changed, what is worn changed), or when a number in it is not sound.
   * @returns {boolean} whether a sentence was put on the Compare tab
   */
  setEngineVerdict(copyId, key, result) {
    const now = this.engineRequest();
    if (!now || now.copyId !== copyId || now.key !== key) return false;
    // Where the calculator's slot is not the one Rook's own verdict is about, the sentence names it.
    const slot = this._engineSlot(this.engineAsk.slot);
    const sentence = engineSentence(result, slot !== this.engineAsk.slot ? { inPlaceOf: SLOT_BY_KEY[slot].label } : {});
    if (!sentence) return false;
    this.lastComparison.engine = { text: sentence.text, tone: sentence.tone };
    this._changed();
    return true;
  }

  /** Import a Path of Building code. */
  importBuild(code) {
    let build;
    try {
      build = importBuild(code);
    } catch (err) {
      throw userError(err.message);
    }
    this.lastBuildKey = buildKey(code);
    return this._applyBuild(build, { kind: 'code' }, engineXmlOf(code));
  }

  /**
   * A build from a few numbers the player reads off the character sheet in game: enough for the checklist
   * within a minute, with no other program. What Rook has not been shown (the gear) he does not guess at.
   * @param {{level: number, life: number, fire: number, cold: number, lightning: number, style?: string}} p
   */
  typeBuild(p) {
    const n = (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? Number(v) : NaN);
    const level = Math.round(n(p && p.level));
    const life = Math.round(n(p && p.life));
    const res = ['fire', 'cold', 'lightning'].map((k) => Math.round(n(p && p[k])));
    if (!(level >= 1 && level <= 100)) throw userError('Your level is a number from 1 to 100.');
    if (!(life >= 1 && life <= 100000)) throw userError('Life is the red number on your character sheet: type it as it shows.');
    if (res.some((r) => !Number.isFinite(r) || r < -200 || r > 400)) throw userError('Each Resistance is a number like 32 or -10, as your character sheet shows it.');
    // A Resistance at its maximum shows the full figure in brackets beside it: typed in, what is past the maximum
    // is kept, so the next act's penalty comes off that and not off the maximum.
    const stats = { Life: life };
    ['FireResist', 'ColdResist', 'LightningResist'].forEach((key, i) => {
      stats[key] = Math.min(res[i], RESIST_CAP);
      if (res[i] > RESIST_CAP) stats[`${key}OverCap`] = res[i] - RESIST_CAP;
    });
    const old = this.build && this.build.typed ? this.build : null;
    // The numbers are as the game shows them now, so they carry the penalty of the part of the campaign reached:
    // further on, the game takes more, and so does Rook.
    const build = {
      game: 'poe2',
      character: { level, className: null, ascendancy: null },
      stats,
      equipped: {},
      // The penalty the numbers carry is settled in _penalty(), once the game's log says which act this is.
      config: {},
      warnings: [],
      typed: { at: this.now() },
    };
    const style = p && typeof p.style === 'string' && this.data.presets.styles[p.style] ? p.style : old ? this.style : null;
    const state = this._applyBuild(build, { kind: 'typed' });
    if (style && style !== this.style) this._resetWeights(style, false);
    this._penalty(); // anchors the numbers to the act, when it is known
    this._save();
    return state;
  }

  /**
   * Import the XML of a saved Path of Building file, which Rook then follows:
   * the shell calls this again each time Path of Building saves the file.
   * @param {string} xml
   * @param {{path: string, name: string}} file
   * @param {{announce?: boolean}} [opts] announce: say so beside Rook (used when the file changed on its own)
   */
  importBuildFile(xml, file, opts = {}) {
    let build;
    try {
      build = importBuildXml(xml);
    } catch (err) {
      throw userError(err.message);
    }
    // savedAt: when the file itself was last written, where the shell could tell.
    const result = this._applyBuild(build, { kind: 'file', path: file.path, name: file.name, ...(Number.isFinite(file.savedAt) ? { savedAt: file.savedAt } : {}) }, String(xml || '').replace(/^\uFEFF/, ''));
    if (opts.announce) {
      this.emit({
        type: 'item',
        spoken: false,
        ack: {
          title: 'Build updated',
          sub: file.name,
          text: result.gearChanged ? 'Your gear changed in Path of Building, so old search results were cleared.' : 'Read again from Path of Building. Your gear is the same.',
          tone: 'info',
        },
        cursor: null,
      });
    }
    return result;
  }

  /** The followed build file could not be read; keep the build already loaded and say so. */
  setBuildProblem(message) {
    if (!this.buildSource || this.buildSource.kind !== 'file') return;
    const problem = message ? String(message) : null;
    if ((this.buildSource.problem || null) === problem) return;
    this.buildSource = { ...this.buildSource, problem };
    this._changed();
  }

  /** Stop following a build file (the build itself stays loaded). */
  unfollowBuild() {
    if (this.buildSource && this.buildSource.kind === 'file') {
      this.buildSource = { kind: 'code', at: this.buildSource.at };
      this._save();
      this._changed();
    }
  }

  /**
   * A Path of Building code has turned up on the clipboard. Rook offers to
   * import it; nothing is imported until the player says yes.
   * @returns {boolean} true if it really was a build and an offer was made
   */
  offerBuild(code, opts = {}) {
    const key = buildKey(code);
    if (key === this.lastBuildKey && !opts.again) return false; // this exact code was already offered or imported
    let build;
    try {
      build = importBuild(code);
    } catch (_) {
      return false; // looked like a code, was not one
    }
    this.lastBuildKey = key;
    const c = build.character || {};
    const who = [c.ascendancy || c.className, c.level ? `level ${c.level}` : null].filter(Boolean).join(', ') || 'a build';
    this.pendingBuild = { code, at: this.now(), who };
    this._changed();
    this._crow(this.brain.handle({ type: 'build', who, key, have: Boolean(this.build), again: Boolean(opts.again) }));
    return true;
  }

  /** The build code waiting on the clipboard, taken as the guide to gear towards and not as the player's own build. */
  async importPendingGuide() {
    if (!this.pendingBuild) throw userError('There is no build waiting. Copy the code again.');
    const result = await this.importGuide(this.pendingBuild.code);
    this.pendingBuild = null;
    this._changed();
    return result;
  }

  importPendingBuild() {
    if (!this.pendingBuild) throw userError('There is no build waiting. Copy the code in Path of Building again.');
    return this.importBuild(this.pendingBuild.code);
  }

  dismissPendingBuild() {
    this.pendingBuild = null;
    this._changed();
  }

  /** A made-up character and gear, to look around with before bringing a real build. */
  importSample() {
    if (!this.data.sampleBuild) throw userError('This copy of Rook has no sample build.');
    let build;
    try {
      build = importBuildXml(this.data.sampleBuild);
    } catch (err) {
      throw userError(err.message);
    }
    return this._applyBuild(build, { kind: 'sample' });
  }

  forgetBuild() {
    this._setEngineBuild(null);
    this._stashWeights();
    this.weightHistory = [];
    this.build = null;
    this.buildSource = null;
    this.pendingBuild = null;
    this.overrides = {};
    this.categoryOverrides = {};
    this.slotUse = {};
    this.keep = {};
    this.killer = null;
    this.tradeState.results = {};
    this._resetWeights(null, false);
    this.weightsCustom = false;
    this._save();
    this._changed();
  }

  /** Set one stat's weight. Stats in a linked group move together. */
  setWeight(key, value) {
    const n = Number(value);
    if (!key || !Number.isFinite(n)) throw userError('Weights must be numbers.');
    // A stat Rook has never met is taken on only while there is room: the list is saved with everything else.
    if (!(key in this.weights) && (key.length > 200 || Object.keys(this.weights).length >= MAX_WEIGHTS)) throw userError('That is not a stat Rook can weigh.');
    const weight = Math.max(-1000, Math.min(1000, Math.round(n * 100) / 100));
    this._rememberWeights();
    const group = this._links().find((g) => g.keys.includes(key) && !this.unlinked[g.id]);
    const next = { ...this.weights };
    for (const k of group ? group.keys.filter((x) => x in this.weights || x === key) : [key]) next[k] = weight;
    this.weights = next;
    this.weightsCustom = true;
    this._rerankDeals();
    this._save();
    this._changed();
  }

  /** Link or unlink a group of stats. Linking gives them all the heaviest weight among them. */
  setLink(groupId, linked) {
    const group = this._links().find((g) => g.id === groupId);
    if (!group) throw userError('Unknown group of stats.');
    this._rememberWeights();
    if (linked) {
      const keys = group.keys.filter((k) => k in this.weights);
      const top = keys.reduce((m, k) => Math.max(m, this.weights[k]), 0);
      const next = { ...this.weights };
      for (const k of keys) next[k] = top;
      this.weights = next;
      delete this.unlinked[groupId];
      this._rerankDeals();
    } else {
      this.unlinked[groupId] = true;
    }
    this.weightsCustom = true;
    this._save();
    this._changed();
  }

  resetWeights(style) {
    this._rememberWeights();
    this.weightsCustom = false;
    this._resetWeights(style || null);
    this._rerankDeals();
    this._changed();
  }

  // ------------------------------------------------------------------- coach

  /** Whether the recipe that is running turns a Magic item Rare with an Essence. */
  _essenceRunning() {
    const recipe = this.coach.active ? this._recipe(this.coach.recipeId) : null;
    return Boolean(recipe && (recipe.rules || []).some((rule) => rule.use === 'Essence'));
  }

  /**
   * Count what was used on the item since it was last copied. Rook only ever sees the item as the
   * player copies it, so this is worked out from the difference: see src/core/craft-cost.js.
   */
  _trackCraft(item) {
    // A count is kept across a restart, but not for ever: after a week it is let go.
    if (this.craft && Number.isFinite(this.craft.at) && this.now() - this.craft.at > CRAFT_KEPT_MS) this.craft = null;
    const before = this.craft ? JSON.stringify([this.craft.orbs, this.craft.atLeast]) : '';
    this._countCraft(item);
    if (this.craft && this.craft.orbs.length) this.craft.at = this.now();
    if ((this.craft ? JSON.stringify([this.craft.orbs, this.craft.atLeast]) : '') !== before) this._save();
  }

  _countCraft(item) {
    if (!stateOf(item)) {
      // A plain Ctrl+C copy of the same item says too little to count from; the count so far stands. If it
      // shows more than was counted, something was done since that Rook cannot name: "at least".
      if (this.craft && sameCopy(this.craft.item, item)) {
        if (this.craft.orbs.length && copyShowsMore(this.craft.item, item)) this.craft.atLeast = true;
        return;
      }
      this.craft = { item, orbs: [], atLeast: false };
      return;
    }
    // From a white item a step is only counted while a recipe is running: then the player is crafting on it,
    // and it is not just another drop of the same base being looked at.
    const step = this.craft ? stepsBetween(this.craft.item, item, { essence: this._essenceRunning(), fromNormal: this.coach.active }) : null;
    if (!step) {
      this.craft = { item, orbs: [], atLeast: false };
      return;
    }
    for (const used of step.orbs) {
      const had = this.craft.orbs.find((o) => o.name === used.name);
      if (had) had.count += used.count;
      else this.craft.orbs.push({ ...used });
    }
    this.craft.atLeast = this.craft.atLeast || step.atLeast;
    this.craft.item = item;
  }

  /** Start the count again for the item last copied: for when Rook took two like items for one. */
  craftReset() {
    this.craft = this.lastItem ? { item: this.lastItem, orbs: [], atLeast: false } : null;
    this._save();
    this._changed();
  }

  /**
   * What the item last copied has cost so far, what the next orb costs, and what filling
   * every empty Modifier would cost. Null when there is nothing worth saying: an item
   * the coach would not craft on, with nothing spent on it.
   *
   * @param {object|null} first the coach's reading of the item (coachVerdict)
   */
  _craftCost(first) {
    const item = this.lastItem;
    if (!item || !Object.keys(pricesOf(this.data.orbPrices)).length) return null;
    const advice = this.coach.active && this.coach.item === item ? this.coach.advice : null;
    // Going on means the coach names an orb to use. "Stop here" with no orb named has no cost of going on.
    const use = advice ? (['act', 'decide'].includes(advice.status) ? advice.use : null) : first && first.verdict === 'craft' ? first.use : null;
    const going = Boolean(use);
    // A plain copy of the item being counted adds nothing to the count, and takes nothing from it.
    const tracked = this.craft && (this.craft.item === item || (!stateOf(item) && sameCopy(this.craft.item, item)));
    const counted = tracked && this.craft.orbs.length ? this.craft : null;
    if (!going && !counted) return null;

    const book = priceBook(this.data.orbPrices, this.settings, this.now());
    let spent = null;
    if (counted) {
      const c = costOf(counted.orbs, book);
      spent = { ...c, atLeast: counted.atLeast, say: `Spent so far: ${counted.atLeast ? 'at least ' : ''}${sayAmount(c.total)} (${sayOrbs(c.orbs)}).` };
    }
    let next = null;
    let finish = null;
    let needAdvanced = false;
    if (going) {
      const each = book.each[use] || null;
      next = { name: use, each, say: each ? `The next orb costs ${sayAmount(each)}.` : `Rook has no price for ${use}.` };
      const left = toFinish(item, { essence: this._essenceRunning() && item.rarity !== 'Rare' });
      if (left && left.length) {
        const c = costOf(left, book);
        const gap = c.unpriced.length ? `, not counting ${c.unpriced.join(' or ')}, which Rook has no price for` : '';
        finish = { ...c, say: `Filling every empty Modifier costs ${sayAmount(c.total)}${spent ? ' more' : ''}${gap}.` };
      }
      // A plain copy cannot be counted from; an item with no room left simply has nothing to fill.
      needAdvanced = !stateOf(item);
    }
    const list = Object.keys(book.shipped).map((name) => ({ name, each: book.each[name], shipped: book.shipped[name], yours: book.yours.includes(name), ...(RATE_FOR[name] ? { rate: RATE_FOR[name] } : {}) }));
    return {
      spent,
      next,
      finish,
      needAdvanced,
      prices: {
        asOf: book.asOf,
        league: book.league,
        source: book.source,
        old: book.old,
        otherLeague: book.otherLeague,
        stale: book.stale,
        yours: list.filter((orb) => orb.yours).length,
        allYours: book.allYours,
        list,
      },
    };
  }

  /**
   * Craft or buy: the cost of going on with this item against the cheapest listing Rook has
   * found that beats what is worn in its slot. What is already spent is left out on purpose:
   * it is gone whichever way the player goes.
   */
  _craftOrBuy(cost) {
    if (!cost || !(cost.next || cost.finish) || !this.lastSlot) return null;
    const slot = SLOT_BY_KEY[this.lastSlot];
    if (!slot) return null;
    // Going on costs the fill; or, when the next orb is not part of filling it (a Chaos Orb), that orb.
    const fill = cost.finish && !cost.finish.unpriced.length && cost.finish.total > 0 ? cost.finish : null;
    const nextInFill = Boolean(fill && cost.next && fill.orbs.some((o) => o.name === cost.next.name));
    const ahead = fill && (nextInFill || !cost.next || !cost.next.each)
      ? { total: fill.total, kind: 'fill' }
      : cost.next && cost.next.each
        ? { total: cost.next.each, kind: 'next' }
        : null;
    if (!ahead) return null;

    // "Ring 2" is Rook's name for a slot, not the player's for a ring.
    const label = slot.label.toLowerCase().replace(/\s+\d+$/, '');
    const base = { slot: slot.key, label, price: null, priceText: null, at: null, verdict: null, ahead: ahead.total, headline: 'Craft or buy?' };
    const result = this.tradeState.results[slot.key];
    if (!result || !Array.isArray(result.deals) || (!result.at && !result.error)) {
      return { ...base, state: 'none', say: `Rook has not searched the market for your ${label} yet, so he cannot say whether buying is cheaper.` };
    }
    const better = result.deals.filter((d) => d.upgrade);
    // A search that failed, or stopped part way without finding anything better, has not shown there is nothing.
    if (result.error || ((result.partial || result.stopped) && !better.length)) {
      return { ...base, state: 'none', say: `Rook’s last search for your ${label} did not finish, so he cannot say whether buying is cheaper.` };
    }
    if (!better.length) {
      return { ...base, at: result.at, state: 'nothing', verdict: 'craft', headline: 'Rook found nothing better for sale.', say: `Rook’s last search found nothing better than your ${label}, so crafting is the way to try.` };
    }
    const priced = better.filter((d) => Number.isFinite(d.cost)).sort((a, b) => a.cost - b.cost);
    if (!priced.length) {
      return { ...base, at: result.at, state: 'unpriced', say: `Upgrades for your ${label} are listed, but priced in a currency you have set no rate for. Set it under Exchange rates in the Gear checker.` };
    }
    const cheapest = priced[0];
    // The same price either way goes to buying: what is bought is certain, what is crafted is not.
    const buy = cheapest.cost <= ahead.total;
    // The answer first, then the two figures it rests on. Either way the player is told the craft is a gamble.
    const say = buy
      ? `An upgrade for your ${label} is listed from ${cheapest.priceText}. ${ahead.kind === 'fill' ? `Filling this one costs ${sayAmount(ahead.total)}, and what it rolls is chance.` : `The next orb alone costs ${sayAmount(ahead.total)}.`}`
      : `The cheapest upgrade for your ${label} Rook found costs ${cheapest.priceText}. ${ahead.kind === 'fill' ? 'Filling this one' : 'The next orb'} costs ${sayAmount(ahead.total)}, though what it rolls is chance.`;
    return { ...base, at: result.at, state: 'found', price: cheapest.cost, priceText: cheapest.priceText, verdict: buy ? 'buy' : 'craft', headline: buy ? 'Buying is cheaper.' : 'Crafting is cheaper.', say };
  }

  /**
   * The Crafting coach's plan for the item last copied (src/core/craft-plan.js), with what is
   * already spent on it. Worked out once for each item, build and set of prices.
   */
  /** The orb prices in use, for the page where they can be changed. */
  _priceList() {
    if (!Object.keys(pricesOf(this.data.orbPrices)).length) return null;
    const book = priceBook(this.data.orbPrices, this.settings, this.now());
    const list = Object.keys(book.shipped).map((name) => ({ name, each: book.each[name], shipped: book.shipped[name], yours: book.yours.includes(name), ...(RATE_FOR[name] ? { rate: RATE_FOR[name] } : {}) }));
    return { asOf: book.asOf, league: book.league, source: book.source, old: book.old, otherLeague: book.otherLeague, stale: book.stale, yours: list.filter((orb) => orb.yours).length, allYours: book.allYours, list };
  }

  _craftPlan() {
    const item = this.lastItem;
    if (!item) return null;
    if (!this.data.crafting) return { kind: 'cannot', headline: 'Rook has no plan for this one.', why: 'His crafting data did not load. Reinstalling Rook puts it back.', steps: [], total: null, stop: null, detail: null };
    const copyKeys = this.brain._copyKeys();
    const key = JSON.stringify([this.settings.orbPrices || {}, this.settings.rates || {}, this._level(), copyKeys]);
    const memo = this._craftMemo;
    if (memo && memo.item === item && memo.weights === this.weights && memo.key === key) return memo.plan;
    const book = priceBook(this.data.orbPrices, this.settings, this.now());
    const plan = planFor(item, { data: this.data.crafting, weights: this.build ? this.weights : null, book, level: this._level(), copyKeys });
    this._craftMemo = { item, weights: this.weights, key, plan };
    return plan;
  }

  /**
   * "Choose the Modifiers you want" for the item last copied: what can be picked on it, and for the
   * picks given the most reliable way to each (src/core/craft-wanted.js). Nothing is kept: the page
   * holds the picks and asks again when they change.
   *
   * @param {string[]} [picks] ids of the Modifiers wanted, in the order picked
   */
  craftWanted(picks) {
    const item = this.lastItem;
    if (!item || !this.data.crafting) return null;
    const book = priceBook(this.data.orbPrices, this.settings, this.now());
    const list = Array.isArray(picks) ? picks.filter((p) => typeof p === 'string').slice(0, 6) : [];
    return wantedFor(item, { data: this.data.crafting, weights: this.build ? this.weights : null, book, level: this._level(), copyKeys: this.brain._copyKeys() }, list);
  }

  /**
   * What to craft next: the weakest piece worn (armour and jewellery: weapons are scored apart),
   * the best base of its kind the character can wear, and the plan for building one from scratch.
   */
  _nextCraft() {
    if (!this.data.crafting || !this.build) return null;
    const start = this._start(true);
    if (!start || !start.slot) return null;
    const slot = SLOT_BY_KEY[start.slot];
    const worn = this._equipped(start.slot);
    const level = this._level();
    const base = baseForSlot(start.slot, worn, level, this.data.crafting);
    if (!slot || !base) return null;
    const book = priceBook(this.data.orbPrices, this.settings, this.now());
    const blank = { rarity: 'Normal', itemClass: null, name: base.name, baseType: base.name, itemLevel: Number.isFinite(level) ? level : null, mods: [], flags: {} };
    const plan = planFor(blank, { data: this.data.crafting, weights: this.weights, book, level });
    const label = slot.label.replace(/\s+\d+$/, '');
    return {
      slot: start.slot,
      label,
      why: start.kind === 'found'
        ? `The biggest upgrade Rook has found is for your ${label.toLowerCase()}.`
        : `Your ${label.toLowerCase()} gives your build the least of anything you wear.`,
      wearing: worn ? worn.name || worn.baseType : null,
      base: base.name,
      baseLevel: base.level,
      itemLevel: Number.isFinite(level) ? level : null,
      plan: { headline: plan.headline, why: plan.why, steps: plan.steps, total: plan.total },
    };
  }

  _recipe(id) {
    return this.data.recipes.recipes.find((r) => r.id === id) || null;
  }

  coachStart(recipeId) {
    const recipe = this._recipe(recipeId);
    if (!recipe) throw userError('That recipe does not exist.');
    this.coach = { active: true, recipeId, advice: null, item: null };
    let actions = [];
    if (this.lastItem) {
      this.coach.item = this.lastItem;
      this.coach.advice = advise(recipe, this.lastItem, this.weights);
      actions = this.brain.handle({ type: 'craft', advice: this.coach.advice });
    }
    this._changed();
    this._crow(actions);
  }

  coachStop() {
    this.coach = { active: false, recipeId: null, advice: null, item: null };
    this._changed();
  }

  // --------------------------------------------------------------------- log

  setLogStatus(path, found) {
    this.log = { path: path || '', found: Boolean(found) };
    this._changed();
  }

  /**
   * New lines from Client.txt.
   * @param {string[]} lines
   * @param {{silent?: boolean}} [opts] silent: catching up on old lines at start-up
   */
  onLogLines(lines, opts = {}) {
    let changed = false;
    const actions = [];
    const penaltyBefore = this._penalty();
    const needsBefore = JSON.stringify(this._needs());
    for (const line of lines) {
      const parsed = parseLine(line);
      if (!parsed) continue;
      const previousLevel = this.tracker.character ? this.tracker.character.level : null;
      for (const ev of this.tracker.feed(parsed)) {
        changed = true;
        if (ev.type === 'levelup') this._nameLearned();
        if (ev.type === 'zone' || ev.type === 'levelup') this._noteStage();
        if (opts.silent) {
          if (ev.type === 'zone') this.brain.inTown = Boolean(ev.area.town);
          continue;
        }
        actions.push(...this._onLogEvent(ev, previousLevel));
        if (ev.type === 'levelup' || ev.type === 'death' || ev.type === 'reward') this.emit({ type: 'mood', mood: ev.type });
      }
    }
    if (changed && !opts.silent) actions.push(...this._raiseSwitchDue());
    if (changed) {
      const penaltyNow = this._penalty();
      if ((penaltyBefore ? penaltyBefore.game : null) !== (penaltyNow ? penaltyNow.game : null)) this._penaltyMoved();
      // The targets move with the campaign even where the penalty does not: what was found is scored afresh.
      else if (JSON.stringify(this._needs()) !== needsBefore) this._rerankDeals();
      this._changed();
    }
    this._crow(actions);
  }

  _onLogEvent(ev, previousLevel) {
    switch (ev.type) {
      case 'zone': {
        const character = this.tracker.character;
        // Walking out of town: Rook's window is put away so the view is clear.
        if (this.settings.tidy !== false && !ev.area.town && (!ev.previous || ev.previous.town)) this.emit({ type: 'tidy' });
        // The brain hears about the zone first: whether this is town decides if the game's news waits.
        // Areas with rewards that Rook saw the character enter: only those can later be called passed.
        const here = this.levelGuide.zone(ev.area.code, ev.area.name);
        if (here && (here.rewards || []).length) {
          const key = this._characterKey();
          const seen = this.zonesSeen[key] || (this.zonesSeen[key] = []);
          if (!seen.includes(here.code)) {
            seen.push(here.code);
            this._save();
          }
        }
        const said = this.brain.handle({
          type: 'zone',
          area: ev.area,
          previous: ev.previous || null,
          firstVisit: ev.firstVisit,
          pending: this.levelGuide.pendingRewards(ev.area.code, ev.area.name, this._done()),
          gap: ev.area.town ? { state: 'unknown', diff: 0 } : LevelingGuide.levelGap(character ? character.level : null, ev.area.level),
        });
        if (ev.area.town) {
          // The first thing on the checklist that fails, once for each part of the campaign.
          const list = this._checklist();
          if (list && list.next) {
            said.push(...this.brain.handle({ type: 'check', id: list.next.id, stage: list.stage.id, label: list.next.label, text: list.next.text }));
          }
          const passed = this._passed();
          if (passed.length) {
            const acts = [...new Set(passed.map((r) => r.act))];
            said.push(...this.brain.handle({ type: 'passed', count: passed.length, act: acts.length === 1 ? acts[0] : 'earlier acts', names: passed.map((r) => `${r.zone}: ${r.reward}`) }));
          }
        }
        return said;
      }
      case 'levelup': {
        const from = Number.isFinite(previousLevel) ? previousLevel : ev.level - 1;
        const said = this.brain.handle({ type: 'levelup', level: ev.level, unlocks: this.levelGuide.flaskUnlocks(from, ev.level) });
        // A piece of the build guide that this level makes wearable, if it is not worn already.
        const fits = newlyWearable(this.guide, from, ev.level).filter((p) => {
          const piece = this.guide.pieces.find((x) => x.slot === p.slot);
          return !(piece.key && sameUnique(this._equipped(p.slot), piece.item));
        });
        if (fits.length) said.push(...this.brain.handle({ type: 'guide', level: ev.level, pieces: fits }));
        return said;
      }
      case 'death': {
        const said = this.brain.handle({ type: 'death', deaths: ev.deaths });
        // Dying again and again in one place: once, Rook asks what is doing it (unless he has been told).
        const code = ev.area && ev.area.code ? ev.area.code : this.tracker.area && this.tracker.area.code ? this.tracker.area.code : null;
        if (code !== this.areaDeaths.code) this.areaDeaths = { code, n: 0, asked: false };
        // Until the log has named the character, a death in it may be anyone's nearby: not counted towards the question.
        if (!this.tracker.character) return said;
        this.areaDeaths.n += 1;
        const after = this.data.killers && Number.isFinite(this.data.killers.askAfter) ? this.data.killers.askAfter : 3;
        if (this.build && !this.killer && !this.areaDeaths.asked && this.areaDeaths.n >= after && this._killerKinds().length) {
          this.areaDeaths.asked = true;
          const ask = this.brain.handle({ type: 'killerAsk', deaths: this.areaDeaths.n });
          // The question takes the place of the passing remark: one line at a time.
          if (ask.length) return ask;
        }
        return said;
      }
      case 'reward': {
        const reward = this.levelGuide.matchReward(ev.text, ev.area ? ev.area.code : null, this._done());
        if (!reward) return [];
        this._markReward(reward.id, true);
        const said = this.brain.handle({ type: 'reward', reward });
        return said;
      }
      default:
        return [];
    }
  }

  /**
   * Rewards left behind: in an area Rook saw the character enter, not taken,
   * and in a part of the campaign the character has since moved on from.
   */
  _passed() {
    const area = this.tracker.area;
    const order = Object.keys(this.data.leveling.acts || {});
    const now = area ? order.indexOf(area.act) : -1;
    if (now < 0) return [];
    const seen = new Set(this.zonesSeen[this._characterKey()] || []);
    const done = new Set(this._done());
    return this.levelGuide.allRewards()
      .filter((r) => seen.has(r.code) && !done.has(r.id))
      .map((r) => ({ id: r.id, what: r.what, reward: r.reward, zone: r.zone, actId: actOfCode(r.code) }))
      .filter((r) => order.indexOf(r.actId) >= 0 && order.indexOf(r.actId) < now)
      .map((r) => ({ ...r, act: this.data.leveling.acts[r.actId] }));
  }

  _markReward(id, done) {
    const key = this._characterKey();
    const set = new Set(this.rewardsDone[key] || []);
    if (done) set.add(id);
    else set.delete(id);
    this.rewardsDone[key] = [...set];
    this._save();
  }

  toggleReward(id) {
    const done = this._done().includes(id);
    this._markReward(id, !done);
    this._changed();
  }

  // ------------------------------------------------------------------- trade

  _requireTrade() {
    if (!this.trade) throw userError('Trade searches are not available in this copy of Rook.');
  }

  /**
   * Whether the player is signed in on the trade site, as far as the app can
   * tell. The site only runs weighted searches for a signed-in account.
   * @param {{signedIn: boolean|null}} info
   */
  setAuth(info) {
    const signedIn = info && (info.signedIn === true || info.signedIn === false) ? info.signedIn : null;
    if (signedIn !== this.auth.signedIn) {
      this.auth = { signedIn, weighted: 'unknown' };
      this.filterLimit = WEIGHTED_FILTERS;
    }
    this._changed();
    return this.auth;
  }

  /** weighted: the site ranks by the player's weights. plain: Rook scores what comes back. */
  _searchMode() {
    return this.auth.signedIn === true && this.auth.weighted !== 'refused' ? 'weighted' : 'plain';
  }

  async loadLeagues() {
    this._requireTrade();
    try {
      this.tradeState.leagues = await this.trade.leagues();
      this.tradeState.error = null;
    } catch (err) {
      this.tradeState.error = err.message;
    }
    this._changed();
    return this.tradeState.leagues;
  }

  async _stats() {
    if (this.statsIndex) return this.statsIndex;
    // Start from the built-in list, then lay the trade site's own list over it.
    const index = StatsIndex.fromSeed(this.data.seed);
    const cache = this.statsCache;
    if (cache && cache.seed && this.now() - cache.at < STATS_CACHE_DAYS * DAY) {
      index.absorb(StatsIndex.fromSeed(cache.seed));
      index.source = 'trade site (saved)';
    } else {
      try {
        const live = StatsIndex.fromApi(await this.trade.stats());
        if (!live.size) throw new Error('the stat list came back empty');
        index.absorb(live);
        index.source = 'trade site';
        this.statsCache = { at: this.now(), seed: live.toSeed() };
        this.statsStore.save(this.statsCache);
      } catch (_) {
        // Keep the built-in list; the live one is tried again next session.
      }
    }
    registerLabels(index.labels);
    this.statsIndex = index;
    this.tradeState.statsSource = this.statsIndex.source;
    return this.statsIndex;
  }

  /**
   * Fetch the trade site's stat list afresh. It is kept for a week between
   * fetches; after a patch (and above all at the 1.0 release) stat ids can
   * change, and a stale list would search by ids the site no longer has.
   */
  async refreshStats() {
    this._requireTrade();
    this.statsIndex = null;
    this.statsCache = null;
    const index = await this._stats();
    this._changed();
    if (index.source !== 'trade site') throw userError('The trade site did not send its stat list, so Rook is using the built-in one for now. Try again in a minute.');
    return { source: index.source, stats: index.size };
  }

  _rerankDeals() {
    for (const [slot, r] of Object.entries(this.tradeState.results)) {
      if (!r.listings) continue;
      const equipped = this._equipped(slot);
      r.deals = rankListings(r.listings, equipped, this.weights, this._rates().used, this._buildContext());
      r.tags = highlightDeals(r.deals);
      r.current = this._wornScore(equipped);
      r.rev = (r.rev || 0) + 1;
    }
  }

  _slotQuery(slotKey) {
    const slot = SLOT_BY_KEY[slotKey];
    if (!slot) throw userError('Unknown slot.');
    const equipped = this._equipped(slotKey);
    if (this._slotUse(slotKey).unused) throw userError(`The ${slot.label} slot is not in use.`);
    const category = this._categoryFor(slotKey);
    if (!category) throw userError(`Pick an item type for the ${slot.label} slot first.`);
    const info = classInfo(CLASS_BY_CATEGORY[category]);
    return { slot, equipped, category, local: Boolean(info && info.local) };
  }

  _filterOptions({ local, limit, category, equipped }) {
    return {
      local,
      limit,
      category,
      typical: this.data.presets.typical || {},
      worn: equipped ? equipped.stats.map((stat) => stat.key) : [],
    };
  }

  /** Store what has been found so far for a slot and tell the windows. */
  _publish(slotKey, work, equipped, partial) {
    const all = [...work.listings.values()];
    // Stats these listings carry that have no weight yet are added at nothing,
    // so they turn up on the Stat weights tab ready to be switched on.
    let room = MAX_SEEN_STATS - (this.seenStats || 0);
    for (const listing of all) {
      for (const stat of listing.item.stats || []) {
        if (room <= 0 || stat.key in this.weights) continue;
        this.weights[stat.key] = 0;
        this.seenStats = (this.seenStats || 0) + 1;
        room -= 1;
      }
    }
    const deals = rankListings(all, equipped, this.weights, this._rates().used, this._buildContext());
    this.tradeState.results[slotKey] = {
      at: this.now(),
      mode: work.mode,
      partial,
      stopped: Boolean(work.stopped), // the player stopped it early: what was read is not the whole market
      url: work.url,
      total: work.total,
      listings: all,
      deals,
      tags: highlightDeals(deals),
      current: this._wornScore(equipped),
      unresolved: work.unresolved,
      dropped: work.dropped,
      note: work.note,
      error: null,
    };
    if (this.tradeState.progress) this.tradeState.progress = { ...this.tradeState.progress, found: all.length };
    this._changed();
    return this.tradeState.results[slotKey];
  }

  /**
   * The most Strength, Dexterity and Intelligence an item may ask for, from
   * Path of Building's totals for the player's build. Null when they are not
   * known, the player has switched the limit off, or the site refused it.
   */
  _wearable() {
    if (this.settings.wearableOnly === false || this.attributeFilter === 'refused') return null;
    const stats = (this.build && this.build.stats) || {};
    const out = {};
    for (const [key, stat] of [['str', 'Str'], ['dex', 'Dex'], ['int', 'Int']]) {
      const n = Number(stats[stat]);
      if (Number.isFinite(n) && n > 0) out[key] = Math.floor(n);
    }
    return Object.keys(out).length === 3 ? out : null;
  }

  /** One search for one unique by name, cheapest first. */
  async _runUnique(slotKey, { wanted, category, work, equipped }) {
    this.tradeState.progress = { ...this.tradeState.progress, step: `Looking for ${wanted.name}`, pass: 1, passes: 1, found: 0 };
    this._changed();
    const budget = this._budget();
    const body = buildUniqueBody({ name: wanted.name, baseType: wanted.baseType, status: this.settings.tradeStatus, price: budget ? { max: budget.amount, currency: budget.currency } : null });
    const found = await this.trade.scout({
      league: this.settings.league,
      body,
      category,
      take: 20,
      onListings: (batch) => {
        for (const l of batch) work.listings.set(l.id, l);
        this._publish(slotKey, work, equipped, true);
        return !this.cancelScout;
      },
    });
    work.url = found.url;
    work.total = found.total;
    work.mode = 'plain';
    work.note = wanted.held
      ? `You keep ${wanted.name} in this slot, so Rook looked only for better copies of it.`
      : `The guide’s build runs on ${wanted.name}, so Rook looked for that item and nothing else.`;
  }

  async _runPasses(slotKey, { passes, filters, category, work, equipped }) {
    for (let i = 0; i < passes.length; i++) {
      if (this.cancelScout) break;
      const pass = passes[i];
      this.tradeState.progress = { ...this.tradeState.progress, step: `Looking for ${pass.label}`, pass: i + 1, passes: passes.length, found: work.listings.size };
      this._changed();
      // The search for a gap asks only for the stats that are short, each with its floor.
      const mine = pass.needKeys ? filters.filter((f) => f.weight > 0 && pass.needKeys.includes(f.key)).map((f) => ({ ...f, min: pass.mins[f.key] })) : filters;
      if (!mine.length) continue;
      const body = buildSearchBody({
        category,
        filters: mine,
        mode: work.mode,
        minScore: pass.minScore,
        minCount: pass.minCount,
        price: pass.price || null,
        maxLevel: this._level(),
        maxAttributes: work.attributes || null,
        uniques: this.settings.includeUniques !== false,
        status: this.settings.tradeStatus,
        sort: pass.sort,
      });
      let found;
      try {
        found = await this.trade.scout({
          league: this.settings.league,
          body,
          category,
          take: pass.take,
          onListings: (batch) => {
            for (const l of batch) work.listings.set(l.id, l);
            this._publish(slotKey, work, equipped, true);
            return !this.cancelScout;
          },
        });
      } catch (err) {
        // The search for a gap is an extra: if the site will not run it, the ordinary searches still do.
        // (A pause asked for by the site stops everything, as it always has.)
        if (pass.needKeys && err && err.name === 'TradeError' && err.status !== 429) continue;
        throw err;
      }
      // The slot's link and "the site found" count are the ordinary search's, not the narrow one for a gap.
      if (!work.url && !pass.needKeys) {
        work.url = found.url;
        work.total = found.total;
      }
    }
  }

  /**
   * Search the trade site for upgrades to one slot.
   *
   * Signed in, the site ranks listings by the player's weights. Signed out it
   * refuses that kind of search outright, so a simpler one is sent and the
   * listings are scored here. If the site calls a weighted search too complex
   * anyway, it is tried once more with fewer stats, and after that the simpler
   * search is used for the rest of the session rather than being refused again.
   *
   * @param {string} slotKey
   * @param {{quick?: boolean}} [opts] quick: one small search (used when checking every slot)
   */
  async scout(slotKey, opts = {}) {
    this._requireTrade();
    const { slot, equipped, category, local } = this._slotQuery(slotKey);
    if (this.tradeState.busy && !opts._partOfBatch) throw userError('A search is already running.');

    if (!opts._partOfBatch) {
      this.tradeState.busy = true;
      this.cancelScout = false;
    }
    this.tradeState.progress = { slot: slotKey, label: slot.label, step: 'Getting ready', found: 0 };
    this.tradeState.error = null;

    const work = { listings: new Map(), url: null, total: 0, mode: this._searchMode(), note: null, unresolved: [], dropped: 0, attributes: this._wearable() };
    let withoutAttributes = false; // asked again without the attribute limit after the site said no
    try {
      this._changed();
      // A slot kept for a unique is searched for that unique and nothing else:
      // to get it, or to find a better-rolled copy of it.
      const lock = this._lock(slotKey);
      const wanted = lock && lock.unique ? lock : null;
      if (wanted) await this._runUnique(slotKey, { wanted, category, work, equipped });
      const index = wanted ? null : await this._stats();
      let limit = this.filterLimit;
      for (let attempt = 0; !wanted; attempt++) {
        const { filters, unresolved, dropped } = resolveFilters(this._searchWeights(equipped, CLASS_BY_CATEGORY[category]), index, this._filterOptions({ local, limit, category, equipped }));
        work.unresolved = unresolved;
        work.dropped = dropped;
        const current = tradeComparableScore(equipped, filters);
        // The gaps this slot can help close, among the stats the search can ask for.
        const asked = new Set(filters.filter((f) => f.weight > 0).map((f) => f.key));
        const gaps = this._gaps(equipped, CLASS_BY_CATEGORY[category]).filter((g) => asked.has(g.key));
        // Low-level gear rolls small numbers: the floor a listing must reach is scaled to the character's level.
        const level = this._level();
        const share = Number.isFinite(level) ? Math.min(1, Math.max(0.15, level / 45)) : 1;
        const passes = planPasses({ mode: work.mode, current, budget: this._budget(), quick: Boolean(opts.quick), empty: !equipped, maxCount: this._statsToAsk(), needs: gaps, typical: this.data.presets.typical || {}, floor: needsConfig(this.data.needs).searchFloor * share });
        try {
          await this._runPasses(slotKey, { passes, filters, category, work, equipped });
          if (work.mode === 'weighted' && !this.cancelScout) {
            this.auth.weighted = 'ok';
            this.filterLimit = limit;
          }
          // The search went through once the attribute limit was left out: that limit was what the site refused.
          if (withoutAttributes && !this.cancelScout) {
            this.attributeFilter = 'refused';
            work.note = 'The trade site would not take a limit on Strength, Dexterity and Intelligence, so listings are limited by level only.';
          }
          break;
        } catch (err) {
          const tooComplex = err && err.code === 'complex' && work.mode === 'weighted';
          // The site turned the search down with attribute limits in it: ask once more without them, and stop sending them.
          // If that fails too, the refusal was about something else and the limit stays in use.
          if (!tooComplex && work.attributes && err && err.name === 'TradeError' && err.status === 400 && !work.listings.size) {
            work.attributes = null;
            withoutAttributes = true;
            attempt -= 1;
            continue;
          }
          if (!tooComplex || attempt >= 2) throw err;
          if (attempt === 0 && filters.length > MIN_WEIGHTED_FILTERS) {
            limit = Math.max(MIN_WEIGHTED_FILTERS, Math.floor(filters.length / 2));
            work.note = `The trade site called the search too complex, so Rook asked again with your ${limit} heaviest stats.`;
          } else {
            this.auth.weighted = 'refused';
            work.mode = 'plain';
            work.note = 'The trade site would not run a weighted search for this account, so Rook used a simpler search and scored the listings himself.';
          }
        }
      }

      // While levelling, cheap uniques the character can wear are looked for as well: they are what
      // players most often sell for low levels, and their worth is in Modifiers a stat search cannot see.
      const level = this._level();
      if (!wanted && !opts.quick && !this.cancelScout && this.settings.includeUniques !== false && Number.isFinite(level) && level <= LEVELLING_UNTIL) {
        try {
          this.tradeState.progress = { ...this.tradeState.progress, step: 'Looking for uniques you can wear', found: work.listings.size };
          this._changed();
          const budget = this._budget();
          await this.trade.scout({
            league: this.settings.league,
            body: buildWearableUniquesBody({ category, maxLevel: level, maxAttributes: work.attributes || null, status: this.settings.tradeStatus, price: budget ? { max: budget.amount, currency: budget.currency } : null }),
            category,
            take: 10,
            onListings: (batch) => {
              for (const l of batch) work.listings.set(l.id, l);
              this._publish(slotKey, work, equipped, true);
              return !this.cancelScout;
            },
          });
        } catch (err) {
          // The main search stands on its own; this one is an extra.
          if (err && err.name === 'TradeError' && err.status === 429) throw err;
        }
      }
      // Stopped by the player: what was read so far is kept and said to be part of a search, an earlier
      // result is left alone if nothing was read, and Rook does not call it "nothing found".
      if (this.cancelScout) {
        if (!work.listings.size) return this.tradeState.results[slotKey] || null;
        work.stopped = true;
        work.note = 'You stopped this search early: these are the listings read before then.';
        return this._publish(slotKey, work, equipped, false);
      }
      const result = this._publish(slotKey, work, equipped, false);
      if (!opts._partOfBatch) {
        const best = result.deals.find((d) => result.tags[d.id] === 'Best value') || result.deals.find((d) => d.upgrade) || null;
        const said = this.brain.handle({
          type: 'deal',
          deal: best,
          empty: !equipped,
          slotLabel: slot.label,
          gainText: best ? (best.gainPct !== null ? `${best.gainPct}%` : `${best.gain} points`) : '',
          priceText: best ? best.priceText : '',
        });
        this._crow(said);
      }
      return result;
    } catch (err) {
      const message = err && (err.userFacing || err.name === 'TradeError') ? err.message : 'The search failed unexpectedly.';
      const kept = work.listings.size ? this._publish(slotKey, work, equipped, false) : { at: this.now(), deals: [], listings: [], mode: work.mode };
      this.tradeState.results[slotKey] = { ...kept, error: message };
      this.tradeState.error = message;
      if (err && err.name === 'TradeError' && err.status === 429) throw err; // stop a batch on a rate limit
      if (!err || !(err.userFacing || err.name === 'TradeError')) throw err;
      return this.tradeState.results[slotKey];
    } finally {
      if (!opts._partOfBatch) {
        this.tradeState.busy = false;
        this.tradeState.progress = null;
      }
      this._changed();
    }
  }

  /**
   * A link that makes the trade site itself run the search for a slot, with
   * the budget and weights as they are now. Rook sends nothing for this: the
   * link carries the search. It is the weighted search when Rook is signed
   * in, and the simpler one (which the site runs for anyone) when he is not.
   */
  async browseUrl(slotKey) {
    this._requireTrade();
    const { equipped, category, local } = this._slotQuery(slotKey);
    const index = await this._stats();
    const { filters } = resolveFilters(this._searchWeights(equipped, CLASS_BY_CATEGORY[category]), index, this._filterOptions({ local, limit: this.filterLimit, category, equipped }));
    const current = tradeComparableScore(equipped, filters);
    const budget = this._budget();
    const mode = this._searchMode();
    // The same question the app asks in its first pass, so the page shows what Rook would.
    const first = planPasses({ mode, current, budget: null, quick: true, empty: !equipped, maxCount: this._statsToAsk() })[0];
    const body = buildSearchBody({
      category,
      filters,
      mode,
      minScore: current * 1.02 + 1,
      minCount: first && Number.isFinite(first.minCount) ? first.minCount : 2,
      price: budget ? { max: budget.amount, currency: budget.currency } : null,
      maxLevel: this._level(),
      maxAttributes: this._wearable(),
      uniques: this.settings.includeUniques !== false,
      status: this.settings.tradeStatus,
      sort: 'price',
    });
    return this.trade.queryUrl(this.settings.league, body);
  }

  /**
   * "Price it": a link to the trade site with a search for items like the one last copied, which the site
   * runs itself in the player's browser. Rook sends no search of his own for this. A Unique is looked up by
   * name; anything else by its type and its own Modifiers at four fifths of their rolls, with one of them
   * allowed to be missing, so the page shows items like it and not only its twin.
   */
  async itemSearchUrl() {
    this._requireTrade();
    const item = this.lastItem;
    if (!item) throw userError('Copy an item first, then Rook can look for others like it.');
    const status = this.settings.tradeStatus;
    if (item.flags && item.flags.unidentified) throw userError('Identify it first: until then it has nothing to search by.');
    if (item.rarity === 'Unique' && item.name && item.name !== item.baseType) {
      return this.trade.queryUrl(this.settings.league, buildUniqueBody({ name: item.name, baseType: item.baseType, status, price: null }));
    }
    const category = Object.keys(CLASS_BY_CATEGORY).find((c) => CLASS_BY_CATEGORY[c] === item.itemClass);
    if (!category) throw userError('Rook does not know how the trade site names this kind of item.');
    // (The list of the site's stat names is fetched once and kept; that is the only thing Rook asks the site for here.)
    const index = await this._stats();
    // What each of its own Modifiers comes to, by stat: two lines on one stat are one figure. Modifiers the site
    // files apart from ordinary ones (fractured, desecrated, crafted) are left out: missed, not mis-searched.
    const totals = new Map();
    for (const stat of item.stats || []) {
      const group = (item.mods || [])[stat.group] || {};
      if (stat.kind !== 'explicit' || group.fractured || group.desecrated || group.crafted || group.mutated) continue;
      if (!Number.isFinite(stat.value) || stat.value <= 0) continue;
      totals.set(stat.key, (totals.get(stat.key) || 0) + stat.value);
    }
    const filters = [];
    const seen = new Set();
    for (const [key, own] of totals) {
      const hit = index.resolve(key, { local: Boolean(item.local) });
      if (!hit || hit.inverted || !hit.ids.length || seen.has(hit.ids[0])) continue;
      seen.add(hit.ids[0]);
      // The site's "total" stats count every line of the item, an implicit included: so does the floor asked for.
      const whole = hit.pseudo ? (item.stats || []).filter((st) => st.key === key && Number.isFinite(st.value)).reduce((sum, st) => sum + st.value, 0) : own;
      filters.push({ id: hit.ids[0], value: { min: Math.max(1, Math.floor(Math.max(own, whole) * 0.8)) }, disabled: false });
      if (filters.length >= 6) break; // the site takes a search of a modest size from anyone
    }
    if (!filters.length) throw userError('Nothing on it that the trade site can search by.');
    const body = {
      query: {
        status: { option: status || 'available' },
        // All but one wanted, from three up: with one or two, all of them (either alone would bring back far lesser items).
        stats: [{ type: 'count', filters, value: { min: filters.length >= 3 ? filters.length - 1 : filters.length }, disabled: false }],
        // Its own kind and not Uniques, which are priced for other reasons.
        filters: { type_filters: { filters: { category: { option: category }, rarity: { option: 'nonunique' } } } },
      },
      sort: { price: 'asc' },
    };
    return this.trade.queryUrl(this.settings.league, body);
  }

  // ---------------------------------------------------------------- what now

  /**
   * The one next thing (docs/design.md: whenever the player looks, the single thing most worth fixing). It
   * follows what has happened: no character yet; what the player says keeps killing them; the checklist's
   * next step; an upgrade already found; and, with nothing to fix, how to put Rook to use.
   * @returns {{kind: string, text: string, why: string, button: string|null, open: {panel: string, local?: object}|null}}
   */
  _whatNow() {
    const first = (text) => { const m = String(text || '').match(/^.*?[.!?](?=\s|$)/); return m ? m[0] : String(text || ''); };
    const cap = (text) => (text ? `${text[0].toUpperCase()}${text.slice(1)}` : '');
    const gear = { panel: 'gear', local: { tab: 'find', view: 'slot', checkFold: false } };
    if (!this.build) {
      // (Once the first-run guide has been finished or put away, the way in is the Gear checker's own.)
      const open = this.settings.setupDone ? { panel: 'gear', local: { tab: 'find' } } : { panel: 'start' };
      return { kind: 'start', text: 'Tell Rook about your character.', why: 'Five numbers from your character sheet, and he can say what to fix first.', button: 'Start', open };
    }
    // A craft under way is what the player is doing: the next thing is its next step.
    if (this.coach.active && this.coach.advice && this.coach.advice.say) {
      return { kind: 'craft', text: 'Carry on with your craft.', why: first(this.coach.advice.say), button: 'Show me', open: { panel: 'coach' } };
    }
    const killer = this._killerView().picked;
    if (killer && !killer.capped && killer.counted) {
      return { kind: 'killer', text: `Fix what kills you: more ${killer.name}.`, why: first(killer.say), button: 'Show me', open: gear };
    }
    const list = this._checklist();
    const next = list ? list.next || (list.checkup && list.checkup.next) || null : null;
    if (next) {
      return { kind: 'checklist', text: `${cap(next.action || next.label)}.`, why: first(next.why || next.text), button: 'Show me', open: gear };
    }
    // Something a search has found. "Better than you wear" is said only of a slot Rook has seen something in;
    // for one he has not seen (typed numbers) nothing is claimed.
    const start = this._start();
    if (start && start.kind === 'found') {
      const worn = this._equipped(start.slot);
      if (worn || !this.build.typed) {
        return { kind: 'upgrade', text: `Look at what was found for your ${start.label}.`, why: worn ? 'A search turned up something better than you wear there.' : 'A search turned up something to wear there.', button: 'Show me', open: { panel: 'gear', local: { tab: 'find', view: 'slot', slot: start.slot } } };
      }
    }
    // Lines Rook cannot judge are not "fine". From typed numbers they are the gear he has not been shown: he asks to see it.
    const unknown = list ? list.lines.filter((line) => line.pass !== true && line.pass !== false) : [];
    if (unknown.length && this.build.typed) {
      const line = unknown.find((u) => u.slot && SLOT_BY_KEY[u.slot]) || unknown[0];
      const what = line.slot && SLOT_BY_KEY[line.slot] ? SLOT_BY_KEY[line.slot].label : 'gear';
      return { kind: 'show', text: `Show Rook your ${what}.`, why: 'He cannot judge it until he has seen it: copy it in game, then choose “I’m wearing this”.', button: 'Show me', open: { panel: 'gear', local: { tab: 'compare' } } };
    }
    // What was said to keep killing the player has no fix Rook can count (it is at its maximum, or cannot hurt): his own words on it, not "nothing".
    if (killer) return { kind: 'killer', text: 'Nothing on your checklist needs fixing.', why: first(killer.say), button: null, open: null };
    if (unknown.length) return { kind: 'none', text: 'Nothing is failing that Rook can judge.', why: `${unknown.length} of your checklist’s lines he cannot judge yet.`, button: 'Show me', open: gear };
    return { kind: 'none', text: 'Nothing needs fixing just now.', why: 'Show Rook a drop and he will say what to do with it.', button: null, open: null };
  }

  // ---------------------------------------------------------------- listings

  _listing(slotKey, id) {
    const result = this.tradeState.results[slotKey];
    const listing = result && (result.listings || []).find((l) => l.id === id);
    if (!listing) throw userError('That listing is no longer in the results. Search again.');
    return listing;
  }

  /** A few of an item's own stats, as trade filters, to tell it from the seller's other listings. */
  _pinsFor(item, index, local) {
    const totals = new Map();
    for (const stat of item.stats || []) {
      if ((stat.key.match(/#/g) || []).length !== 1 || !(stat.value > 0)) continue; // skip "Adds # to #" and the like
      const entry = totals.get(stat.key) || { all: 0, explicit: 0 };
      entry.all += stat.value;
      if (stat.kind === 'explicit') entry.explicit += stat.value;
      totals.set(stat.key, entry);
    }
    const pins = [];
    for (const [key, total] of totals) {
      const hit = index.resolve(key, { local });
      if (!hit || hit.inverted || !hit.ids.length) continue;
      const value = hit.pseudo ? total.all : total.explicit;
      if (!(value > 0)) continue;
      pins.push({ id: hit.ids[0], min: Math.floor(value), worth: Math.abs(this.weights[key] || 0) * value });
    }
    return pins.sort((a, b) => b.worth - a.worth).slice(0, 3).map(({ id, min }) => ({ id, min }));
  }

  /**
   * The trade site page that shows this one listing, where the site's own
   * buttons (Travel to Hideout, whisper) are. Made here, not asked for: the
   * link itself carries the search.
   */
  async listingUrl(slotKey, id) {
    this._requireTrade();
    const listing = this._listing(slotKey, id);
    const { category, local } = this._slotQuery(slotKey);
    const index = await this._stats();
    const query = exactQuery(listing, category, this._pinsFor(listing.item, index, local));
    if (query) return this.trade.queryUrl(this.settings.league, query);
    const result = this.tradeState.results[slotKey];
    if (result && result.url) return result.url;
    throw userError('This listing does not say who is selling it, so it cannot be opened on its own.');
  }

  /**
   * Travel to the seller of an Instant Buyout listing, as the trade site's own
   * button does: one request to the site for each press, and the game moves
   * the character. Needs the game running and the account signed in.
   */
  async travel(slotKey, id) {
    this._requireTrade();
    const listing = this._listing(slotKey, id);
    if (listing.whisper && !listing.instantBuyout) throw userError('This seller trades In Person: copy the whisper instead.');
    if (this.auth.signedIn !== true) throw userError('Sign in to the trade site first: it only takes a signed-in account to a hideout. (Gear checker, Trade site, Change.)');
    try {
      await this.trade.travel(listing);
    } catch (err) {
      if (err && err.name === 'TradeError') throw userError(err.message);
      throw err;
    }
    return true;
  }

  /** The message to paste into the game's chat to buy an In Person listing. */
  listingWhisper(slotKey, id) {
    const listing = this._listing(slotKey, id);
    if (!listing.whisper) throw userError('This listing has no whisper. It is an Instant Buyout: use Travel to Hideout.');
    return listing.whisper;
  }

  /** A listing as item text that Path of Building reads with Ctrl+V on its Items tab. */
  listingItemText(slotKey, id) {
    return itemTextForPob(this._listing(slotKey, id).item);
  }

  /** Check every slot that has something equipped, one after another, one small search each. */
  async scoutAll() {
    this._requireTrade();
    if (this.tradeState.busy) throw userError('A search is already running.');
    this.tradeState.busy = true;
    this.cancelScout = false;
    try {
      for (const slot of GEAR_SLOTS) {
        if (this.cancelScout) break;
        const equipped = this._equipped(slot.key);
        // An empty slot is searched too: anything in it is a gain. A slot not in use is left out.
        if (this._slotUse(slot.key).unused || !this._categoryFor(slot.key)) continue;
        try {
          await this.scout(slot.key, { quick: true, _partOfBatch: true });
        } catch (err) {
          // Rate limited: stop and keep what we have. Anything else is that slot's trouble, and the rest go on.
          if (err && err.name === 'TradeError' && err.status === 429) break;
        }
      }
    } finally {
      this.tradeState.busy = false;
      this.tradeState.progress = null;
      this._changed();
    }
  }

  stopScout() {
    this.cancelScout = true;
  }
}

/** Enough of a build code to tell it from another without keeping it. */
/** A short mark of a text: tells one build's XML from another's without keeping it. */
function engineKeyOf(text) {
  return crypto.createHash('sha1').update(String(text)).digest('hex').slice(0, 16);
}

/** The XML inside a build code (or the XML itself, pasted). Null if it cannot be unpacked: the import has said why. */
function engineXmlOf(code) {
  try {
    return decodePobCode(code);
  } catch (_) {
    return null;
  }
}

function buildKey(code) {
  const text = String(code || '').replace(/\s+/g, '');
  return `${text.length}:${text.slice(0, 32)}:${text.slice(-32)}`;
}

/** The player's own orb prices: only for orbs the shipped file prices, never the unit, never one that has an exchange rate. */
function cleanOrbPrices(own, file) {
  const out = {};
  if (!own || typeof own !== 'object' || Array.isArray(own)) return out;
  // With no sound prices file to check names against (a slip in a hand-edited file), what the player
  // set before is kept as it is: one bad start must not cost them their prices.
  const known = pricesOf(file);
  const check = Object.keys(known).length > 0;
  for (const [name, value] of Object.entries(own).slice(0, 60)) {
    const n = Number(value);
    if (typeof name !== 'string' || name.length > 60 || name === ORB_UNIT || RATE_FOR[name] || value === null || typeof value === 'boolean' || !Number.isFinite(n) || n <= 0) continue;
    if (check && !Object.prototype.hasOwnProperty.call(known, name)) continue;
    out[name] = Math.min(MAX_PRICE, Math.max(0.01, Math.round(n * 100) / 100));
  }
  return out;
}

/**
 * A guide's build as read from a state file, put right where it can be, or null when it cannot be used.
 * A state file can be edited by hand or cut short; a damaged item must not stop Rook starting.
 */
function soundGuideBuild(build, stages) {
  if (!build || typeof build !== 'object' || !build.equipped || typeof build.equipped !== 'object' || Array.isArray(build.equipped)) return null;
  const equipped = {};
  for (const [slot, item] of Object.entries(build.equipped)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    equipped[slot] = { ...item, stats: Array.isArray(item.stats) ? item.stats.filter((st) => st && typeof st === 'object' && typeof st.key === 'string') : [], mods: Array.isArray(item.mods) ? item.mods : [] };
  }
  if (!Object.keys(equipped).length) return null;
  const sound = { ...build, equipped, stats: build.stats && typeof build.stats === 'object' ? build.stats : {}, character: build.character && typeof build.character === 'object' ? build.character : {} };
  try {
    const made = makeGuide(sound, stages);
    guideProgress(made, () => null, 1, () => 0);
    return sound;
  } catch (_) {
    return null;
  }
}

/** A crafting count as read from a state file, or null when it cannot be used. */
function soundCraft(craft) {
  if (!craft || typeof craft !== 'object' || !craft.item || typeof craft.item !== 'object' || !Array.isArray(craft.orbs)) return null;
  const item = craft.item;
  if (typeof item.rarity !== 'string' || typeof item.baseType !== 'string' || !Array.isArray(item.mods)) return null;
  const orbs = craft.orbs
    .filter((o) => o && typeof o.name === 'string' && o.name.length <= 60 && Number.isInteger(o.count) && o.count > 0 && o.count <= 10000)
    .slice(0, 20)
    .map((o) => ({ name: o.name, count: o.count }));
  if (!orbs.length) return null;
  return { item, orbs, atLeast: craft.atLeast === true, at: Number.isFinite(craft.at) ? craft.at : 0 };
}

/** A carry-over label in words. */
function carryText(carry) {
  if (!carry) return null;
  const text = carry.label === 'key'
    ? 'A key piece of your next build.'
    : carry.label === 'carries'
      ? 'Your next build can use this too.'
      : carry.wants
        ? `For this build only: your next build wears ${carry.wants} here.`
        : carry.empty
          ? 'For this build only: your next build leaves this slot empty.'
          : 'For this build only: your next build wants something else here.';
  return { label: carry.label, text };
}

function cleanRates(rates) {
  const out = {};
  for (const [currency, value] of Object.entries(rates || {})) {
    const n = Number(value);
    out[currency] = Number.isFinite(n) && n > 0 ? n : null;
  }
  return out;
}

function cleanBudget(budget) {
  const amount = Number(budget && budget.amount);
  return {
    amount: budget && budget.amount !== null && Number.isFinite(amount) && amount > 0 ? Math.min(100000, Math.round(amount * 100) / 100) : null,
    currency: budget && BUDGET_CURRENCIES.includes(budget.currency) ? budget.currency : 'exalted',
  };
}

module.exports = { Session, DEFAULT_SETTINGS, TRADE_STATUS, BUDGET_CURRENCIES, summariseItem };
