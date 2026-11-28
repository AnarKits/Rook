'use strict';

/**
 * The leveling buddy: what is worth doing in the zone you are in, which
 * permanent rewards you have and have not picked up, and when a better flask
 * tier becomes usable.
 */

function normaliseName(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/^the\s+/, '')
    .trim();
}

class LevelingGuide {
  /** @param {object} data contents of data/leveling.json */
  constructor(data) {
    this.data = data || { zones: {}, flasks: [] };
    this.byName = new Map();
    for (const [code, zone] of Object.entries(this.data.zones || {})) {
      const key = normaliseName(zone.name);
      if (!this.byName.has(key)) this.byName.set(key, code);
    }
  }

  /** Zone entry for an area id, falling back to the zone name. */
  zone(code, name) {
    const zones = this.data.zones || {};
    if (code && zones[code]) return { code, ...zones[code] };
    const byName = this.byName.get(normaliseName(name));
    return byName ? { code: byName, ...zones[byName] } : null;
  }

  /** Every reward once, in campaign order. */
  allRewards() {
    const seen = new Set();
    const out = [];
    for (const [code, zone] of Object.entries(this.data.zones || {})) {
      for (const reward of zone.rewards || []) {
        if (seen.has(reward.id)) continue;
        seen.add(reward.id);
        out.push({ ...reward, zone: zone.name, code });
      }
    }
    return out;
  }

  /** Rewards for the zone that are not done yet. */
  pendingRewards(code, name, doneIds) {
    const zone = this.zone(code, name);
    if (!zone) return [];
    const done = new Set(doneIds || []);
    return (zone.rewards || []).filter((r) => !done.has(r.id));
  }

  /**
   * Which reward does a "has received ..." log line belong to?
   * Prefers a reward of the zone you are standing in (or its hand-in town),
   * then the earliest unclaimed reward with matching text.
   */
  matchReward(text, areaCode, doneIds) {
    const done = new Set(doneIds || []);
    const lower = String(text || '').toLowerCase();
    const candidates = this.allRewards().filter(
      (r) => !done.has(r.id) && (r.match || []).some((m) => lower.includes(String(m).toLowerCase())),
    );
    if (!candidates.length) return null;
    const zones = this.data.zones || {};
    const here = candidates.find((r) => {
      if (r.turnIn && r.turnIn === areaCode) return true;
      const zone = zones[areaCode];
      return Boolean(zone && (zone.rewards || []).some((x) => x.id === r.id));
    });
    return here || candidates[0];
  }

  /** Best flask tier usable at a level, and the next one coming. */
  flaskAdvice(level) {
    const tiers = this.data.flasks || [];
    let current = null;
    let next = null;
    for (const tier of tiers) {
      if (tier.level <= level) current = tier;
      else if (!next) next = tier;
    }
    return { current, next };
  }

  /** Flask tiers that became usable between two levels (for a nudge on level-up). */
  flaskUnlocks(previousLevel, level) {
    return (this.data.flasks || []).filter((t) => t.level > previousLevel && t.level <= level && t.level > 1);
  }

  /**
   * How the character's level compares with the area's monster level.
   *
   * Being a few levels under is normal in this game: in a real campaign log
   * the character entered zones 3 to 6 levels below them almost throughout.
   * So "under" is kept for a gap well beyond that, or it would nag in every zone.
   */
  static levelGap(characterLevel, areaLevel) {
    if (!Number.isFinite(characterLevel) || !Number.isFinite(areaLevel)) return { state: 'unknown', diff: 0 };
    const diff = characterLevel - areaLevel;
    if (diff <= -8) return { state: 'under', diff };
    if (diff >= 6) return { state: 'over', diff };
    return { state: 'ok', diff };
  }
}

module.exports = { LevelingGuide, normaliseName };
