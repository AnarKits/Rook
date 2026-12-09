'use strict';
// Makes Rook's price file from the game's public Currency Exchange feed. Run by .github/workflows/prices.yml
// on GitHub's machines, never by a player's copy of Rook. Usage: node scripts/make-prices.js <file to write> [hours]
const fs = require('node:fs');
const { makeFile } = require('../src/core/price-feed');

const FEED = 'https://web.poecdn.com/api/currency-exchange/poe2';
const HOUR = 3600;
const AGENT = 'rook-overlay-prices/1 (+https://github.com/AnarKits/Rook)';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function readHours(want, now) {
  const hours = [];
  // The feed has no data for the hour still running, so the last whole hour is the newest there is.
  let id = Math.floor(now / 1000 / HOUR) * HOUR - want * HOUR;
  for (let i = 0; i < want; i += 1) {
    const response = await fetch(`${FEED}/${id}`, { headers: { 'User-Agent': AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(60000) });
    // Asked to slow down, or refused: stop there and use what has been read. Never press on.
    if (!response.ok) { console.error(`Hour ${id}: the feed answered ${response.status}. Stopping.`); break; }
    const hour = await response.json();
    if (!hour || !Array.isArray(hour.markets)) break;
    if (hour.markets.length) hours.push(hour);
    if (typeof hour.next_change_id !== 'number' || hour.next_change_id <= id) break; // the end of what is published
    id = hour.next_change_id;
    await wait(2000);
  }
  return hours;
}

async function main() {
  const out = process.argv[2];
  const want = Math.min(24, Math.max(1, Number(process.argv[3]) || 12));
  if (!out) throw new Error('Say which file to write.');
  const now = Date.now();
  const hours = await readHours(want, now);
  const file = makeFile(hours, now);
  if (!Object.keys(file.leagues).length) throw new Error('Nothing could be read from the feed: the old file is left as it is.');
  fs.writeFileSync(out, `${JSON.stringify(file, null, 1)}\n`);
  console.log(`Wrote ${out}: ${hours.length} hours, leagues ${Object.keys(file.leagues).join(', ')}.`);
}

if (require.main === module) main().catch((err) => { console.error(err.message); process.exit(1); });
