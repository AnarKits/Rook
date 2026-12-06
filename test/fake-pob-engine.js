'use strict';
// Stands in for LuaJIT running engine/driver.lua, speaking the same JSON lines, so the tests of
// src/main/pob-engine.js need no Path of Building. What it does is steered by words in what it is sent:
//   an item containing HANG is never answered; CRASH exits (once, if FAKE_CRASH_FLAG names a file);
//   a build containing NOTREE has no passives; an item containing NOTITEM is refused.

const fs = require('node:fs');
const readline = require('node:readline');

const say = (obj) => process.stdout.write(`${JSON.stringify(obj)}\n`);
let loads = 0;

if (process.env.FAKE_NEVER_READY === '1') {
  setInterval(() => {}, 1000);
} else {
  process.stderr.write('chatter that is not protocol\n');
  process.stdout.write('not json either\n');
  say({ ready: true, startSeconds: 0.01, version: 'fake', treeVersion: '0_0' });
  readline.createInterface({ input: process.stdin }).on('line', (line) => {
    const msg = JSON.parse(line);
    if (msg.cmd === 'quit') { say({ id: msg.id, ok: true }); process.exit(0); }
    if (msg.cmd === 'load') {
      loads += 1;
      const bare = msg.xml.includes('NOTREE');
      say({ id: msg.id, ok: true, passives: bare ? 0 : 40, skillGroups: bare ? 0 : 2, mainSkill: bare ? 'Punch' : 'Lightning Arrow', worn: (msg.worn || []).length });
      return;
    }
    if (msg.cmd === 'compare') {
      if (msg.item.includes('HANG')) return;
      if (msg.item.includes('CRASH')) {
        const flag = process.env.FAKE_CRASH_FLAG;
        if (!flag || !fs.existsSync(flag)) {
          if (flag) fs.writeFileSync(flag, 'crashed once');
          process.stderr.write('PANIC: unprotected error\n');
          process.exit(3);
        }
      }
      if (msg.item.includes('NOTITEM')) { say({ id: msg.id, ok: false, error: 'Path of Building could not read that item (unknown base type)' }); return; }
      say({ id: msg.id, ok: true, slot: msg.slot, mainSkill: 'Lightning Arrow', loads, pid: process.pid, before: { CombinedDPS: 1000, TotalEHP: 2000 }, after: { CombinedDPS: 1090, TotalEHP: 1920 } });
      return;
    }
    say({ id: msg.id, ok: false, error: `unknown command ${msg.cmd}` });
  });
}
