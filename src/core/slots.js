'use strict';

/**
 * Item classes, equipment slots and trade-site categories.
 *
 * Category ids are the option values the official trade site uses in
 * type_filters.filters.category (the same ids Path of Building and other
 * community tools send).
 */

// in-game "Item Class:" text -> { family, category, local }
//   family: which kind of slot it goes in
//   local:  whether its defence / damage mods are "local" to the item
const ITEM_CLASSES = {
  'Helmets': { family: 'helmet', category: 'armour.helmet', local: 'armour' },
  'Body Armours': { family: 'body', category: 'armour.chest', local: 'armour' },
  'Gloves': { family: 'gloves', category: 'armour.gloves', local: 'armour' },
  'Boots': { family: 'boots', category: 'armour.boots', local: 'armour' },
  'Shields': { family: 'offhand', category: 'armour.shield', local: 'armour' },
  'Bucklers': { family: 'offhand', category: 'armour.buckler', local: 'armour' },
  'Foci': { family: 'offhand', category: 'armour.focus', local: 'armour' },
  'Quivers': { family: 'offhand', category: 'armour.quiver', local: null },
  'Amulets': { family: 'amulet', category: 'accessory.amulet', local: null },
  'Rings': { family: 'ring', category: 'accessory.ring', local: null },
  'Belts': { family: 'belt', category: 'accessory.belt', local: null },
  'Bows': { family: 'weapon', category: 'weapon.bow', local: 'weapon', style: 'attack', twoHanded: true },
  'Crossbows': { family: 'weapon', category: 'weapon.crossbow', local: 'weapon', style: 'attack', twoHanded: true },
  'Quarterstaves': { family: 'weapon', category: 'weapon.warstaff', local: 'weapon', style: 'attack', twoHanded: true },
  'Two Hand Maces': { family: 'weapon', category: 'weapon.twomace', local: 'weapon', style: 'attack', twoHanded: true },
  'Two Hand Swords': { family: 'weapon', category: 'weapon.twosword', local: 'weapon', style: 'attack', twoHanded: true },
  'Two Hand Axes': { family: 'weapon', category: 'weapon.twoaxe', local: 'weapon', style: 'attack', twoHanded: true },
  'One Hand Maces': { family: 'weapon', category: 'weapon.onemace', local: 'weapon', style: 'attack' },
  'One Hand Swords': { family: 'weapon', category: 'weapon.onesword', local: 'weapon', style: 'attack' },
  'One Hand Axes': { family: 'weapon', category: 'weapon.oneaxe', local: 'weapon', style: 'attack' },
  'Spears': { family: 'weapon', category: 'weapon.spear', local: 'weapon', style: 'attack' },
  'Flails': { family: 'weapon', category: 'weapon.flail', local: 'weapon', style: 'attack' },
  'Daggers': { family: 'weapon', category: 'weapon.dagger', local: 'weapon', style: 'attack' },
  'Claws': { family: 'weapon', category: 'weapon.claw', local: 'weapon', style: 'attack' },
  'Talismans': { family: 'weapon', category: 'weapon.talisman', local: 'weapon', style: 'attack', twoHanded: true },
  'Wands': { family: 'weapon', category: 'weapon.wand', local: null, style: 'spell' },
  'Staves': { family: 'weapon', category: 'weapon.staff', local: null, style: 'spell', twoHanded: true },
  'Sceptres': { family: 'weapon', category: 'weapon.sceptre', local: null, style: 'minion' },
  'Jewels': { family: 'jewel', category: 'jewel', local: null },
  'Life Flasks': { family: 'flask', category: 'flask.life', local: null },
  'Mana Flasks': { family: 'flask', category: 'flask.mana', local: null },
  'Charms': { family: 'charm', category: 'flask.charm', local: null },
};

// The gear slots the checker works with, in display order.
const GEAR_SLOTS = [
  { key: 'weapon1', label: 'Main Hand', pob: 'Weapon 1', families: ['weapon'] },
  { key: 'weapon2', label: 'Off Hand', pob: 'Weapon 2', families: ['offhand', 'weapon'] },
  { key: 'helmet', label: 'Helmet', pob: 'Helmet', families: ['helmet'], category: 'armour.helmet' },
  { key: 'body', label: 'Body Armour', pob: 'Body Armour', families: ['body'], category: 'armour.chest' },
  { key: 'gloves', label: 'Gloves', pob: 'Gloves', families: ['gloves'], category: 'armour.gloves' },
  { key: 'boots', label: 'Boots', pob: 'Boots', families: ['boots'], category: 'armour.boots' },
  { key: 'amulet', label: 'Amulet', pob: 'Amulet', families: ['amulet'], category: 'accessory.amulet' },
  { key: 'ring1', label: 'Ring 1', pob: 'Ring 1', families: ['ring'], category: 'accessory.ring' },
  { key: 'ring2', label: 'Ring 2', pob: 'Ring 2', families: ['ring'], category: 'accessory.ring' },
  { key: 'belt', label: 'Belt', pob: 'Belt', families: ['belt'], category: 'accessory.belt' },
];

// No prototype behind it: a key such as "constructor" is not a slot.
const SLOT_BY_KEY = Object.assign(Object.create(null), Object.fromEntries(GEAR_SLOTS.map((s) => [s.key, s])));
const SLOT_BY_POB = Object.fromEntries(GEAR_SLOTS.map((s) => [s.pob, s]));

function classInfo(itemClass) {
  return (itemClass && ITEM_CLASSES[itemClass]) || null;
}

/**
 * Path of Building items carry no "Item Class" line, so weapons and off-hands
 * are recognised from the base type name. Returns null when unsure; the gear
 * checker then asks for the category instead of guessing.
 */
const BASE_NAME_HINTS = [
  [/\bquarterstaff\b/i, 'Quarterstaves'],
  [/\bcrossbow\b/i, 'Crossbows'],
  [/\bbow\b/i, 'Bows'],
  [/\bwand\b/i, 'Wands'],
  [/\bsceptre\b/i, 'Sceptres'],
  [/\bstaff\b/i, 'Staves'],
  [/\bspear\b/i, 'Spears'],
  [/\bflail\b/i, 'Flails'],
  [/\btalisman\b/i, 'Talismans'],
  [/\bbuckler\b/i, 'Bucklers'],
  [/\bfocus\b/i, 'Foci'],
  [/\bquiver\b/i, 'Quivers'],
  [/\bshield\b/i, 'Shields'],
  [/\b(greathammer|greatclub|maul|sledge)\b/i, 'Two Hand Maces'],
  // Path of Building gives no item class, so the base type's name is all there is to go on.
  [/\bgreatsword\b/i, 'Two Hand Swords'],
  [/\b\w*sword\b/i, 'One Hand Swords'],
  [/\bgreataxe\b/i, 'Two Hand Axes'],
  [/\b\w*axe\b/i, 'One Hand Axes'],
  [/\b(dagger|knife|shank|stiletto|kris)\b/i, 'Daggers'],
  [/\bclaws?\b/i, 'Claws'],
  [/\b(mace|club|hammer|warpick|torch)\b/i, 'One Hand Maces'],
];

const CLASS_BY_POB_SLOT = {
  'Helmet': 'Helmets',
  'Body Armour': 'Body Armours',
  'Gloves': 'Gloves',
  'Boots': 'Boots',
  'Amulet': 'Amulets',
  'Ring 1': 'Rings',
  'Ring 2': 'Rings',
  'Ring 3': 'Rings',
  'Belt': 'Belts',
  'Flask 1': 'Life Flasks',
  'Flask 2': 'Mana Flasks',
  'Charm 1': 'Charms',
  'Charm 2': 'Charms',
  'Charm 3': 'Charms',
};

function inferClass(baseType, pobSlotName) {
  if (pobSlotName && CLASS_BY_POB_SLOT[pobSlotName]) return CLASS_BY_POB_SLOT[pobSlotName];
  for (const [pattern, cls] of BASE_NAME_HINTS) {
    if (pattern.test(baseType || '')) return cls;
  }
  return null;
}

/** Which gear slots could an item of this class go into? */
function candidateSlots(itemClass, equipped) {
  const info = classInfo(itemClass);
  if (!info) return [];
  let slots = GEAR_SLOTS.filter((s) => s.families.includes(info.family)).map((s) => s.key);
  // A two-handed weapon goes in the main hand. Only where the character already holds a two-hander in the
  // off hand too (a passive allows that) is the off hand a place for one. (Asked without the gear: both, as before.)
  if (equipped && info.twoHanded && slots.includes('weapon1')) {
    const off = classInfo(equipped.weapon2 && equipped.weapon2.itemClass);
    if (!(off && off.twoHanded)) slots = slots.filter((key) => key !== 'weapon2');
  }
  return slots;
}

/** Trade category for a slot, given what is equipped there now. */
function categoryForSlot(slotKey, equippedItem) {
  const slot = SLOT_BY_KEY[slotKey];
  if (!slot) return null;
  if (slot.category) return slot.category;
  const info = classInfo(equippedItem && equippedItem.itemClass);
  if (info && slot.families.includes(info.family)) return info.category;
  return null; // weapon slot with an unrecognised weapon: caller must ask
}

/** Every item type the player can pick by hand, named as the game names the item class. */
function allCategories() {
  const seen = new Map();
  for (const [cls, info] of Object.entries(ITEM_CLASSES)) {
    if (!seen.has(info.category)) seen.set(info.category, cls);
  }
  return [...seen.entries()].map(([id, label]) => ({ id, label }));
}

module.exports = {
  ITEM_CLASSES,
  GEAR_SLOTS,
  SLOT_BY_KEY,
  SLOT_BY_POB,
  classInfo,
  inferClass,
  candidateSlots,
  categoryForSlot,
  allCategories,
};
