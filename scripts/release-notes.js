'use strict';
// Prints the README's "What changed in <version>" section, for the release page. Usage: node scripts/release-notes.js 0.41.0
const fs = require('node:fs');
const path = require('node:path');

function notesFor(readme, version) {
  const head = `## What changed in ${version}`;
  const at = readme.split('\n').findIndex((l) => l.trim() === head);
  if (at < 0) return null;
  const lines = readme.split('\n').slice(at + 1);
  const end = lines.findIndex((l) => l.startsWith('## '));
  return (end < 0 ? lines : lines.slice(0, end)).join('\n').trim();
}

if (require.main === module) {
  const version = process.argv[2];
  const notes = notesFor(fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8'), version);
  process.stdout.write(`${notes || `Rook ${version}.`}\n\nThe setup file is not signed with a paid certificate, so Windows may ask before running it: choose "More info", then "Run anyway".\n`);
}

module.exports = { notesFor };
