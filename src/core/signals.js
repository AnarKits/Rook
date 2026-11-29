'use strict';

/**
 * Scaling signals (docs/design.md): how a build scales when it is not the obvious way.
 *
 * A build that stacks Mana for damage looks like any other spell build until the wording of one gem or
 * passive is read: "extra Lightning damage for each 100 maximum Mana". The rules in data/signals.json match
 * that wording (on the build's keystones, notables and ascendancy nodes, on the Modifiers of worn items) or
 * name the gem, and say what it does to the worth of a stat. Rook then weighs gear accordingly and tells the
 * player why in one sentence that names the thing on their own character.
 *
 * It gives a direction, not a size: the figures are judgements, and the note says so. What no rule matches
 * is simply not seen; Rook then goes by the ordinary baseline for attacks, spells or minions.
 */

const ATTRIBUTE_KEYS = { strength: '# to strength', dexterity: '# to dexterity', intelligence: '# to intelligence' };

function compile(rules) {
  const out = [];
  for (const rule of Array.isArray(rules) ? rules : []) {
    if (!rule || typeof rule.id !== 'string' || typeof rule.say !== 'string') continue;
    let match = null;
    if (typeof rule.match === 'string' && rule.match) {
      try { match = new RegExp(rule.match, 'i'); } catch (_) { continue; } // a broken rule is passed over, not thrown on
    }
    const gems = Array.isArray(rule.gems) ? rule.gems.filter((g) => typeof g === 'string').map((g) => g.toLowerCase()) : [];
    if (!match && !gems.length) continue;
    out.push({ rule, match, gems });
  }
  return out;
}

/**
 * @param {Array<{kind: 'passive'|'gem'|'item', name: string, text?: string}>} sources what the build has: a passive
 *   or an item line with its wording, a gem by name
 * @param {object[]} rules the rules of data/signals.json
 * @param {{style?: string|null}} [ctx] how the build deals its damage (attack, spell, minion): a rule bound to a style
 *   holds only for that one, and is passed over when the style is not known (missed, not guessed)
 * @returns {Array<{id: string, sources: Array<{kind: string, name: string}>, attribute?: string}>} each rule that
 *   something on the build sets off, with what does (first found first); for an attribute rule, one per attribute
 */
function findSignals(sources, rules, ctx) {
  const style = ctx && typeof ctx.style === 'string' ? ctx.style : null;
  const fits = (styles) => !Array.isArray(styles) || !styles.length || (style !== null && styles.includes(style));
  const found = new Map();
  const add = (key, id, source, extra) => {
    if (!found.has(key)) found.set(key, { id, sources: [], ...(extra || {}) });
    const hit = found.get(key);
    if (!hit.sources.some((s) => s.kind === source.kind && s.name === source.name)) hit.sources.push({ kind: source.kind, name: source.name });
  };
  for (const c of compile(rules)) {
    if (!fits(c.rule.styles)) continue;
    for (const source of Array.isArray(sources) ? sources : []) {
      if (!source || typeof source.name !== 'string') continue;
      if (source.kind === 'gem') {
        if (c.gems.includes(source.name.toLowerCase())) add(c.rule.id, c.rule.id, source);
        continue;
      }
      if (!c.match || typeof source.text !== 'string') continue;
      const m = c.match.exec(source.text);
      if (!m) continue;
      if (Number.isFinite(c.rule.attribute)) {
        const attribute = Object.keys(ATTRIBUTE_KEYS).find((a) => m[0].toLowerCase().includes(a));
        // "Spell Damage per 10 Strength" is for a build of spells; "Attack Damage per…" for one of attacks.
        const wording = m[0].toLowerCase();
        const bound = wording.includes('spell damage') ? ['spell'] : wording.includes('attack damage') ? ['attack'] : null;
        if (attribute && fits(bound)) add(`${c.rule.id}:${attribute}`, c.rule.id, source, { attribute });
        continue;
      }
      add(c.rule.id, c.rule.id, source);
    }
  }
  // A rule that makes others void (no Mana at all) takes them out: they are neither weighed nor said.
  const hits = [...found.values()];
  const voided = new Set();
  for (const hit of hits) {
    const rule = (Array.isArray(rules) ? rules : []).find((r) => r && r.id === hit.id);
    for (const id of (rule && Array.isArray(rule.cancels) ? rule.cancels : [])) voided.add(id);
  }
  return hits.filter((hit) => !voided.has(hit.id));
}

const listOf = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] || '');

/**
 * Weights with the signals applied, and what to tell the player.
 * @param {Record<string, number>} weights
 * @param {ReturnType<typeof findSignals>} hits
 * @param {object[]} rules
 * @returns {{weights: Record<string, number>, signals: Array<{id: string, say: string, sources: object[]}>}}
 */
function applySignals(weights, hits, rules) {
  const out = { ...weights };
  const byId = new Map((Array.isArray(rules) ? rules : []).map((r) => [r.id, r]));
  const signals = [];
  const folds = [];
  const zeroed = new Set();
  for (const hit of hits || []) {
    const rule = byId.get(hit.id);
    if (!rule) continue;
    for (const key of Array.isArray(rule.zero) ? rule.zero : []) zeroed.add(key);
    for (const [key, weight] of Object.entries(rule.raise || {})) {
      if (Number.isFinite(weight)) out[key] = Math.max(Number(out[key]) || 0, weight);
    }
    if (hit.attribute && Number.isFinite(rule.attribute)) {
      const key = ATTRIBUTE_KEYS[hit.attribute];
      out[key] = Math.max(Number(out[key]) || 0, rule.attribute);
    }
    for (const fold of Array.isArray(rule.fold) ? rule.fold : []) if (fold && fold.from && fold.to) folds.push(fold);
    const source = listOf(hit.sources.slice(0, 3).map((s) => s.name));
    const attribute = hit.attribute ? `${hit.attribute[0].toUpperCase()}${hit.attribute.slice(1)}` : '';
    signals.push({ id: hit.id, sources: hit.sources, say: rule.say.replace(/\{source\}/g, source).replace(/\{attribute\}/g, attribute) });
  }
  // What is worth nothing stays at nothing, whatever another rule raised it to (no Mana beats "Mana is damage").
  for (const key of zeroed) out[key] = 0;
  // One stat becoming another is worth exactly what the other is, once the rest is done: more, or less.
  for (const fold of folds) out[fold.from] = Number(out[fold.to]) || 0;
  return { weights: out, signals };
}

module.exports = { findSignals, applySignals, compile };
