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
  const leagues = await (await fetch('https://poe.ninja/poe2/api/economy/leagues', { headers: { 'User-Agent': AGENT } })).json();
  console.log('LEAGUES', JSON.stringify(leagues));
  const league = leagues[0].id;
  for (const type of ['Currency', 'Fragments', 'Abyss', 'UncutGems', 'LineageSupportGems', 'Essences', 'SoulCores', 'Idols', 'Runes', 'Ritual', 'Expedition', 'Delirium', 'Breach', 'Verisium']) {
    await wait(1500);
    const r = await fetch(`https://poe.ninja/poe2/api/economy/exchange/current/overview?league=${encodeURIComponent(league)}&type=${type}`, { headers: { 'User-Agent': AGENT, Accept: 'application/json' } });
    if (!r.ok) { console.log('TYPE', type, r.status); continue; }
    const b = await r.json();
    const items = (b.core && b.core.items) || [];
    const top = Object.keys(b).join(',');
    const named = new Set((b.items || items).map((i) => i.id));
    console.log('TYPE', type, 'keys', top, 'lines', (b.lines || []).length, 'core.items', items.length, 'items', (b.items || []).length, 'linesNamed', (b.lines || []).filter((l) => named.has(l.id)).length, 'bytes', JSON.stringify(b).length, 'etag', r.headers.get('etag'));
    console.log('  sample items', JSON.stringify((b.items || items).slice(0, 4).map((i) => ({ id: i.id, name: i.name, category: i.category }))));
    console.log('  sample lines', JSON.stringify((b.lines || []).slice(0, 3).map((l) => ({ id: l.id, primaryValue: l.primaryValue, volumePrimaryValue: l.volumePrimaryValue }))));
    console.log('  rates', JSON.stringify(b.core && b.core.rates), b.core && b.core.primary);
  }
})().catch((e) => { console.log('failed:', e.message); });
