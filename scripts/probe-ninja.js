'use strict';
// One-off: what poe.ninja's documented economy endpoints answer to GitHub's machines, and in what shape.
const AGENT = 'rook-overlay-prices/1 (+https://github.com/AnarKits/Rook; contact: https://github.com/AnarKits/Rook/issues)';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const trim = (v, depth = 0) => {
  if (Array.isArray(v)) return v.slice(0, depth ? 2 : 3).map((x) => trim(x, depth + 1)).concat(v.length > 3 ? [`… ${v.length} in all`] : []);
  if (v && typeof v === 'object') { const e = Object.entries(v); return Object.fromEntries(e.slice(0, 14).map(([k, x]) => [k, trim(x, depth + 1)]).concat(e.length > 14 ? [['…', `${e.length} keys`]] : [])); }
  return typeof v === 'string' ? v.slice(0, 120) : v;
};
async function get(url) {
  const r = await fetch(url, { headers: { 'User-Agent': AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
  console.log(`\n${url}\n-> ${r.status} ${r.headers.get('content-type')} cache-control=${r.headers.get('cache-control')}`);
  if (!r.ok) { console.log((await r.text()).slice(0, 300)); return null; }
  const body = await r.json();
  console.log(JSON.stringify(trim(body), null, 1).slice(0, 6000));
  return body;
}
(async () => {
  const leagues = await get('https://poe.ninja/poe2/api/economy/leagues');
  if (!leagues) return;
  const league = Array.isArray(leagues) && leagues[0] && (leagues[0].id || leagues[0].name);
  await wait(2000);
  const cur = await get(`https://poe.ninja/poe2/api/economy/exchange/current/overview?league=${encodeURIComponent(league)}&type=Currency`);
  if (cur && cur.core) console.log('core.rates:', JSON.stringify(cur.core.rates), 'primary:', cur.core.primary, 'secondary:', cur.core.secondary);
  if (cur && cur.lines) for (const id of ['chaos', 'divine', 'exalted', 'regal']) console.log(id, JSON.stringify((cur.lines.find((l) => l.id === id) || null)));
  await wait(2000);
  await get(`https://poe.ninja/poe2/api/economy/stash/current/item/overview?league=${encodeURIComponent(league)}&type=UniqueAccessories`);
})().catch((e) => { console.log('failed:', e.message); });
