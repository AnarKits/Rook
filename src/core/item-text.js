'use strict';

/**
 * Writes an item out as text Path of Building can read back in.
 *
 * In Path of Building, Ctrl+V on the Items tab creates an item from text like
 * this, so a trade listing can be dropped into the build to see what it does
 * to the real numbers before buying it. The layout follows the one Path of
 * Building uses for items it imports from the trade site.
 */

const RARITY = { Normal: 'NORMAL', Magic: 'MAGIC', Rare: 'RARE', Unique: 'UNIQUE' };

function modLines(group) {
  return (group.lines || []).map((line) => line.text || line.raw || '').filter(Boolean);
}

/**
 * @param {object} item an item in the app's own shape (from the clipboard, a build, or a trade listing)
 * @returns {string}
 */
function itemTextForPob(item) {
  if (!item) return '';
  const out = [];
  out.push(`Rarity: ${RARITY[item.rarity] || String(item.rarity || 'RARE').toUpperCase()}`);
  // Normal and Magic items have one name line (the base is part of it); Rare
  // and Unique items have their own name above the base.
  const twoLines = (item.rarity === 'Rare' || item.rarity === 'Unique') && item.name && item.baseType && item.name !== item.baseType;
  if (twoLines) out.push(item.name, item.baseType);
  else out.push(item.name || item.baseType || 'Item');
  const d = item.defences || {};
  if (d.spirit) out.push(`Spirit: ${d.spirit}`);
  if (d.armour) out.push(`Armour: ${d.armour}`);
  if (d.evasion) out.push(`Evasion: ${d.evasion}`);
  if (d.energyShield) out.push(`Energy Shield: ${d.energyShield}`);
  if (item.itemLevel) out.push(`Item Level: ${item.itemLevel}`);
  if (item.quality) out.push(`Quality: ${item.quality}`);
  if (item.sockets > 0) out.push(`Sockets: ${Array(item.sockets).fill('S').join(' ')}`);
  if (item.requirements && item.requirements.level) out.push(`LevelReq: ${item.requirements.level}`);

  const before = [];
  const explicit = [];
  for (const group of item.mods || []) {
    const lines = modLines(group);
    if (group.kind === 'enchant') before.push(...lines.map((l) => `{enchant}${l}`));
    else if (group.kind === 'rune') before.push(...lines.map((l) => `{enchant}{rune}${l}`));
    else if (group.kind === 'implicit') before.push(...lines);
    else {
      const flag = group.fractured ? '{fractured}' : group.desecrated ? '{desecrated}' : group.crafted ? '{crafted}' : '';
      explicit.push(...lines.map((l) => `${flag}${l}`));
    }
  }
  out.push(`Implicits: ${before.length}`);
  out.push(...before, ...explicit);
  const flags = item.flags || {};
  if (flags.mirrored) out.push('Mirrored');
  if (flags.corrupted) out.push('Corrupted');
  if (flags.sanctified) out.push('Sanctified');
  return out.join('\n');
}

module.exports = { itemTextForPob };
