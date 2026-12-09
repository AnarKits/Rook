'use strict';
// Makes Rook's price file from poe.ninja's documented economy API. Run by .github/workflows/prices.yml on
// GitHub's machines, never by a player's copy of Rook: poe.ninja asks that desktop apps go through their own
// middleman, name themselves with a contact, and keep the volume reasonable (its data for Path of Exile 2
// moves about hourly). Usage: node scripts/make-prices.js <file to write>
const fs = require('node:fs');
const { makeFile, TYPES } = require('../src/core/price-feed');

const API = 'https://poe.ninja/poe2/api/economy';
const AGENT = 'rook-overlay-prices/2 (+https://github.com/AnarKits/Rook; contact: https://github.com/AnarKits/Rook/issues)';
const MAX_LEAGUES = 6;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function get(url) {
  const response = await fetch(url, { headers: { 'User-Agent': AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw Object.assign(new Error(`${url} answered ${response.status}`), { status: response.status });
  return response.json();
}

async function main() {
  const out = process.argv[2];
  if (!out) throw new Error('Say which file to write.');
  const listed = await get(`${API}/leagues`);
  const leagues = (Array.isArray(listed) ? listed : []).filter((l) => l && typeof l.id === 'string' && l.id).slice(0, MAX_LEAGUES);
  if (!leagues.length) throw new Error('poe.ninja listed no leagues: the old file is left as it is.');
  const read = [];
  for (const league of leagues) {
    const overviews = [];
    for (const type of TYPES) {
      await wait(1500);
      try {
        overviews.push(await get(`${API}/exchange/current/overview?league=${encodeURIComponent(league.id)}&type=${type}`));
      } catch (err) {
        console.error(err.message);
        // Refused or told to slow down: stop asking altogether rather than press on.
        if (err.status === 403 || err.status === 429) throw new Error('poe.ninja refused: stopping, and the old file is left as it is.');
      }
    }
    read.push({ id: league.id, name: league.name, overviews });
  }
  const file = makeFile(read, Date.now());
  const names = Object.keys(file.leagues);
  if (!names.length) throw new Error('Nothing could be read: the old file is left as it is.');
  fs.writeFileSync(out, `${JSON.stringify(file)}\n`);
  console.log(`Wrote ${out}: ${names.map((n) => `${n} (${Object.keys(file.leagues[n].prices).length} prices, ${file.leagues[n].thin.length} rough)`).join(', ')}.`);
}

if (require.main === module) main().catch((err) => { console.error(err.message); process.exit(1); });
