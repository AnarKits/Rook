'use strict';

/**
 * The vendor search string.
 *
 * The game's vendor window has a search box: text typed there lights up the
 * items whose name, base type or Modifiers match. It takes a pattern, with |
 * between alternatives, wrapped in double quotes. Rook writes that pattern
 * from the build so a new player need not learn any of it: what goes in an
 * empty slot, the kind of weapon, the Resistance that is short, Life,
 * movement speed, then the stats the build weighs most.
 *
 * The pattern lights up candidates, not upgrades: it cannot compare a number
 * on an item with what is worn. Copying a lit item (Ctrl+C) gets Rook's
 * verdict as before.
 *
 * Rook only ever hands the text over to be copied. He does not type it.
 */

const SAFE = /^[a-z][a-z '\-]*[a-z]$/; // a fragment of plain wording: nothing the pattern would read as syntax

/**
 * The words of a stat without its numbers: "#% to fire resistance" gives
 * "fire resistance", "adds # to # physical damage to attacks" gives
 * "physical damage to attacks". Null when nothing usable is left.
 */
function fragment(text) {
  const runs = String(text || '')
    // Cut at any word carrying a number's place, and at punctuation: "armour, evasion" on an item
    // would not be found by "armour evasion", so the wording either side of a comma stands alone.
    .split(/\S*#\S*|[()+,.:;]/)
    .map((run) => run.replace(/\s+/g, ' ').trim())
    .map((run) => run.replace(/^(?:to|increased|reduced|more|less|adds|of|and)\s+/i, '').replace(/\s+(?:to|of|and)$/i, ''))
    .filter(Boolean);
  if (!runs.length) return null;
  return runs.sort((a, b) => b.length - a.length)[0];
}

/** One term covers another when everything the other lights up, it lights up too. */
function covers(a, b) {
  return a !== b && SAFE.test(a) && b.includes(a);
}

/**
 * @param {object} o
 * @param {object} o.data data/vendor-search.json
 * @param {Array<{key: string, label: string, category: string|null}>} [o.empty] empty slots the character could fill, with the kind of item each takes
 * @param {string|null} [o.weapon] the Main Hand's category id (the trade site's), or null
 * @param {object|null} [o.checklist] the floor checklist, for the lines that fail
 * @param {Array<{key: string, label: string, weight: number}>} [o.weights] stat weights
 * @returns {{text: string, length: number, limit: number, terms: Array<{term: string, label: string, why: string, need: boolean}>, left: string[]}|null}
 */
function vendorSearch(o) {
  const data = (o && o.data) || null;
  if (!data) return null;
  const limit = Number.isFinite(data.limit) && data.limit > 10 ? Math.floor(data.limit) : 250;
  const maxTerms = Number.isFinite(data.maxTerms) && data.maxTerms > 0 ? Math.floor(data.maxTerms) : 8;
  const types = data.types || {};
  const wanted = []; // in order of need

  // need: asked for because something is missing or failing, not just because the build likes it
  const add = (term, label, why, need = true) => {
    if (!term || wanted.some((w) => w.term === term)) return;
    wanted.push({ term: String(term), label: String(label), why, need });
  };
  const list = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] || '');
  const type = (category, why) => {
    const t = category && types[category];
    if (t && t.term) add(t.term, t.label || category, why);
  };
  const line = (id) => (o.checklist && Array.isArray(o.checklist.lines) ? o.checklist.lines.find((l) => l.id === id) : null);

  // 1. What goes in an empty slot: anything there is a gain.
  for (const slot of o.empty || []) type(slot.category, `your ${slot.label} slot is empty`);

  // 2. The weapon, when it has fallen behind.
  const weapon = line('weapon');
  if (weapon && weapon.pass === false) type(o.weapon, 'your weapon has fallen behind your level');
  const damage = line('damage');
  if (damage && damage.pass === false) type(o.weapon, 'your weapon adds too little damage');

  // 3. Each Resistance short of its target, as one term.
  const resists = line('resists');
  const r = data.resist || {};
  if (resists && resists.pass === false && Array.isArray(resists.short) && resists.short.length && r.word) {
    const names = resists.short.map((el) => r[el]).filter(Boolean);
    if (names.length) {
      add(names.length === 1 ? `${names[0]} ${r.word}` : `(${names.join('|')}) ${r.word}`,
        `${list(resists.short.map((el) => el[0].toUpperCase() + el.slice(1)))} Resistance`,
        'you are short of it');
    }
  }

  // 4. Life (and Energy Shield, for a build that leans on it), then movement speed.
  const life = line('life');
  if (life && life.pass === false) {
    if (data.life) add(data.life.term, data.life.label, 'you are short of it');
    if (life.shield && data.shield) add(data.shield.term, data.shield.label, 'your build leans on it');
  }
  const boots = line('boots');
  if (boots && boots.pass === false && data.speed) add(data.speed.term, data.speed.label, 'your boots are slow');

  // 5. The kind of weapon the build uses, whatever its state: a better one is the biggest single gain.
  if (o.weapon && types[o.weapon]) add(types[o.weapon].term, types[o.weapon].label || o.weapon, 'the kind of weapon you use', false);

  // 6. The stats the build weighs most.
  const skip = Array.isArray(data.skip) ? data.skip : [];
  const overrides = Array.isArray(data.stats) ? data.stats : [];
  const rows = (o.weights || []).filter((w) => w && w.weight > 0 && typeof w.key === 'string' && !w.key.startsWith('@')).sort((a, b) => b.weight - a.weight);
  for (const row of rows) {
    const key = row.key.toLowerCase();
    if (skip.some((s) => key.includes(s))) continue;
    // The checklist already speaks for Resistances: once it knows them, only the ones that are short are asked for.
    if (r.word && resists && resists.pass !== null && resists.pass !== undefined && key.includes(r.word)) continue;
    const over = overrides.find((s) => s && s.match && key.includes(String(s.match).toLowerCase()));
    const term = over ? over.term : fragment(key);
    if (!term || (!over && !SAFE.test(term))) continue;
    add(term, over && over.label ? over.label : fragment(row.label) || term, 'your build weighs it heavily', false);
  }

  // A term that another already covers adds nothing: "physical damage" lights up "physical damage to attacks" too.
  // The wider term takes the place of the one it covers: it keeps the earlier position and the need.
  const kept = [];
  for (const w of wanted) {
    const wider = wanted.find((other) => covers(other.term, w.term));
    const term = wider || w;
    const there = kept.find((k) => k.term === term.term);
    if (there) {
      if (w.need && !there.need) { there.need = true; there.why = w.why; }
    } else {
      kept.push({ ...term, need: term.need || w.need, why: w.need && !term.need ? w.why : term.why });
    }
  }

  // Fit the box: in order of need, as many as it takes and no more than keeps the string useful.
  const terms = [];
  const left = [];
  let length = 2; // the two quotes
  for (const w of kept) {
    const cost = w.term.length + (terms.length ? 1 : 0);
    if (terms.length < maxTerms && length + cost <= limit) {
      terms.push(w);
      length += cost;
    } else {
      left.push(w.label);
    }
  }
  if (!terms.length) return null;
  return { text: `"${terms.map((t) => t.term).join('|')}"`, length, limit, terms, left };
}

/** Problems in a data file someone has edited: an empty list when it is sound. */
function validateVendorData(data) {
  const problems = [];
  if (!data || typeof data !== 'object') return ['vendor-search.json is not an object.'];
  for (const [id, t] of Object.entries(data.types || {})) {
    if (!t || typeof t.term !== 'string' || !t.term) problems.push(`types.${id} has no term.`);
    else if (t.term.includes('"')) problems.push(`types.${id}: a term cannot hold a double quote.`);
  }
  for (const s of data.stats || []) {
    if (!s || !s.match || !s.term) problems.push('Each entry in stats needs "match" and "term".');
    else if (String(s.term).includes('"')) problems.push(`stats "${s.match}": a term cannot hold a double quote.`);
  }
  for (const id of ['life', 'shield', 'speed']) {
    if (data[id] && String(data[id].term || '').includes('"')) problems.push(`${id}: a term cannot hold a double quote.`);
  }
  return problems;
}

module.exports = { vendorSearch, fragment, validateVendorData };
