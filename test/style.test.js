'use strict';

// The style sheet has no build step and nothing checks it, so a lost brace goes unseen: the rule it was lost
// from swallows every rule after it (0.35.0 to 0.37.0 shipped that way). This counts them.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

for (const name of ['overlay.css', 'preview.css']) {
  test(`${name}: every rule is closed, and none sits inside another by accident`, () => {
    const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'css', name), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '))
      .replace(/"[^"\n]*"|'[^'\n]*'/g, (s) => ' '.repeat(s.length));
    const lines = css.split('\n');
    const open = []; // the line each open block began on, and whether it is an @-rule (which may hold rules)
    lines.forEach((line, i) => {
      for (const ch of line) {
        if (ch === '{') {
          const start = lines.slice(Math.max(0, i - 8), i + 1).join('\n');
          const head = start.slice(Math.max(start.lastIndexOf('}'), start.lastIndexOf(';')) + 1);
          const at = /^\s*@/.test(head);
          const parent = open[open.length - 1];
          assert.ok(!parent || parent.at, `line ${i + 1}: a rule opens inside the rule from line ${parent && parent.line} (a missing "}"?)`);
          open.push({ line: i + 1, at });
        } else if (ch === '}') {
          assert.ok(open.length, `line ${i + 1}: a "}" with nothing to close`);
          open.pop();
        }
      }
    });
    assert.deepStrictEqual(open.map((o) => o.line), [], 'rules left open');
  });
}
