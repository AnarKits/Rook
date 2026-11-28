'use strict';

/**
 * Links to poe2db.tw, the database the project uses as its reference for
 * item bases and the Modifiers each item class can roll.
 *
 * Rook only ever builds the link; the page opens in the player's own
 * browser. Its pages are named after the thing itself with spaces as
 * underscores:
 *   https://poe2db.tw/us/Furtive_Wraps     a base type (or a Unique)
 *   https://poe2db.tw/us/Gloves#Modifiers  the Modifiers an item class can roll
 */

const LOOKUP_ORIGIN = 'https://poe2db.tw';
const LOOKUP_ROOT = `${LOOKUP_ORIGIN}/us/`;

function pageName(name) {
  const clean = String(name || '')
    .replace(/[^A-Za-z0-9' ,-]/g, '')
    .trim()
    .replace(/\s+/g, '_');
  return clean.length >= 2 && clean.length <= 80 ? encodeURIComponent(clean) : null;
}

/**
 * @param {'base'|'class'} kind base: an item's own page; class: the Modifiers of an item class
 * @param {string} name "Furtive Wraps", "Gloves", "Body Armours"
 * @returns {string|null}
 */
function lookupUrl(kind, name) {
  const page = pageName(name);
  if (!page) return null;
  return `${LOOKUP_ROOT}${page}${kind === 'class' ? '#Modifiers' : ''}`;
}

/** What an item can be looked up by: its base (or its own name, for a Unique) and its item class. */
function lookupsFor(item) {
  if (!item) return [];
  const out = [];
  const named = item.name && item.baseType && item.name !== item.baseType;
  if (item.rarity === 'Unique' && item.name) out.push({ kind: 'base', name: item.name, label: item.name });
  // A Magic item copied in game has its base buried in its name; only offer a base that stands alone.
  else if (item.baseType && (named || item.rarity === 'Normal' || item.source === 'trade')) out.push({ kind: 'base', name: item.baseType, label: item.baseType });
  if (item.itemClass) out.push({ kind: 'class', name: item.itemClass, label: `Modifiers on ${item.itemClass}` });
  return out.filter((l) => lookupUrl(l.kind, l.name));
}

module.exports = { lookupUrl, lookupsFor, LOOKUP_ORIGIN, LOOKUP_ROOT };
