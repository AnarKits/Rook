'use strict';
// Spike demo: start the engine, load builds, swap an item, time it.
//   node experiments/pob-engine/demo.js <luajit> <PathOfBuilding-PoE2 checkout>

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { startEngine, buildCodeToXml } = require('./pob-bridge');
const fixtures = require('../../test/fixtures');

const [luajit, pobRoot] = process.argv.slice(2);
if (!luajit || !pobRoot) {
  console.error('usage: node demo.js <path to luajit> <path to a PathOfBuilding-PoE2 checkout>');
  process.exit(2);
}

const ms = (t) => `${(Number(process.hrtime.bigint() - t) / 1e6).toFixed(0)} ms`;
const rssMb = (pid) => {
  try {
    const m = /VmRSS:\s+(\d+) kB/.exec(fs.readFileSync(`/proc/${pid}/status`, 'utf8'));
    return m ? `${(m[1] / 1024).toFixed(0)} MB` : 'n/a';
  } catch { return 'n/a (not Linux)'; }
};
const HEAD = ['Life', 'EnergyShield', 'Evasion', 'FireResist', 'ColdResist', 'LightningResist', 'ChaosResist',
  'TotalEHP', 'FireMaximumHitTaken', 'TotalDPS', 'CombinedDPS'];
const show = (s) => HEAD.map((k) => `${k}=${s[k] === undefined ? '-' : Math.round(s[k] * 10) / 10}`).join('  ');

// A bow in Path of Building's own item text, so the sample build has a weapon PoB surely reads.
const BOW = `Rarity: RARE
Storm Reach
Rider Bow
Quality: 20
LevelReq: 51
Implicits: 0
Adds 22 to 40 Physical Damage
Adds 5 to 82 Lightning Damage
12% increased Attack Speed`;
const OLD_GLOVES = `Rarity: RARE
Dread Grip
Furtive Wraps
Implicits: 0
+45 to maximum Life
+30% to Fire Resistance
+15% to Lightning Resistance`;

// Take 40 passives outward from the class start: stands in for a real tree.
const ALLOC = `
local spec = build.spec
local n = 0
while n < 40 do
  local best
  for _, node in pairs(spec.nodes) do
    if not node.alloc and node.pathDist == 1 and not node.ascendancyName
       and (node.type == "Normal" or node.type == "Notable") then
      if not best or node.id < best.id then best = node end
    end
  end
  if not best then break end
  spec:AllocNode(best)
  n = n + 1
end
spec:AddUndoState()
build.buildFlag = true
return n`;

async function main() {
  process.env.ROOK_POB_EVAL = '1';
  let t = process.hrtime.bigint();
  const engine = startEngine({
    luajit,
    pobSrc: path.join(pobRoot, 'src'),
    pobLua: path.join(pobRoot, 'runtime', 'lua'),
  });
  const hello = await engine.ready;
  console.log(`start-up: ${ms(t)} wall (Lua says ${hello.startSeconds.toFixed(2)} s CPU); PoB ${hello.version}, tree ${hello.treeVersion}; memory ${rssMb(engine.pid)}`);

  // 1. Make a whole build (class, level, passives, skill, gear) and save it as PoB XML.
  await engine.call('new', { class: 'Ranger', level: 62 });
  const alloc = await engine.call('eval', { code: ALLOC });
  await engine.call('skills', { text: 'Lightning Arrow 14/0  1\nMartial Tempo 1/0  1' });
  await engine.equip(BOW, 'Weapon 1');
  await engine.equip(OLD_GLOVES, 'Gloves');
  await engine.equip(fixtures.RING_ADVANCED, 'Ring 1');
  const saved = await engine.call('save');
  console.log(`sample build: ${alloc.value} passives, saved as ${saved.xml.length} bytes of PoB XML`);

  // 2. Load that XML the way Rook would load the file PoB saves.
  t = process.hrtime.bigint();
  // Through a build code (what "Export build" and pobb.in give): Node unzips, PoB gets XML.
  const code = zlib.deflateSync(Buffer.from(saved.xml)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_');
  const full = await engine.load(buildCodeToXml(code));
  console.log(`\nload full build: ${ms(t)}  (${full.class} level ${full.level}, ${full.passives} passives, main skill ${full.mainSkill})`);
  console.log(`  ${show(full.stats)}`);

  // 3. What if these gloves (text as copied in the game, Ctrl+C) replaced the ones worn?
  t = process.hrtime.bigint();
  const cmp = await engine.compare(fixtures.GLOVES_UPGRADE_PLAIN);
  console.log(`\ncompare gloves (build untouched): ${ms(t)}  slot ${cmp.slot}`);
  console.log(`  before ${show(cmp.before)}`);
  console.log(`  after  ${show(cmp.after)}`);
  t = process.hrtime.bigint();
  for (let i = 0; i < 20; i++) await engine.compare(fixtures.GLOVES_UPGRADE_PLAIN);
  console.log(`  20 more compares: ${ms(t)} in all`);

  // 4. A weapon in the game's advanced text (Ctrl+Alt+C).
  t = process.hrtime.bigint();
  const bow = await engine.compare(fixtures.BOW_ADVANCED);
  console.log(`\ncompare bow, advanced copy text: ${ms(t)}  slot ${bow.slot}`);
  console.log(`  before ${show(bow.before)}`);
  console.log(`  after  ${show(bow.after)}`);

  // 5. Really equip the gloves and recalculate everything.
  t = process.hrtime.bigint();
  const eq = await engine.equip(fixtures.GLOVES_UPGRADE_PLAIN);
  console.log(`\nequip gloves and recalculate: ${ms(t)}`);
  console.log(`  ${show(eq.stats)}`);

  // 6. Rook's own cut-down fixture: gear only, no passives, no skills.
  t = process.hrtime.bigint();
  const partial = await engine.load(fixtures.POB_XML);
  console.log(`\nload partial build (test/fixtures.js POB_XML; no tree, no skills): ${ms(t)}  main skill ${partial.mainSkill}, ${partial.passives} passives`);
  console.log(`  ${show(partial.stats)}`);
  const pc = await engine.compare(fixtures.GLOVES_UPGRADE_PLAIN);
  console.log(`  gloves swap: Life ${pc.before.Life} -> ${pc.after.Life}, Cold res ${pc.before.ColdResist} -> ${pc.after.ColdResist}, DPS ${pc.before.TotalDPS} -> ${pc.after.TotalDPS}`);

  // 7. A bad item is an error, not a crash.
  try { await engine.compare('this is not an item'); } catch (e) { console.log(`\nbad item text: "${e.message}"`); }

  console.log(`\nmemory at the end: ${rssMb(engine.pid)}`);
  engine.stop();
}

main().catch((e) => { console.error(e); process.exit(1); });
