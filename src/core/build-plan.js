'use strict';

/**
 * The game's own build files (0.36.0).
 *
 * Since patch 0.5 Path of Exile 2 has a Build Planner that loads `.build` files from
 *   Documents\My Games\Path of Exile 2\BuildPlanner
 * Guide sites and Path of Building write them, so a player following a guide usually has one. The file is JSON
 * (pathofexile.com/developer/docs/game#buildplanner, "Version 1 (Experimental)", read 7 Dec 2026):
 *
 *   { name, author?, link?, description?, ascendancy?,
 *     passives?: [ "<PassiveSkills id>" | { id, level_interval?, weapon_set?, additional_text? } ],
 *     skills?: [ "<BaseItemTypes id>" | { id, level_interval?, additional_text?, support_skills?: [ id | { id, … } ] } ],
 *     inventory_slots?: [ { inventory_id, slot_x?, slot_y?, level_interval?, unique_name?, additional_text? } ] }
 *
 * What comes out of here is a PLAN: the build the player follows, never the character they have. No Life, no
 * Resistance, no number is taken from it. Rook uses it for four things: the name of the build, the skill it
 * deals its damage with, the wording of its passives and gems (scaling signals), and the author's note on a slot.
 *
 * The file is somebody else's text, so nothing in it is trusted: a size limit, JSON only, every value checked
 * for its type, lists and strings cut to a length, and the markup of `additional_text` taken out (never shown
 * as markup). An id Rook's data does not have is counted and left out, never guessed at.
 *
 * Rook only reads these files. Nothing here, or anywhere, writes one.
 */

const MAX_TEXT = 2 * 1024 * 1024;
const MAX_PASSIVES = 3000;
const MAX_SKILLS = 60;
const MAX_SUPPORTS = 12;
const MAX_SLOTS = 80;
const MAX_NOTES_PER_SLOT = 4;
const LENGTHS = { name: 80, author: 60, description: 400, note: 240, id: 120 };

// The game's name for an inventory -> Rook's slot. (Path of Building's src/Data/InventorySlots.lua has the same
// pairs.) Flasks, charms, the second weapon set and a third ring are not slots Rook checks: counted, not shown.
const SLOT_BY_INVENTORY = {
  Weapon1: 'weapon1',
  Offhand1: 'weapon2',
  Helm1: 'helmet',
  BodyArmour1: 'body',
  Gloves1: 'gloves',
  Boots1: 'boots',
  Amulet1: 'amulet',
  Ring1: 'ring1',
  Ring2: 'ring2',
  Belt1: 'belt',
};
const SLOT_KEYS = Object.values(SLOT_BY_INVENTORY);

// Control characters, and the invisible ones that hide or turn text round (zero width, direction marks, line separators).
const ODD = [[0x00, 0x1f], [0x7f, 0x9f], [0x200b, 0x200f], [0x2028, 0x202e], [0x2066, 0x2069], [0xfeff, 0xfeff]];

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/**
 * `additional_text` as plain words. The game's markup wraps text in a tag and braces, and tags nest:
 * `<b>{<red>{Any bow}}`, `<rgb(255, 0, 0)>{…}`. The tags and braces go; what they held stays. A "<" that
 * opens no tag (as in "Life < 50%") is left alone.
 * @param {unknown} text
 * @param {number} [max] cut to this many characters, with "…" when something was cut
 * @returns {string} one line
 */
function stripMarkup(text, max = LENGTHS.note) {
  if (typeof text !== 'string') return '';
  let s = text.slice(0, 20000);
  s = s.replace(/<[A-Za-z][A-Za-z0-9_]*(?:\([0-9,.\s]*\))?>\s*(?=\{)/g, '');
  s = s.replace(/[{}]/g, '');
  // Line ends become a separator; other control characters and odd spaces go.
  s = s.replace(/\s*[\r\n]+\s*/g, '; ');
  s = Array.from(s, (ch) => (ODD.some(([a, b]) => ch.codePointAt(0) >= a && ch.codePointAt(0) <= b) ? ' ' : ch)).join('');
  s = s.replace(/\s+/g, ' ').replace(/^(?:; )+|(?:; )+$/g, '').trim();
  if (s.length > max) s = `${s.slice(0, max - 1).trimEnd()}…`;
  return s;
}

const plain = (v, max) => stripMarkup(typeof v === 'string' ? v : '', max);

/** `level_interval`: a pair [from, to], or one number (taken as "from this level on"). */
function levels(v) {
  const n = (x) => (Number.isInteger(x) && x >= 0 && x <= 100 ? x : null);
  if (Array.isArray(v)) {
    const from = n(v[0]);
    const to = n(v[1]);
    if (from === null && to === null) return {};
    return { ...(from !== null && from > 1 ? { from } : {}), ...(to !== null && to < 100 && (from === null || to >= from) ? { to } : {}) };
  }
  const from = n(v);
  return from !== null && from > 1 ? { from } : {};
}

const within = (entry, level) => !Number.isFinite(level) || ((entry.from === undefined || level >= entry.from) && (entry.to === undefined || level <= entry.to));

/** A gem's name from the game's id for it, or null when Rook's gem list does not have it. */
function gemName(id, gems) {
  if (typeof id !== 'string' || !id || id.length > LENGTHS.id || !gems || !isObject(gems.ids)) return null;
  const prefix = typeof gems.idPrefix === 'string' ? gems.idPrefix : '';
  const key = prefix && id.startsWith(prefix) ? id.slice(prefix.length) : id;
  const name = own(gems.ids, key) ? gems.ids[key] : own(gems.ids, id) ? gems.ids[id] : null;
  return typeof name === 'string' && name ? name : null;
}

const idOf = (entry) => (typeof entry === 'string' ? entry : isObject(entry) && typeof entry.id === 'string' ? entry.id : null);

/**
 * Read a `.build` file's text as a plan.
 * @param {string} text the file's contents
 * @param {{gems?: object|null, book?: object|null, fileName?: string}} data Rook's gem list and book of passives
 * @returns {object} the plan (see cleanPlan for its shape)
 * @throws {Error} with a sentence a player can read, when it is not a build file
 */
function parseBuildPlan(text, data = {}) {
  if (typeof text !== 'string' || !text.trim()) throw new Error('That file is empty.');
  if (text.length > MAX_TEXT) throw new Error('That file is too large to be a build file from the game.');
  let root;
  try {
    root = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  } catch (_) {
    throw new Error('That is not a build file the game’s Build Planner would read (it is not JSON).');
  }
  if (!isObject(root)) throw new Error('That is not a build file the game’s Build Planner would read.');
  const lists = ['passives', 'skills', 'inventory_slots'].map((k) => (Array.isArray(root[k]) ? root[k] : []));
  if (!lists.some((l) => l.length)) throw new Error('That build file has no skills, passives or gear notes in it.');
  const [rawPassives, rawSkills, rawSlots] = lists;
  const gems = data.gems || null;
  const book = data.book || null;
  const counts = { passives: 0, unknownPassives: 0, skills: 0, unknownGems: 0, otherSlots: 0, cut: 0 };
  if (rawPassives.length > MAX_PASSIVES) counts.cut += rawPassives.length - MAX_PASSIVES;
  if (rawSkills.length > MAX_SKILLS) counts.cut += rawSkills.length - MAX_SKILLS;
  if (rawSlots.length > MAX_SLOTS) counts.cut += rawSlots.length - MAX_SLOTS;

  // Passives: the ones the book holds (keystones, notables, ascendancy nodes) by their number; small ones counted.
  const bookIds = book && isObject(book.ids) ? book.ids : null;
  const small = new Set(book && Array.isArray(book.small) ? book.small : []);
  const passives = [];
  const seen = new Set();
  for (const entry of rawPassives.slice(0, MAX_PASSIVES)) {
    const id = idOf(entry);
    if (!id || id.length > LENGTHS.id || seen.has(id)) continue;
    seen.add(id);
    counts.passives += 1;
    const number = bookIds && own(bookIds, id) ? bookIds[id] : null;
    if (Number.isInteger(number) && book.nodes && own(book.nodes, String(number))) passives.push(number);
    else if (!small.has(id)) counts.unknownPassives += 1;
  }

  // Skills, each with its supports, by name. A skill Rook does not know is left out with its supports.
  const skills = [];
  for (const entry of rawSkills.slice(0, MAX_SKILLS)) {
    const id = idOf(entry);
    if (!id) continue;
    counts.skills += 1;
    const name = gemName(id, gems);
    if (!name) { counts.unknownGems += 1; continue; }
    const supports = [];
    for (const sup of (isObject(entry) && Array.isArray(entry.support_skills) ? entry.support_skills : []).slice(0, MAX_SUPPORTS)) {
      const supId = idOf(sup);
      if (!supId) continue;
      const supName = gemName(supId, gems);
      if (!supName) counts.unknownGems += 1;
      else if (!supports.includes(supName)) supports.push(supName);
    }
    const note = isObject(entry) ? plain(entry.additional_text, LENGTHS.note) : '';
    skills.push({ name, supports, ...(note ? { note } : {}), ...(isObject(entry) ? levels(entry.level_interval) : {}) });
  }

  // What the author wrote for a slot, as plain words. More than one note for a slot is for different levels.
  const slotNotes = {};
  for (const entry of rawSlots.slice(0, MAX_SLOTS)) {
    if (!isObject(entry) || typeof entry.inventory_id !== 'string') continue;
    const x = entry.slot_x === undefined ? 0 : entry.slot_x;
    const y = entry.slot_y === undefined ? 0 : entry.slot_y;
    const key = x === 0 && y === 0 && own(SLOT_BY_INVENTORY, entry.inventory_id) ? SLOT_BY_INVENTORY[entry.inventory_id] : null;
    const unique = plain(entry.unique_name, 60);
    const text = plain(entry.additional_text, LENGTHS.note) || (unique ? `the unique ${unique}` : '');
    if (!text) continue;
    if (!key) { counts.otherSlots += 1; continue; }
    const list = (slotNotes[key] = slotNotes[key] || []);
    if (list.length < MAX_NOTES_PER_SLOT) list.push({ text, ...levels(entry.level_interval) });
  }

  const ascId = typeof root.ascendancy === 'string' ? root.ascendancy.slice(0, LENGTHS.id) : '';
  const asc = ascId && book && isObject(book.ascendancies) && own(book.ascendancies, ascId) && isObject(book.ascendancies[ascId]) ? book.ascendancies[ascId] : null;
  const fileName = typeof data.fileName === 'string' ? data.fileName.replace(/\.build$/i, '') : '';
  return cleanPlan({
    name: plain(root.name, LENGTHS.name) || plain(fileName, LENGTHS.name) || 'A build',
    author: plain(root.author, LENGTHS.author),
    description: plain(root.description, LENGTHS.description),
    ascendancy: asc ? asc.name : null,
    className: asc ? asc.className : null,
    skills,
    passives,
    counts: { ...counts, ...(ascId && !asc ? { unknownAscendancy: 1 } : {}) },
    slotNotes,
  }, data);
}

/**
 * A plan put right: what parseBuildPlan made, or what a state file says it made (which may have been edited by
 * hand, or written when Rook's data was other than it is now). Anything not of the right kind is dropped.
 * @returns {{name: string, author: string, description: string, ascendancy: string|null, className: string|null,
 *   skills: Array<{name: string, supports: string[], note?: string, from?: number, to?: number}>,
 *   passives: number[], counts: Record<string, number>, slotNotes: Record<string, Array<{text: string, from?: number, to?: number}>>}|null}
 */
function cleanPlan(plan, data = {}) {
  if (!isObject(plan)) return null;
  const gems = data.gems || null;
  const book = data.book || null;
  const text = (v, max) => (typeof v === 'string' ? stripMarkup(v, max) : '');
  const isSkill = (name) => Boolean(gems && isObject(gems.gems) && typeof name === 'string' && own(gems.gems, name));
  const isSupport = (name) => Boolean(gems && Array.isArray(gems.supports) && typeof name === 'string' && gems.supports.includes(name));
  const span = (e) => levels([Number.isInteger(e.from) ? e.from : 0, Number.isInteger(e.to) ? e.to : 100]);
  const skills = [];
  for (const s of (Array.isArray(plan.skills) ? plan.skills : []).slice(0, MAX_SKILLS)) {
    // (A support socketed as a skill of its own is not a skill: only gems that grant one are kept.)
    if (!isObject(s) || !isSkill(s.name)) continue;
    const note = text(s.note, LENGTHS.note);
    skills.push({ name: s.name, supports: (Array.isArray(s.supports) ? s.supports : []).filter(isSupport).slice(0, MAX_SUPPORTS), ...(note ? { note } : {}), ...span(s) });
  }
  const passives = [...new Set((Array.isArray(plan.passives) ? plan.passives : []).slice(0, MAX_PASSIVES)
    .filter((n) => Number.isInteger(n) && book && isObject(book.nodes) && own(book.nodes, String(n))))];
  const slotNotes = {};
  for (const key of SLOT_KEYS) {
    const list = isObject(plan.slotNotes) && Array.isArray(plan.slotNotes[key]) ? plan.slotNotes[key] : [];
    const kept = list.slice(0, MAX_NOTES_PER_SLOT).filter((n) => isObject(n) && text(n.text, LENGTHS.note)).map((n) => ({ text: text(n.text, LENGTHS.note), ...span(n) }));
    if (kept.length) slotNotes[key] = kept;
  }
  const counts = {};
  for (const [k, v] of Object.entries(isObject(plan.counts) ? plan.counts : {}).slice(0, 12)) if (/^[a-zA-Z]{1,24}$/.test(k) && Number.isInteger(v) && v >= 0) counts[k] = v;
  const known = (v, max) => { const t = text(v, max); return t || null; };
  return {
    name: text(plan.name, LENGTHS.name) || 'A build',
    author: text(plan.author, LENGTHS.author),
    description: text(plan.description, LENGTHS.description),
    ascendancy: known(plan.ascendancy, 40),
    className: known(plan.className, 40),
    skills,
    passives,
    counts,
    slotNotes,
  };
}

const STYLE_TYPES = { Attack: 'attack', Spell: 'spell', Minion: 'minion' };

/**
 * The skill the plan deals its damage with, and how (attacks, spells, minions).
 *
 * The file does not say which skill is the main one. Rook takes the damage skill with the most supports (the
 * first, where two have as many): a judgement, and said as one. Auras, heralds, marks, warcries and the like
 * are passed over. Where notes are for a span of levels, those for the character's level come first.
 * @param {object|null} plan
 * @param {object|null} gems data/gems.json
 * @param {number|null} [level]
 * @returns {{name: string, style: string}|null}
 */
function planMain(plan, gems, level) {
  const list = gems && isObject(gems.gems) ? gems.gems : null;
  if (!plan || !Array.isArray(plan.skills) || !list) return null;
  const candidates = plan.skills.map((s) => {
    const gem = own(list, s.name) ? list[s.name] : null;
    const tags = gem && Array.isArray(gem.tags) ? gem.tags : [];
    const style = gem ? STYLE_TYPES[gem.type] || (gem.type === 'Channelling' || gem.type === 'Totem' ? ['minion', 'attack', 'spell'].find((t) => tags.includes(t)) : null) : null;
    return style && !tags.includes('persistent') ? { name: s.name, style, supports: s.supports.length, now: within(s, level) } : null;
  }).filter(Boolean);
  const pool = candidates.some((c) => c.now) ? candidates.filter((c) => c.now) : candidates;
  let best = null;
  for (const c of pool) if (!best || c.supports > best.supports) best = c;
  return best ? { name: best.name, style: best.style } : null;
}

/** The author's note for a slot at this level: one plain line, or null. */
function planNote(plan, slotKey, level) {
  const list = plan && isObject(plan.slotNotes) && Array.isArray(plan.slotNotes[slotKey]) ? plan.slotNotes[slotKey] : [];
  if (!list.length) return null;
  const hit = list.find((n) => within(n, level) && (n.from !== undefined || n.to !== undefined) && Number.isFinite(level)) || list.find((n) => within(n, level)) || null;
  return hit ? hit.text : null;
}

/** "Following: Lightning Arrow Deadeye, by Somebody". */
function planTitle(plan) {
  return plan ? `Following: ${plan.name}${plan.author ? `, by ${plan.author}` : ''}` : '';
}

/** What of the file Rook could not place, in one sentence; null when he knew all of it. */
function planStale(plan) {
  const c = (plan && plan.counts) || {};
  const gems = c.unknownGems || 0;
  const passives = c.unknownPassives || 0;
  if (!gems && !passives && !c.unknownAscendancy) return null;
  const parts = [gems ? `${gems} of its gems` : null, passives ? `${passives} of its passives` : null, c.unknownAscendancy ? 'its Ascendancy' : null].filter(Boolean);
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
  return `Rook’s data is older than this build file: he does not know ${list}, and leaves ${gems + passives + (c.unknownAscendancy || 0) > 1 ? 'them' : 'it'} out.`;
}

module.exports = { parseBuildPlan, cleanPlan, stripMarkup, planMain, planNote, planTitle, planStale, SLOT_BY_INVENTORY, MAX_TEXT };
