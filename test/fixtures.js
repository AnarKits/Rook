'use strict';

/**
 * Hand-written test items in the exact layout the game and the trade site
 * use. Names and rolls are invented; the structure is what matters.
 */

const BOW_ADVANCED = `Item Class: Bows
Rarity: Rare
Gale Song
Rider Bow
--------
Physical Damage: 36-61
Elemental Damage: 27-36 (fire), 9-13 (cold), 5-82 (lightning)
Critical Hit Chance: 5.00%
Attacks per Second: 1.20
--------
Requires: Level 51, 103 (augmented) Dex
--------
Item Level: 80
--------
{ Prefix Modifier "Shocking" (Tier: 4) — Damage, Elemental, Lightning, Attack }
Adds 5(1-5) to 82(62-89) Lightning Damage
{ Prefix Modifier "Scorching" (Tier: 5) — Damage, Elemental, Fire, Attack }
Adds 27(20-30) to 36(31-46) Fire Damage
{ Prefix Modifier "Icy" (Tier: 8) — Damage, Elemental, Cold, Attack }
Adds 9(6-9) to 13(10-15) Cold Damage
{ Suffix Modifier "of Radiance" (Tier: 1) — Attack }
+57(41-60) to Accuracy Rating
15% increased Light Radius
`;

const RING_ADVANCED = `Item Class: Rings
Rarity: Rare
Dusk Coil
Prismatic Ring
--------
Requires: Level 45
--------
Item Level: 79
--------
{ Implicit Modifier — Elemental, Fire, Cold, Lightning, Resistance }
+8(7-10)% to all Elemental Resistances
--------
{ Prefix Modifier "Hale" (Tier: 5) — Life }
+62(55-69) to maximum Life
{ Suffix Modifier "of the Wrestler" (Tier: 7) — Attribute }
+12(9-12) to Strength
{ Suffix Modifier "of the Penguin" (Tier: 7) — Elemental, Cold, Resistance }
+15(11-15)% to Cold Resistance
`;

const HELMET_PLAIN = `Item Class: Helmets
Rarity: Rare
Grim Crest
Corsair Cap
--------
Quality: +12% (augmented)
Evasion Rating: 158 (augmented)
--------
Requires: Level 45, 64 Dex
--------
Sockets: S
--------
Item Level: 50
--------
+12% to Fire Resistance (rune)
--------
+41 to maximum Life
+18% to Lightning Resistance
22% increased Evasion Rating
--------
Corrupted
`;

const BODY_NORMAL = `Item Class: Body Armours
Rarity: Normal
Hexer's Robe
--------
Energy Shield: 61
--------
Requires: Level 28, 54 Int
--------
Item Level: 33
`;

const MACE_MAGIC_ADVANCED = `Item Class: Two Hand Maces
Rarity: Magic
Crackling Temple Maul of the Brute
--------
Physical Damage: 35-72
Lightning Damage: 1-50 (lightning)
Critical Hit Chance: 5.00%
Attacks per Second: 1.20
--------
Requires: Level 28, 57 (augmented) Str
--------
Item Level: 32
--------
{ Prefix Modifier "Crackling" (Tier: 7) — Damage, Elemental, Lightning, Attack }
Adds 1(1-4) to 50(46-66) Lightning Damage
{ Suffix Modifier "of the Brute" (Tier: 8) — Attribute }
+8(5-8) to Strength
`;

const MAGIC_ONE_MOD = `Item Class: Gloves
Rarity: Magic
Hale Linen Wraps
--------
Energy Shield: 14
--------
Item Level: 20
--------
{ Prefix Modifier "Hale" (Tier: 8) — Life }
+18(15-24) to maximum Life
`;

const UNIQUE_BELT = `Item Class: Belts
Rarity: Unique
Hollow Girdle
Rawhide Belt
--------
Requires: Level 20
--------
Item Level: 40
--------
{ Implicit Modifier }
23% increased Flask Life Recovery rate
--------
{ Unique Modifier — Life }
+55(40-60) to maximum Life
{ Unique Modifier }
Cannot be Chilled
--------
What the hollow holds, the hollow keeps.
`;

const GLOVES_UPGRADE_PLAIN = `Item Class: Gloves
Rarity: Rare
Storm Grasp
Furtive Wraps
--------
Evasion Rating: 120
--------
Requires: Level 40, 55 Dex
--------
Item Level: 62
--------
+88 to maximum Life
+31% to Fire Resistance
+27% to Cold Resistance
`;

/** A Path of Building (PoE 2) build file, cut down to the parts the app reads. */
const POB_XML = `<?xml version="1.0" encoding="UTF-8"?>
<PathOfBuilding2>
  <Build level="62" targetVersion="0_1" className="Ranger" ascendClassName="Deadeye" mainSocketGroup="1">
    <PlayerStat stat="Life" value="1840"/>
    <PlayerStat stat="EnergyShield" value="120"/>
    <PlayerStat stat="FireResist" value="75"/>
    <PlayerStat stat="FireResistOverCap" value="4"/>
    <PlayerStat stat="ColdResist" value="52"/>
    <PlayerStat stat="LightningResist" value="75"/>
    <PlayerStat stat="LightningResistOverCap" value="31"/>
    <PlayerStat stat="ChaosResist" value="11"/>
  </Build>
  <Items activeItemSet="1" useSecondWeaponSet="false">
    <Item id="1">
			Rarity: RARE
Storm Reach
Rider Bow
Unique ID: abc123
Item Level: 70
Quality: 20
Sockets: S S
Rune: None
Rune: None
LevelReq: 51
Implicits: 0
{prefix}{tags:damage}Adds 22 to 40 Physical Damage
{suffix}12% increased Attack Speed
		</Item>
    <Item id="2">
			Rarity: RARE
Dread Grip
Furtive Wraps
Evasion: 96
Item Level: 55
LevelReq: 33
Implicits: 0
{prefix}+45 to maximum Life
{suffix}+30% to Fire Resistance
{suffix}{range:0.5}+(10-20)% to Lightning Resistance
		<ModRange id="3" range="0.5"/></Item>
    <Item id="3">
			Rarity: RARE
Sol Band
Ruby Ring
LevelReq: 20
Implicits: 1
+25% to Fire Resistance
{prefix}+30 to maximum Life
		</Item>
    <Item id="4">
			Rarity: MAGIC
Sapphire Ring of the Lynx
LevelReq: 12
Implicits: 1
+22% to Cold Resistance
{suffix}+9 to Dexterity
{disabled}+99 to maximum Life
		</Item>
    <Item id="5">
			Rarity: UNIQUE
Old Faithful
Rawhide Belt
Variant: Pre 0.2
Variant: Current
Selected Variant: 2
Implicits: 0
{variant:1}+20 to maximum Life
{variant:2}+60 to maximum Life
		</Item>
    <ItemSet id="1" title="Default" useSecondWeaponSet="false">
      <Slot name="Weapon 1" itemId="1" itemPbURL=""/>
      <Slot name="Weapon 2" itemId="0" itemPbURL=""/>
      <Slot name="Gloves" itemId="2" itemPbURL=""/>
      <Slot name="Ring 1" itemId="3" itemPbURL=""/>
      <Slot name="Ring 2" itemId="4" itemPbURL=""/>
      <Slot name="Belt" itemId="5" itemPbURL=""/>
      <Slot name="Flask 1" itemId="0" itemPbURL=""/>
    </ItemSet>
  </Items>
  <Notes>fish &amp; chips &lt;3</Notes>
</PathOfBuilding2>`;

/** Shaped like GET /api/trade2/data/stats. */
const TRADE_STATS = {
  result: [
    {
      id: 'pseudo',
      label: 'Pseudo',
      entries: [
        { id: 'pseudo.pseudo_total_life', text: '+# total maximum Life', type: 'pseudo' },
        { id: 'pseudo.pseudo_total_fire_resistance', text: '+#% total to Fire Resistance', type: 'pseudo' },
        { id: 'pseudo.pseudo_total_cold_resistance', text: '+#% total to Cold Resistance', type: 'pseudo' },
      ],
    },
    {
      id: 'explicit',
      label: 'Explicit',
      entries: [
        { id: 'explicit.stat_3299347043', text: '# to maximum Life', type: 'explicit' },
        { id: 'explicit.stat_3372524247', text: '#% to Fire Resistance', type: 'explicit' },
        { id: 'explicit.stat_1671376347', text: '#% to Lightning Resistance', type: 'explicit' },
        { id: 'explicit.stat_1062208444', text: '#% increased Armour (Local)', type: 'explicit' },
        { id: 'explicit.stat_2866361420', text: '#% increased Armour', type: 'explicit' },
        { id: 'explicit.stat_3981240776', text: '# to Spirit', type: 'explicit' },
        { id: 'explicit.stat_2704225257', text: '# to Spirit', type: 'explicit' },
        { id: 'explicit.stat_9999', text: '#% reduced Attribute Requirements', type: 'explicit' },
        { id: 'explicit.stat_8888', text: 'Line one #\nLine two', type: 'explicit' },
      ],
    },
    { id: 'implicit', label: 'Implicit', entries: [{ id: 'implicit.stat_3299347043', text: '# to maximum Life', type: 'implicit' }] },
  ],
};

/** Shaped like GET /api/trade2/fetch/... (markup and all). */
function tradeListing(id, { life, fire, price, currency = 'exalted', online = true, ev = 100, inPerson = false }) {
  return {
    id,
    listing: {
      method: 'psapi',
      indexed: '2026-11-01T10:00:00Z',
      stash: { name: 'Sell', x: 1, y: 1 },
      price: { type: inPerson ? '~price' : '~b/o', amount: price, currency },
      // An Instant Buyout listing carries the gold fee; an In Person one carries a whisper.
      ...(inPerson ? { whisper: `@seller${id} Hi, I would like to buy your Test Grasp Furtive Wraps listed for ${price} ${currency} in Standard` } : { fee: 2000 }),
      account: { name: `seller${id}#1234`, online: online ? { league: 'Standard' } : null },
    },
    item: {
      realm: 'poe2',
      verified: true,
      w: 2,
      h: 2,
      icon: '',
      league: 'Standard',
      id: `item-${id}`,
      name: 'Test Grasp',
      typeLine: 'Furtive Wraps',
      baseType: 'Furtive Wraps',
      rarity: 'Rare',
      ilvl: 60,
      identified: true,
      properties: [{ name: 'Gloves', values: [], displayMode: 0 }, { name: '[Evasion|Evasion Rating]', values: [[String(ev), 0]], displayMode: 0, type: 17 }],
      requirements: [{ name: 'Level', values: [['40', 0]], displayMode: 0, type: 62 }],
      explicitMods: [`+${life} to maximum Life`, `+${fire}% to [Resistances|Fire Resistance]`],
      frameType: 2,
      extended: {
        ev,
        mods: {
          explicit: [
            { name: 'of the Volcano', tier: 'S4', level: 40, magnitudes: [{ hash: 'explicit.stat_3372524247', min: '26', max: '30' }] },
            { name: 'Robust', tier: 'P5', level: 30, magnitudes: [{ hash: 'explicit.stat_3299347043', min: '70', max: '84' }] },
          ],
        },
        hashes: { explicit: [['explicit.stat_3299347043', [1]], ['explicit.stat_3372524247', [0]]] },
      },
    },
  };
}

const LOG_LINES = [
  '2025/12/12 13:01:30 1004484500 2caa22da [DEBUG Client 1157464] Generating level 1 area "G1_1" with seed 3424458294',
  '2025/12/12 13:01:30 1004484390 7fbd122f [INFO Client 1157464] [SCENE] Set Source [(null)]',
  '2025/12/12 13:01:31 1004485140 7fbd122f [INFO Client 1157464] [SCENE] Set Source [The Riverbank]',
  '2025/12/12 13:03:36 1004610062 3ef232c2 [INFO Client 1157464] : Tester (Mercenary) is now level 2',
  '2025/12/12 13:03:46 1004620812 2caa22da [DEBUG Client 1157464] Generating level 15 area "G1_town" with seed 1',
  '2025/12/12 13:03:47 1004621375 7fbd122f [INFO Client 1157464] [SCENE] Set Source [Clearfell Encampment]',
  '2025/12/12 13:04:37 1004671484 2caa22da [DEBUG Client 1157464] Generating level 2 area "G1_2" with seed 3400077193',
  '2025/12/12 13:04:38 1004672000 7fbd122f [INFO Client 1157464] [SCENE] Set Source [Clearfell]',
  '2025/12/12 13:05:00 1004700000 7fbd122f [INFO Client 1157464] [SCENE] Set Source [Act 1]',
  '2025/12/12 13:05:05 1004705000 7fbd122f [INFO Client 1157464] [SCENE] Set Source [Clearfell]',
  '2025/12/12 13:06:09 1004763718 3ef232c2 [INFO Client 1157464] : Tester has been slain.',
  '2025/12/12 13:07:00 1004814156 3ef232c2 [INFO Client 1157464] : Tester has received +10% to [Resistances|Cold Resistance].',
  '2025/12/12 13:08:00 1004874156 3ef232c2 [INFO Client 1157464] : You have received 2 Weapon Set Passive Skill Points.',
  '2025/12/12 13:09:00 1004934156 3ef232c2 [INFO Client 1157464] #Stranger: : Tester (Mercenary) is now level 99',
  '2025/12/12 13:09:30 1004964156 3ef232c2 [INFO Client 1157464] Sekhema Asala: You received the death you deserved!',
];

module.exports = {
  BOW_ADVANCED,
  RING_ADVANCED,
  HELMET_PLAIN,
  BODY_NORMAL,
  MACE_MAGIC_ADVANCED,
  MAGIC_ONE_MOD,
  UNIQUE_BELT,
  GLOVES_UPGRADE_PLAIN,
  POB_XML,
  TRADE_STATS,
  tradeListing,
  LOG_LINES,
};
