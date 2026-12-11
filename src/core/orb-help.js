'use strict';

/**
 * "What is this orb, and should I use it or keep it?": one plain sentence on what a copied orb (or anything
 * else that stacks) does, and one on what a new player should do with it. The wording is data
 * (data/orbs.json), checked by hand against Path of Exile 2; nothing here is worked out.
 *
 * An entry: { name, also: [other names], does, advice }. A family that shares one answer (essences, runes…)
 * is an entry with "has": a piece of the name, tried only when no entry is named exactly.
 * "Greater" and "Perfect" orbs fall back to the plain orb's entry when they have none of their own, with the
 * entry's "better" sentence added (what the higher kinds do differently), if it has one.
 */

const clean = (s) => String(s || '').trim().toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ');
const TIER = /^(lesser|greater|perfect) /;

function entries(data) {
  return data && Array.isArray(data.orbs) ? data.orbs.filter((o) => o && typeof o.does === 'string' && o.does) : [];
}

function named(list, name) {
  return list.find((o) => clean(o.name) === name || (Array.isArray(o.also) && o.also.some((a) => clean(a) === name))) || null;
}

/** What Rook says about the thing of that name, or null when he has no entry for it. */
function orbHelp(data, name) {
  const list = entries(data);
  const want = clean(name);
  if (!want || !list.length) return null;
  let found = named(list, want);
  let tiered = false;
  if (!found && TIER.test(want)) {
    found = named(list, want.replace(TIER, ''));
    tiered = Boolean(found);
  }
  if (!found) found = list.find((o) => typeof o.has === 'string' && o.has && want.includes(clean(o.has))) || null;
  if (!found) return null;
  const does = tiered && found.better ? `${found.does} ${found.better}` : found.does;
  const advice = typeof found.advice === 'string' ? found.advice : '';
  return { name: found.name || found.has, does, advice, say: advice ? `${does} ${advice}` : does };
}

module.exports = { orbHelp };
