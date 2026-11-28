'use strict';

/**
 * Maps the app's canonical modifier keys to the stat ids the official trade
 * site searches by (for example "# to maximum life" -> explicit.stat_3299347043).
 *
 * The full list comes from the trade site's own stat list at run time. A small
 * built-in seed (data/trade-stats-seed.json) covers the common stats so the
 * gear checker still works before that list has been downloaded.
 *
 * Some stats exist twice: once for the item itself ("Local", such as armour
 * on a helmet) and once global. Which one applies depends on the item.
 */

const { canonicalKey, stripMarkup } = require('./text');

const LOCAL_SUFFIX = /\s*\(Local\)\s*$/i;

// Pseudo stats add up every source on the item (explicit, implicit, runes),
// which is what you want when hunting for life or resistances.
const PSEUDO_FOR_KEY = {
  '# to maximum life': 'pseudo.pseudo_total_life',
  '# to maximum mana': 'pseudo.pseudo_total_mana',
  '#% to fire resistance': 'pseudo.pseudo_total_fire_resistance',
  '#% to cold resistance': 'pseudo.pseudo_total_cold_resistance',
  '#% to lightning resistance': 'pseudo.pseudo_total_lightning_resistance',
  '#% to chaos resistance': 'pseudo.pseudo_total_chaos_resistance',
  '# to strength': 'pseudo.pseudo_total_strength',
  '# to dexterity': 'pseudo.pseudo_total_dexterity',
  '# to intelligence': 'pseudo.pseudo_total_intelligence',
  '#% increased movement speed': 'pseudo.pseudo_increased_movement_speed',
  // How much room is left to craft on: empty Prefix and Suffix Modifiers.
  '@openPrefix': 'pseudo.pseudo_number_of_empty_prefix_mods',
  '@openSuffix': 'pseudo.pseudo_number_of_empty_suffix_mods',
};

class StatsIndex {
  constructor() {
    /** @type {Map<string, {global: string[], local: string[], inverted: boolean}>} */
    this.explicit = new Map();
    this.pseudo = new Set();
    /** @type {Map<string, string>} key -> the stat as the trade site words it */
    this.labels = new Map();
    this.source = 'empty';
  }

  get size() {
    return this.explicit.size;
  }

  addExplicit(id, text) {
    if (!id || !text || text.includes('\n')) return;
    const local = LOCAL_SUFFIX.test(text);
    const { key, inverted } = canonicalKey(text.replace(LOCAL_SUFFIX, ''));
    if (!key) return;
    let entry = this.explicit.get(key);
    if (!entry) {
      entry = { global: [], local: [], inverted };
      this.explicit.set(key, entry);
    }
    const list = local ? entry.local : entry.global;
    if (!list.includes(id)) list.push(id);
    if (!this.labels.has(key) && !inverted) this.labels.set(key, stripMarkup(text.replace(LOCAL_SUFFIX, '')));
  }

  /** Build from the trade site's stat list: { result: [{ id, entries: [{id, text}] }] }. */
  static fromApi(payload) {
    const index = new StatsIndex();
    const groups = payload && Array.isArray(payload.result) ? payload.result : [];
    for (const group of groups) {
      const entries = Array.isArray(group.entries) ? group.entries : [];
      if (group.id === 'explicit') {
        for (const e of entries) index.addExplicit(e.id, e.text);
      } else if (group.id === 'pseudo') {
        for (const e of entries) if (e.id) index.pseudo.add(e.id);
      }
    }
    index.source = 'trade site';
    return index;
  }

  static fromSeed(seed) {
    const index = new StatsIndex();
    for (const [key, entry] of Object.entries((seed && seed.explicit) || {})) {
      index.explicit.set(key, {
        global: [...(entry.g || [])],
        local: [...(entry.l || [])],
        inverted: Boolean(entry.inv),
      });
    }
    for (const id of (seed && seed.pseudo) || []) index.pseudo.add(id);
    for (const [key, text] of Object.entries((seed && seed.labels) || {})) index.labels.set(key, text);
    index.source = 'built-in list';
    return index;
  }

  /** Take every entry from another index, replacing entries with the same key. */
  absorb(other) {
    for (const [key, e] of other.explicit) {
      this.explicit.set(key, { global: [...e.global], local: [...e.local], inverted: e.inverted });
    }
    for (const id of other.pseudo) this.pseudo.add(id);
    for (const [key, text] of other.labels) this.labels.set(key, text);
    return this;
  }

  toSeed() {
    const explicit = {};
    for (const [key, e] of this.explicit) {
      const out = {};
      if (e.global.length) out.g = e.global;
      if (e.local.length) out.l = e.local;
      if (e.inverted) out.inv = true;
      explicit[key] = out;
    }
    return { explicit, pseudo: [...this.pseudo], labels: Object.fromEntries(this.labels) };
  }

  /**
   * Stat ids to search by for a key.
   * @param {string} key canonical key
   * @param {{local?: boolean}} [opts] local: the item is armour or a weapon
   */
  resolve(key, opts = {}) {
    const pseudoId = PSEUDO_FOR_KEY[key];
    if (pseudoId && this.pseudo.has(pseudoId)) {
      return { ids: [pseudoId], inverted: false, pseudo: true };
    }
    const entry = this.explicit.get(key);
    if (!entry) return null;
    const ids = opts.local && entry.local.length ? entry.local : entry.global.length ? entry.global : entry.local;
    if (!ids.length) return null;
    return { ids: [...ids], inverted: entry.inverted, pseudo: false };
  }
}

module.exports = { StatsIndex, PSEUDO_FOR_KEY };
