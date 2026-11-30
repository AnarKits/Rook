'use strict';

/**
 * The full check-up: everything Path of Building's totals can say a build still needs, beyond the
 * floor checklist (src/core/checklist.js), which stays short on purpose.
 *
 * Each line is a reading of the player's own build file, as Path of Building worked it out:
 *   attributes  Strength, Dexterity and Intelligence against what gear and gems require
 *   spirit      Spirit reserved against Spirit there is
 *   mana        the main skill's cost against the Mana left to spend
 *   accuracy    the chance to hit, for a build that attacks
 *   chaos       Chaos Resistance, once the campaign asks for it
 *   wearable    gear in the build that needs a higher level than the character is
 *   maxhit      which kind of damage the build stands up to least: told, never judged
 *
 * A line whose total the file does not carry is "not known yet". Nothing is worked out on a guess.
 * Lines have the checklist's own shape, so the same card draws them.
 */

const ATTRIBUTES = [['Str', 'Strength'], ['Dex', 'Dexterity'], ['Int', 'Intelligence']];
const HITS = [['Physical', 'Physical'], ['Fire', 'Fire'], ['Cold', 'Cold'], ['Lightning', 'Lightning'], ['Chaos', 'Chaos']];

const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const listOf = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] || '');
const whole = (n) => Math.round(n).toLocaleString('en-GB');

/**
 * @param {object} o
 * @param {object|null} o.stats Path of Building's totals for the player's build
 * @param {'attack'|'spell'|'minion'|null} o.style how the build deals its damage
 * @param {number|null} o.level the character's level
 * @param {string|null} o.stageId the part of the campaign (act1 ... interludes, endgame)
 * @param {object} [o.data] data/checklist.json `checkup`
 * @param {(slot: string) => object|null} o.worn the item worn in a slot
 * @param {Array<{key: string, label: string}>} o.slots the gear slots
 * @param {string|null} [o.startSlot] the slot to look in first for a stat that can sit anywhere
 * @returns {{lines: Array<object>, next: object|null, failed: number, passed: number, known: number}}
 */
function checkup(o) {
  const stats = (o && o.stats) || {};
  const data = (o && o.data) || {};
  const level = num(o && o.level);
  const lines = [];
  const unknown = 'Not known yet. Rook reads it from your Path of Building build.';

  // Attributes against what the build's own gear and gems require.
  {
    const rows = ATTRIBUTES.map(([stat, label]) => ({ label, have: num(stats[stat]), need: num(stats[`Req${stat}`]) }));
    const known = rows.filter((r) => r.have !== null && r.need !== null);
    const short = known.filter((r) => r.have < r.need);
    lines.push({
      id: 'attributes',
      label: 'Attributes',
      pass: known.length ? short.length === 0 : null,
      want: 'what your gear and gems require',
      text: !known.length ? unknown : short.length
        ? `${short.map((r) => `${r.label} ${Math.round(r.have)}, and your gear and gems need ${Math.round(r.need)}`).join('; ')}.`
        : 'You have the Strength, Dexterity and Intelligence your gear and gems require.',
      why: 'A gem or an item whose requirement you do not meet does nothing until you do.',
      fix: 'Look for gear with the attribute you are short of.',
      action: short.length ? `get ${short.map((r) => `${Math.max(1, Math.round(r.need) - Math.round(r.have))} more ${r.label}`).join(' and ')}` : null,
      slot: (o && o.startSlot) || null,
    });
  }

  // Spirit: what is reserved against what there is.
  {
    const spirit = num(stats.Spirit);
    const free = num(stats.SpiritUnreserved);
    lines.push({
      id: 'spirit',
      label: 'Spirit',
      // No Spirit and nothing reserved says nothing either way.
      pass: free === null || (free === 0 && !(spirit > 0)) ? null : free >= 0,
      want: 'no more reserved than you have',
      text: free === null ? unknown : free === 0 && !(spirit > 0) ? 'You have no Spirit, and nothing reserves any.' : free < 0
        ? `Your skills reserve ${Math.round(-free)} more Spirit than you have${spirit !== null ? ` (${Math.round(spirit)})` : ''}.`
        : `${Math.round(free)} Spirit to spare${spirit !== null ? ` of ${Math.round(spirit)}` : ''}.`,
      why: 'A skill that reserves Spirit you do not have cannot be switched on.',
      fix: 'Look for Spirit on a sceptre, body armour or amulet, or switch one of the skills off.',
      action: free !== null && free < 0 ? `find ${Math.round(-free)} more Spirit` : null,
      slot: null,
    });
  }

  // Mana: the main skill's cost against what is left to spend.
  {
    const cost = num(stats.ManaCost);
    const left = num(stats.ManaUnreserved) === null ? num(stats.Mana) : num(stats.ManaUnreserved);
    const known = cost !== null && left !== null && cost > 0;
    lines.push({
      id: 'mana',
      label: 'Mana',
      pass: known ? cost <= left : null,
      want: 'enough to use your main skill',
      text: !known ? 'Not known yet. Rook reads your main skill’s cost from your Path of Building build, when it has one.' : cost > left
        ? `Your main skill costs ${Math.round(cost)} Mana and you have ${Math.round(left)} to spend.`
        : `Your main skill costs ${Math.round(cost)} Mana of the ${Math.round(left)} you have to spend.`,
      why: 'A skill that costs more Mana than you have cannot be used.',
      fix: 'Look for gear with maximum Mana, or a cheaper support gem.',
      action: known && cost > left ? 'get more Mana' : null,
      slot: (o && o.startSlot) || null,
    });
  }

  // The chance to hit, for a build that attacks.
  {
    const hit = num(stats.HitChance);
    const want = num(data.hitChance);
    const judged = o && o.style === 'attack' && hit !== null && hit > 0 && want !== null;
    lines.push({
      id: 'accuracy',
      label: 'Chance to hit',
      pass: judged ? hit >= want : null,
      want: want === null ? 'not judged' : `${want}%`,
      text: !judged
        ? (o && o.style && o.style !== 'attack' ? 'Not judged: this build does not attack.' : unknown)
        : hit >= want ? `By Path of Building’s reckoning about ${Math.round(hit)}% of your main skill’s attacks land. Rook’s rule of thumb is ${want}% or more.` : `By Path of Building’s reckoning about ${Math.round(hit)}% of your main skill’s attacks land. Rook’s rule of thumb is ${want}%.`,
      why: 'An attack that misses does nothing, so every point of this is a point of damage.',
      fix: 'Look for gear with Accuracy Rating.',
      action: judged && hit < want ? 'get more Accuracy Rating' : null,
      slot: (o && o.startSlot) || null,
    });
  }

  // Chaos Resistance, from the part of the campaign that starts to ask for it.
  {
    const have = num(stats.ChaosResist);
    const table = data.chaos || {};
    const want = o && o.stageId && o.stageId in table ? num(table[o.stageId]) : null;
    // Chaos Inoculation: immune to Chaos damage, so its Resistance is not a thing to fix.
    if (o && o.noLife) {
      lines.push({ id: 'chaos', label: 'Chaos Resistance', pass: true, want: 'nothing: you are immune', text: 'Chaos Inoculation makes you immune to Chaos damage, so this does not matter to you.', why: 'Chaos damage is the kind that least gear protects against.', fix: '', action: null, slot: null });
    } else
    lines.push({
      id: 'chaos',
      label: 'Chaos Resistance',
      pass: have === null || want === null ? null : have >= want,
      want: want === null ? 'not asked for yet' : `${want}%`,
      text: want === null ? 'Not asked for yet in this part of the campaign.' : have === null ? unknown
        : have >= want ? `${Math.round(have)}%. Rook’s rule of thumb here is ${want}% or more.` : `${Math.round(have)}%. Rook’s rule of thumb here is at least ${want}%.`,
      why: 'Chaos damage is the kind that least gear protects against.',
      fix: 'Look for gear with Chaos Resistance.',
      action: have !== null && want !== null && have < want ? 'raise your Chaos Resistance' : null,
      slot: (o && o.startSlot) || null,
    });
  }

  // Gear in the build the character is not yet high enough to wear (a build planned ahead in Path of Building).
  {
    const ahead = [];
    for (const slot of (o && o.slots) || []) {
      const item = typeof o.worn === 'function' ? o.worn(slot.key) : null;
      const req = item && item.requirements ? num(item.requirements.level) : null;
      if (req !== null && level !== null && req > level) ahead.push({ slot, item, req });
    }
    const any = ((o && o.slots) || []).some((slot) => typeof o.worn === 'function' && o.worn(slot.key));
    lines.push({
      id: 'wearable',
      label: 'Gear you can wear',
      pass: level === null || !any ? null : ahead.length === 0,
      want: 'nothing above your level',
      text: level === null || !any ? 'Not known yet. Rook needs your level and your gear.' : ahead.length
        ? `${listOf(ahead.map((a) => `${a.item.name || a.item.baseType} (${a.slot.label}) needs level ${a.req}`))}; Rook has you at level ${level}. If that is right, you are wearing something else there for now, and the totals in your build file are ahead of you.`
        : 'Everything in your build is gear you can wear at your level.',
      why: 'Totals worked out with gear you cannot wear yet are better than what you have in game.',
      fix: 'In Path of Building, put on what you really wear and save, or look for a piece for that slot now.',
      action: ahead.length ? `find a ${ahead[0].slot.label} you can wear now` : null,
      slot: ahead.length ? ahead[0].slot.key : null,
    });
  }

  // The kind of damage the build stands up to least. Path of Building's own figure; Rook has no target for it.
  {
    // Path of Building's elemental figures rest on its own Resistance penalty: when that is not the one the
    // character has met, they are not the character's, and only the other two kinds are compared.
    const elemental = ['Fire', 'Cold', 'Lightning'];
    const hits = HITS.map(([stat, label]) => ({ label, value: num(stats[`${stat}MaximumHitTaken`]) }))
      .filter((h) => h.value !== null && h.value > 0 && !(o && o.elementalShifted && elemental.includes(h.label)));
    const least = hits.length >= 2 ? Math.min(...hits.map((h) => h.value)) : null;
    const most = hits.length >= 2 ? Math.max(...hits.map((h) => h.value)) : null;
    // Even on every side: there is no weakest to tell.
    const lows = least !== null && most > least ? hits.filter((h) => h.value === least) : [];
    const low = lows.length ? { label: listOf(lows.map((h) => h.label)), value: least } : null;
    const high = low ? hits.find((h) => h.value === most) : null;
    lines.push({
      id: 'maxhit',
      label: 'Weakest side',
      pass: null,
      told: Boolean(low),
      want: 'told, not judged',
      text: !low ? unknown
        : `${low.label} damage: by Path of Building’s reckoning one hit of about ${whole(low.value)} would kill you. You stand up best to ${high.label} (about ${whole(high.value)}).`,
      why: 'The kind of damage you take worst is where the next sudden death comes from.',
      fix: o && o.noLife ? 'More Energy Shield raises every side. A Resistance under its maximum raises its own; Armour raises the Physical one.' : 'More Life raises every side. A Resistance under its maximum raises its own; Armour raises the Physical one.',
      action: null,
      slot: null,
    });
  }

  // The Life flask against the tier the level allows: a fix that costs gold at a vendor, not orbs.
  {
    const tiers = Array.isArray(o && o.flaskTiers) ? o.flaskTiers.filter((t) => t && typeof t.name === 'string' && Number.isFinite(t.level)) : [];
    const flask = Array.isArray(o && o.flasks) ? o.flasks.find((f) => f && /life flask/i.test(String(f.baseType || ''))) : null;
    // (A Magic flask's name carries its affixes round the tier; a Unique one is its own thing, not judged by tier.)
    const unique = Boolean(flask && /unique/i.test(String(flask.rarity || '')));
    const have = flask && !unique ? tiers.findIndex((t) => new RegExp(`\\b${t.name} Life Flask\\b`, 'i').test(String(flask.baseType))) : -1;
    let best = -1;
    if (level !== null) tiers.forEach((t, i) => { if (t.level <= level) best = i; });
    const judged = have >= 0 && best >= 0;
    const behind = judged && have < best;
    const a = (word) => (/^[aeiou]/i.test(word) ? 'an' : 'a');
    lines.push({
      id: 'flask',
      label: 'Life flask',
      pass: judged ? !behind : null,
      want: best >= 0 ? `${tiers[best].name}, from level ${tiers[best].level}` : 'the newest your level allows',
      text: unique ? 'A Unique flask: Rook does not judge those by their size.'
        : !judged ? unknown
        : behind ? `Yours is ${a(tiers[have].name)} ${tiers[have].name} Life Flask; from level ${tiers[best].level} you can use ${a(tiers[best].name)} ${tiers[best].name} one.`
        : `${tiers[have].name} Life Flask: the newest your level allows.`,
      why: 'A newer flask gives back more Life each time you drink.',
      fix: 'A vendor in town usually sells the newer one, for gold: no orbs needed.',
      action: behind ? 'get a newer Life flask' : null,
      slot: null,
    });
  }

  return {
    lines,
    next: lines.find((l) => l.pass === false) || null,
    failed: lines.filter((l) => l.pass === false).length,
    passed: lines.filter((l) => l.pass === true).length,
    known: lines.filter((l) => l.pass !== null).length,
  };
}

module.exports = { checkup };
