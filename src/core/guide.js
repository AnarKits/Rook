'use strict';

/**
 * A build guide as the plan for gearing up.
 *
 * The guide is a finished build read from Path of Building (a build shared on
 * poe.ninja or pobb.in, or a copied code). From it Rook works out:
 *
 *   - the pieces to aim for, slot by slot, and the level each can first be worn;
 *   - which of them are key pieces: uniques, whose own modifiers are often what
 *     makes the build work, so they are never offered up for "an upgrade";
 *   - breakpoints through the campaign: by the end of each part, which of the
 *     guide's pieces the character is high enough to wear.
 *
 * A guide of this kind is one finished character, not a diary of how it was
 * levelled. So the breakpoints say when each of its pieces becomes wearable;
 * what to wear until then is whatever scores best by the guide's stat weights.
 *
 * Plain logic, nothing read or fetched in here.
 */

const { GEAR_SLOTS } = require('./slots');

// Shared builds, and what each site allows another tool to do with them.
//
// pobb.in publishes two addresses for other tools to fetch a build from (/<id>/raw and
// /u/<user>/<id>/raw) and asks that a request says which application sent it and how to reach
// its author. Rook uses those addresses and no others.
//
// poe.ninja's API page says its build and Path of Building pages are for its own use and not
// open to other tools. Rook knows such a link when he sees one, so that he can say so, and
// fetches nothing from it: the player copies the build's code there instead.
const ID = '[A-Za-z0-9_-]+';
const SITES = [
  { id: 'pobb.in', match: new RegExp(`^https?:\\/\\/(?:www\\.)?pobb\\.in\\/u\\/(${ID})\\/(${ID})(?:\\/raw)?\\/?(?:[?#].*)?$`, 'i'), raw: (user, id) => `https://pobb.in/u/${user}/${id}/raw` },
  { id: 'pobb.in', match: new RegExp(`^https?:\\/\\/(?:www\\.)?pobb\\.in\\/(?:pob\\/)?(${ID})(?:\\/raw)?\\/?(?:[?#].*)?$`, 'i'), raw: (id) => `https://pobb.in/${id}/raw` },
  { id: 'poe.ninja', match: new RegExp(`^https?:\\/\\/(?:www\\.)?poe2?\\.ninja\\/(?:poe2\\/)?pob\\/(?:raw\\/)?(${ID})\\/?(?:[?#].*)?$`, 'i'), raw: null },
];
const GUIDE_HOSTS = ['pobb.in'];

/**
 * @param {string} text a link someone copied
 * @returns {{site: string, url: string|null, page: string, closed: boolean}|null} where to fetch the build code, or null if it
 *   is not a link Rook knows. `closed` with no url: a site that does not let other tools fetch its builds.
 */
function guideLink(text) {
  const link = String(text || '').trim();
  if (link.length > 300 || /\s/.test(link)) return null;
  for (const site of SITES) {
    const m = link.match(site.match);
    if (m) return { site: site.id, url: site.raw ? site.raw(...m.slice(1)) : null, page: link, closed: !site.raw };
  }
  return null;
}

const isUnique = (item) => Boolean(item && item.rarity === 'Unique');
const sameUnique = (a, b) => isUnique(a) && isUnique(b) && String(a.name || '').toLowerCase() === String(b.name || '').toLowerCase();

/** The modifier lines that are an item's own, as text, for showing what would be lost. */
function modTexts(item, max) {
  const out = [];
  for (const group of (item && item.mods) || []) {
    if (group.kind === 'rune' || group.kind === 'enchant') continue;
    for (const line of group.lines || []) {
      const text = line.text || line.raw || line.key;
      if (text) out.push(String(text));
    }
  }
  return out.slice(0, max || 4);
}

/**
 * Turn a parsed build into a guide.
 * @param {object} build what importBuild() returns
 * @param {Array<{id: string, name: string, level: number}>} stages parts of the campaign with the level a character is around at the end of each
 */
function makeGuide(build, stages) {
  const pieces = [];
  for (const slot of GEAR_SLOTS) {
    const item = build.equipped && build.equipped[slot.key];
    if (!item) continue;
    const level = item.requirements && Number.isFinite(item.requirements.level) && item.requirements.level > 0 ? item.requirements.level : null;
    pieces.push({ slot: slot.key, label: slot.label, item, key: isUnique(item), wearAt: level });
  }
  const ordered = (stages || []).slice().sort((a, b) => a.level - b.level);
  return {
    character: build.character || {},
    stats: build.stats || {},
    config: build.config || {}, // the Resistance penalty its totals were worked out with
    equipped: build.equipped || {},
    pieces,
    stages: ordered,
  };
}

/**
 * Where the character stands against the guide.
 *
 * @param {object} guide from makeGuide
 * @param {(slotKey: string) => object|null} worn the item worn in a slot
 * @param {number|null} level the character's level, if known
 * @param {(item: object|null) => number|null} score how an item scores by the stat weights in force
 * @returns {{pieces: Array<object>, stages: Array<object>, next: object|null, done: number}}
 */
function guideProgress(guide, worn, level, score) {
  const known = Number.isFinite(level) && level > 0;
  const pieces = guide.pieces.map((piece) => {
    const mine = worn(piece.slot);
    let status;
    let share = null;
    if (piece.key) {
      status = sameUnique(mine, piece.item) ? 'worn' : null;
    } else {
      // A rare cannot be bought again as the same item: it counts as matched when what is worn scores about as well.
      // Both as the slot sees them: the guide's piece is not worn, and is scored as a listing would be.
      const theirs = score(piece.item, piece.slot);
      const ours = score(mine, piece.slot);
      share = theirs > 0 && ours !== null ? Math.round((ours / theirs) * 100) : null;
      status = share !== null && share >= 85 ? 'worn' : null;
    }
    if (!status) status = !piece.wearAt || !known || level >= piece.wearAt ? 'ready' : 'later';
    return {
      slot: piece.slot,
      label: piece.label,
      name: piece.item.name || piece.item.baseType || piece.label,
      baseType: piece.item.baseType || null,
      rarity: piece.item.rarity || 'Rare',
      key: piece.key,
      wearAt: piece.wearAt,
      status, // worn | ready (can be worn now) | later (level too low)
      share, // for rares: what is worn, as a percentage of the guide's piece
      mods: modTexts(piece.item, piece.key ? 4 : 3),
    };
  });

  // Each piece belongs to the first part of the campaign whose end level reaches its level requirement.
  const stages = guide.stages.map((stage) => ({ id: stage.id, name: stage.name, level: stage.level, pieces: [] }));
  for (const piece of pieces) {
    const at = piece.wearAt || 1;
    const stage = stages.find((s) => at <= s.level) || stages[stages.length - 1];
    if (stage) stage.pieces.push(piece);
  }
  for (const stage of stages) {
    stage.pieces.sort((a, b) => (a.wearAt || 0) - (b.wearAt || 0));
    stage.reached = known ? level >= stage.level : null;
    stage.done = stage.pieces.filter((p) => p.status === 'worn').length;
  }

  // What to go for next: a key piece that can be worn now, then any piece that can, then the soonest to come.
  const open = pieces.filter((p) => p.status !== 'worn');
  const byLevel = (a, b) => (a.wearAt || 0) - (b.wearAt || 0);
  const next =
    open.filter((p) => p.status === 'ready' && p.key).sort(byLevel)[0] ||
    open.filter((p) => p.status === 'ready').sort((a, b) => (a.share === null ? 0 : a.share) - (b.share === null ? 0 : b.share))[0] ||
    open.filter((p) => p.status === 'later').sort(byLevel)[0] ||
    null;

  return { pieces, stages: stages.filter((s) => s.pieces.length), next, done: pieces.filter((p) => p.status === 'worn').length };
}

/**
 * Pieces of the guide that a level just gained makes wearable.
 * @returns {Array<{slot: string, label: string, name: string, key: boolean}>}
 */
function newlyWearable(guide, from, to) {
  if (!guide || !Number.isFinite(to)) return [];
  const before = Number.isFinite(from) ? from : to - 1;
  return guide.pieces
    .filter((p) => p.wearAt && p.wearAt > before && p.wearAt <= to)
    .map((p) => ({ slot: p.slot, label: p.label, name: p.item.name || p.item.baseType, key: p.key }));
}

// Totals Path of Building works out and saves with a build, in the order worth reading them.
const TOTALS = [
  { stat: 'CombinedDPS', label: 'Combined DPS', big: true },
  { stat: 'FullDPS', label: 'Full DPS', big: true },
  { stat: 'TotalDPS', label: 'Hit DPS', big: true },
  { stat: 'TotalEHP', label: 'Effective Hit Pool', big: true },
  { stat: 'Life', label: 'Life' },
  { stat: 'EnergyShield', label: 'Energy Shield' },
  { stat: 'Mana', label: 'Mana' },
  { stat: 'Spirit', label: 'Spirit' },
  { stat: 'Armour', label: 'Armour' },
  { stat: 'Evasion', label: 'Evasion Rating' },
  { stat: 'FireResist', label: 'Fire Resistance', unit: '%' },
  { stat: 'ColdResist', label: 'Cold Resistance', unit: '%' },
  { stat: 'LightningResist', label: 'Lightning Resistance', unit: '%' },
  { stat: 'ChaosResist', label: 'Chaos Resistance', unit: '%' },
  { stat: 'Str', label: 'Strength' },
  { stat: 'Dex', label: 'Dexterity' },
  { stat: 'Int', label: 'Intelligence' },
];

/**
 * The two builds' totals side by side, as Path of Building worked them out.
 * A total is listed when both builds carry it and it is not nothing in both.
 * @returns {Array<{label: string, unit: string, mine: number, guide: number, diff: number, pct: number|null}>}
 */
function compareTotals(mine, guide) {
  const rows = [];
  const num = (stats, key) => (stats && Number.isFinite(Number(stats[key])) && stats[key] !== '' && stats[key] !== null ? Number(stats[key]) : null);
  for (const t of TOTALS) {
    const a = num(mine, t.stat);
    const b = num(guide, t.stat);
    if (a === null || b === null || (a === 0 && b === 0)) continue;
    const round = (v) => (Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 10) / 10);
    rows.push({ label: t.label, unit: t.unit || '', mine: round(a), guide: round(b), diff: round(b - a), pct: a > 0 && !t.unit ? Math.round(((b - a) / a) * 100) : null });
  }
  return rows;
}

const WEAPON_SLOTS = ['weapon1', 'weapon2'];
// Slots that hold the same kind of thing: a ring is the same ring on either finger.
const PAIRED = { ring1: 'ring2', ring2: 'ring1', weapon1: 'weapon2', weapon2: 'weapon1' };

/**
 * What a worn item is worth once the next build takes over.
 *
 * Exact for uniques: the next build's own unique is a key piece (in its slot or the paired one), and
 * anything else in that slot is for this build only. A judgement for rares: the item carries over when
 * it is the same kind of weapon (for a weapon) and has at least half of the stats the next build's piece has.
 *
 * @param {object|null} next the guide made for the next build (makeGuide)
 * @param {string} slotKey
 * @param {object|null} worn the item worn in that slot
 * @param {(slot: string) => object|null} [wornIn] what is worn in another slot, for the paired slot
 * @returns {null|{label: 'key'|'carries'|'stage', wants: string|null, empty?: boolean}}
 *   wants: the unique the next build wears there; empty: the next build wears nothing there
 */
function carryOver(next, slotKey, worn, wornIn) {
  if (!next || !worn) return null;
  const pieces = next.pieces || [];
  const here = pieces.find((p) => p.slot === slotKey) || null;
  const pair = PAIRED[slotKey] || null;
  const there = pair ? pieces.find((p) => p.slot === pair) || null : null;
  if (there && there.key && sameUnique(worn, there.item)) return { label: 'key', wants: null };
  let piece = here;
  // The unique meant for this slot is already worn in the paired one: this item is measured against the other piece.
  const other = pair && typeof wornIn === 'function' ? wornIn(pair) : null;
  if (here && here.key && other && sameUnique(other, here.item) && !sameUnique(worn, here.item)) piece = there;
  if (!piece) return { label: 'stage', wants: null, empty: true };
  if (piece.key) {
    return sameUnique(worn, piece.item) ? { label: 'key', wants: null } : { label: 'stage', wants: piece.item.name || piece.item.baseType || null };
  }
  if (WEAPON_SLOTS.includes(slotKey) && worn.itemClass && piece.item.itemClass && worn.itemClass !== piece.item.itemClass) return { label: 'stage', wants: null };
  const stats = (item) => (Array.isArray(item.stats) ? item.stats : []);
  const theirs = [...new Set(stats(piece.item).map((s) => s.key))];
  if (!theirs.length) return { label: 'carries', wants: null };
  const mine = new Set(stats(worn).map((s) => s.key));
  const shared = theirs.filter((key) => mine.has(key)).length;
  return { label: shared / theirs.length >= 0.5 ? 'carries' : 'stage', wants: null };
}

module.exports = { compareTotals, guideLink, makeGuide, guideProgress, newlyWearable, modTexts, sameUnique, isUnique, carryOver, PAIRED, GUIDE_HOSTS };
