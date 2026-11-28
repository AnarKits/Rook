'use strict';

/**
 * Talks to the official Path of Exile 2 trade site, the same endpoints the
 * trade website itself uses:
 *
 *   POST /api/trade2/search/poe2/{league}   -> { id, total, result: [ids] }
 *   GET  /api/trade2/fetch/{ids}?query={id} -> { result: [listing] }   (10 ids at most)
 *   GET  /api/trade2/data/leagues           -> { result: [{ id, realm, text }] }
 *   GET  /api/trade2/data/stats             -> { result: [{ id, entries }] }
 *
 * Every request goes through the rate limiter, and every response's limit
 * headers are fed back into it. Nothing here runs on a timer: a search only
 * happens when the player asks for one.
 *
 * Links to the trade website carry the search itself: the last part of
 *   https://www.pathofexile.com/trade2/search/poe2/{league}/{packed search}
 * is the search as JSON, gzipped, in base64 with - and _ (see packQuery).
 * That is how the site writes its own links, so a link can be made for any
 * search, including one that pins down a single listing, without asking the
 * site for anything.
 */

const zlib = require('zlib');
const { stripMarkup, parseModLine } = require('./text');
const { emptyItem, finalizeItem } = require('./item-parser');

const HOST = 'https://www.pathofexile.com';
const FETCH_CHUNK = 10;

class TradeError extends Error {
  constructor(message, info = {}) {
    super(message);
    this.name = 'TradeError';
    this.status = info.status || null;
    this.retryAfter = info.retryAfter || null;
    /** 'complex': the site will not run this search as asked. 'rate': it wants a pause. */
    this.code = info.code || null;
  }
}

/** The site's wording when a search asks for more than the account may. */
const TOO_COMPLEX = /too complex|reduce the amount of filters/i;

const CLASS_BY_CATEGORY = {
  'armour.helmet': 'Helmets',
  'armour.chest': 'Body Armours',
  'armour.gloves': 'Gloves',
  'armour.boots': 'Boots',
  'armour.shield': 'Shields',
  'armour.buckler': 'Bucklers',
  'armour.focus': 'Foci',
  'armour.quiver': 'Quivers',
  'accessory.amulet': 'Amulets',
  'accessory.ring': 'Rings',
  'accessory.belt': 'Belts',
  'weapon.bow': 'Bows',
  'weapon.crossbow': 'Crossbows',
  'weapon.warstaff': 'Quarterstaves',
  'weapon.twomace': 'Two Hand Maces',
  'weapon.twosword': 'Two Hand Swords',
  'weapon.twoaxe': 'Two Hand Axes',
  'weapon.onemace': 'One Hand Maces',
  'weapon.onesword': 'One Hand Swords',
  'weapon.oneaxe': 'One Hand Axes',
  'weapon.spear': 'Spears',
  'weapon.flail': 'Flails',
  'weapon.dagger': 'Daggers',
  'weapon.claw': 'Claws',
  'weapon.talisman': 'Talismans',
  'weapon.wand': 'Wands',
  'weapon.staff': 'Staves',
  'weapon.sceptre': 'Sceptres',
  'jewel': 'Jewels',
};

/** A search, packed the way the trade site packs it into a link. */
function packQuery(query) {
  return zlib
    .gzipSync(Buffer.from(JSON.stringify(query), 'utf8'), { level: 9 })
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

/** The search inside a trade site link, or null if that is not what it is. */
function unpackQuery(packed) {
  try {
    const bytes = Buffer.from(String(packed).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    return JSON.parse(zlib.gunzipSync(bytes).toString('utf8'));
  } catch (_) {
    return null;
  }
}

/**
 * A search that finds one listing again: the seller's account, the item
 * type, the exact price, and a few of the item's own stats. It has no
 * weighted group, so the trade site runs it for anyone, signed in or not.
 *
 * @param {object} listing a normalised listing
 * @param {string} category trade category id
 * @param {Array<{id: string, min: number}>} [pins] stats the item is known to have
 * @returns {object|null} null when the listing does not say who is selling
 */
function exactQuery(listing, category, pins = []) {
  if (!listing || !listing.seller) return null;
  const trade = { account: { input: listing.seller } };
  if (listing.price && Number.isFinite(listing.price.amount)) {
    trade.price = { min: listing.price.amount, max: listing.price.amount, option: listing.price.currency };
  }
  const query = {
    status: { option: 'any' },
    stats: [{ type: 'and', filters: pins.slice(0, 4).map((p) => ({ id: p.id, value: { min: p.min }, disabled: false })), disabled: false }],
    filters: { trade_filters: { filters: trade } },
  };
  if (category) query.filters.type_filters = { filters: { category: { option: category } } };
  return query;
}

function modText(entry) {
  if (typeof entry === 'string') return entry;
  if (entry && typeof entry.description === 'string') return entry.description;
  return '';
}

function richValue(lines, name) {
  if (!Array.isArray(lines)) return null;
  const line = lines.find((l) => stripMarkup(l.name || '') === name);
  if (!line || !Array.isArray(line.values) || !line.values.length) return null;
  const n = Number(String(line.values[0][0]).replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : null;
}

/** Convert the item part of a trade listing into the app's item shape. */
function tradeItemToItem(apiItem, category) {
  const item = emptyItem('trade');
  item.itemClass = CLASS_BY_CATEGORY[category] || null;
  item.rarity = apiItem.rarity || null;
  item.name = apiItem.name || apiItem.typeLine || apiItem.baseType || null;
  item.baseType = apiItem.baseType || apiItem.typeLine || null;
  item.itemLevel = Number.isFinite(apiItem.ilvl) ? apiItem.ilvl : null;
  if (apiItem.corrupted) item.flags.corrupted = true;
  if (apiItem.duplicated) item.flags.mirrored = true;
  if (apiItem.identified === false) item.flags.unidentified = true;

  const level = richValue(apiItem.requirements, 'Level');
  if (level !== null) item.requirements.level = level;
  const quality = richValue(apiItem.properties, 'Quality');
  if (quality !== null) item.quality = quality;
  if (Array.isArray(apiItem.sockets)) item.sockets = apiItem.sockets.length;

  const ext = apiItem.extended || {};
  item.defences.armour = ext.ar || 0;
  item.defences.evasion = ext.ev || 0;
  item.defences.energyShield = ext.es || 0;
  item.weapon.pdps = ext.pdps || 0;
  item.weapon.edps = ext.edps || 0;
  item.weapon.dps = ext.dps || 0;

  // extended.hashes.explicit[i] = [statId, [index into extended.mods.explicit]]
  // extended.mods.explicit[n].tier is "P2" (prefix, tier 2) or "S3" (suffix, tier 3)
  const hashes = (ext.hashes && ext.hashes.explicit) || [];
  const modInfo = (ext.mods && ext.mods.explicit) || [];

  const addGroup = (entry, kind, extra = {}, index = null) => {
    const text = modText(entry);
    if (!text) return;
    const group = { kind, affix: null, name: null, tier: null, tags: [], lines: [], ...extra };
    if (index !== null && hashes[index] && Array.isArray(hashes[index][1]) && hashes[index][1].length) {
      const info = modInfo[hashes[index][1][0]];
      const m = info && typeof info.tier === 'string' ? info.tier.match(/^([PS])(\d+)$/) : null;
      if (m) {
        group.affix = m[1] === 'P' ? 'prefix' : 'suffix';
        group.tier = Number(m[2]);
        group.name = info.name || null;
      }
    }
    for (const line of text.split('\n')) {
      const parsed = parseModLine(line);
      if (parsed.key) group.lines.push(parsed);
    }
    if (group.lines.length) item.mods.push(group);
  };

  (apiItem.enchantMods || []).forEach((m) => addGroup(m, 'enchant'));
  (apiItem.runeMods || []).forEach((m) => addGroup(m, 'rune'));
  (apiItem.implicitMods || []).forEach((m) => addGroup(m, 'implicit'));
  (apiItem.explicitMods || []).forEach((m, i) => addGroup(m, 'explicit', {}, i));
  (apiItem.fracturedMods || []).forEach((m) => addGroup(m, 'explicit', { fractured: true }));
  (apiItem.desecratedMods || []).forEach((m) => addGroup(m, 'explicit', { desecrated: true }));
  (apiItem.craftedMods || []).forEach((m) => addGroup(m, 'explicit', { crafted: true }));

  const out = finalizeItem(item);
  // finalizeItem derives DPS from weapon properties; listings give it directly.
  out.weapon.pdps = ext.pdps || 0;
  out.weapon.edps = ext.edps || 0;
  out.weapon.dps = ext.dps || 0;
  return out;
}

function normaliseListing(result, category) {
  if (!result || !result.item || !result.listing) return null;
  const l = result.listing;
  const account = l.account || {};
  return {
    id: result.id,
    price: l.price && Number.isFinite(l.price.amount) ? { amount: l.price.amount, currency: l.price.currency } : null,
    seller: account.name || null,
    online: Boolean(account.online),
    instantBuyout: l.fee !== undefined && l.fee !== null,
    // The message to paste into chat for an In Person trade, as the site words it.
    whisper: typeof l.whisper === 'string' && l.whisper ? l.whisper : null,
    indexed: l.indexed || null,
    item: tradeItemToItem(result.item, category),
  };
}

class TradeClient {
  /**
   * @param {object} deps
   * @param {(url: string, init?: object) => Promise<{status: number, headers: {get: (name: string) => (string|null)}, json: () => Promise<any>}>} deps.fetch
   * @param {import('./rate-limiter').RateLimiter} deps.limiter
   * @param {string} [deps.realm]
   */
  constructor({ fetch, limiter, realm = 'poe2' }) {
    if (typeof fetch !== 'function') throw new TypeError('TradeClient needs a fetch function.');
    this.fetch = fetch;
    this.limiter = limiter;
    this.realm = realm;
  }

  async _json(policy, url, init) {
    await this.limiter.acquire(policy);
    let response;
    try {
      response = await this.fetch(url, init);
    } catch (err) {
      throw new TradeError('Could not reach the trade site. Check your connection and try again.');
    }
    this.limiter.update(policy, (name) => response.headers.get(name));

    if (response.status === 429) {
      const retryAfter = Number(response.headers.get('retry-after')) || 60;
      this.limiter.penalize(policy, retryAfter);
      throw new TradeError(`The trade site asked for a pause. Try again in ${retryAfter} seconds.`, { status: 429, retryAfter, code: 'rate' });
    }

    let data = null;
    try {
      data = await response.json();
    } catch (_) {
      data = null;
    }
    if (data && data.error) {
      const message = String(data.error.message || 'unknown reason');
      throw new TradeError(`The trade site refused the search: ${message}`, {
        status: response.status,
        code: TOO_COMPLEX.test(message) ? 'complex' : null,
      });
    }
    if (response.status < 200 || response.status >= 300 || data === null) {
      throw new TradeError(`The trade site answered with an error (HTTP ${response.status}). Try again in a minute.`, { status: response.status });
    }
    return data;
  }

  searchEndpoint(league) {
    return `${HOST}/api/trade2/search/${this.realm}/${encodeURIComponent(league)}`;
  }

  /**
   * The trade site page for a search. The id the site returns is already in
   * the form its links use, so it goes into the link untouched.
   */
  browserUrl(league, queryId) {
    const id = /^[A-Za-z0-9_=-]+$/.test(String(queryId)) ? queryId : encodeURIComponent(queryId);
    return `${HOST}/trade2/search/${this.realm}/${encodeURIComponent(league)}/${id}`;
  }

  /**
   * A link that makes the trade site run a search itself, in a browser.
   * Nothing is sent by Rook for this. Takes the whole request ({ query, sort })
   * or just its query part.
   */
  queryUrl(league, body) {
    return this.browserUrl(league, packQuery(body && body.query ? body.query : body));
  }

  async leagues() {
    const data = await this._json('data', `${HOST}/api/trade2/data/leagues`, { method: 'GET', headers: { Accept: 'application/json' } });
    return (data.result || []).filter((l) => l.realm === this.realm).map((l) => ({ id: l.id, text: l.text || l.id }));
  }

  async stats() {
    return this._json('data', `${HOST}/api/trade2/data/stats`, { method: 'GET', headers: { Accept: 'application/json' } });
  }

  async search(league, body) {
    const data = await this._json('search', this.searchEndpoint(league), {
      method: 'POST',
      headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { id: data.id, total: data.total || 0, result: Array.isArray(data.result) ? data.result : [] };
  }

  /**
   * @param {string[]} ids
   * @param {string} queryId
   * @param {string} category
   * @param {(batch: object[]) => (void|boolean)} [onListings] called after each request with the new listings; return false to stop early
   */
  async fetchListings(ids, queryId, category, onListings) {
    const listings = [];
    for (let i = 0; i < ids.length; i += FETCH_CHUNK) {
      const chunk = ids.slice(i, i + FETCH_CHUNK);
      const url = `${HOST}/api/trade2/fetch/${chunk.map(encodeURIComponent).join(',')}?query=${encodeURIComponent(queryId)}`;
      const data = await this._json('fetch', url, { method: 'GET', headers: { Accept: 'application/json' } });
      const batch = [];
      for (const result of data.result || []) {
        const listing = normaliseListing(result, category);
        if (listing) {
          listing.queryId = queryId; // the search it came from, needed to ask for it again
          batch.push(listing);
        }
      }
      listings.push(...batch);
      if (onListings && onListings(batch) === false) break;
    }
    return listings;
  }

  /**
   * Travel to Hideout for one Instant Buyout listing: the request the trade
   * site's own button sends, for the signed-in account, once per press.
   *
   * The site gives each listing a short-lived travel token (minutes), and only
   * to a signed-in account, so the listing is asked for again first. The game
   * client then moves the character; Rook sends nothing to the game.
   *
   * @param {{id: string, queryId?: string}} listing
   */
  async travel(listing) {
    const query = listing.queryId ? `?query=${encodeURIComponent(listing.queryId)}` : '';
    const data = await this._json('fetch', `${HOST}/api/trade2/fetch/${encodeURIComponent(listing.id)}${query}`, { method: 'GET', headers: { Accept: 'application/json' } });
    const fresh = (data.result || []).find((r) => r && r.id === listing.id);
    if (!fresh || !fresh.listing) throw new TradeError('That listing is gone from the trade site: it has probably been sold. Search again.', { code: 'gone' });
    const token = fresh.listing.hideout_token;
    if (!token) {
      throw new TradeError(
        fresh.listing.whisper
          ? 'This seller trades In Person: copy the whisper instead.'
          : 'The trade site did not offer a trip to this seller. It only does for a signed-in account: check that Rook is signed in.',
        { code: 'notoken' },
      );
    }

    await this.limiter.acquire('whisper');
    let response;
    try {
      response = await this.fetch(`${HOST}/api/trade2/whisper`, {
        method: 'POST',
        headers: { 'Accept': 'application/json', 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ token }),
      });
    } catch (err) {
      throw new TradeError('Could not reach the trade site. Check your connection and try again.');
    }
    this.limiter.update('whisper', (name) => response.headers.get(name));
    if (response.status === 429) {
      const retryAfter = Number(response.headers.get('retry-after')) || 60;
      this.limiter.penalize('whisper', retryAfter);
      throw new TradeError(`The trade site asked for a pause. Try again in ${retryAfter} seconds.`, { status: 429, retryAfter, code: 'rate' });
    }
    let body = null;
    try {
      body = await response.json();
    } catch (_) {
      body = null;
    }
    if (body && body.error) throw new TradeError(`The trade site would not take you there: ${String(body.error.message || 'no reason given')}`, { status: response.status });
    if (response.status === 401 || response.status === 403) throw new TradeError('The trade site wants you signed in for this. Sign in again from the Gear checker.', { status: response.status, code: 'signin' });
    if (response.status < 200 || response.status >= 300) throw new TradeError(`The trade site answered with an error (HTTP ${response.status}). Try again in a minute.`, { status: response.status });
    return true;
  }

  /**
   * One search plus the fetches for its first results.
   * @returns {Promise<{queryId: string, total: number, url: string, listings: object[]}>}
   */
  async scout({ league, body, category, take = 20, onListings }) {
    const found = await this.search(league, body);
    const ids = found.result.slice(0, take);
    const listings = ids.length ? await this.fetchListings(ids, found.id, category, onListings) : [];
    return { queryId: found.id, total: found.total, url: this.browserUrl(league, found.id), listings };
  }
}

module.exports = { TradeClient, TradeError, tradeItemToItem, normaliseListing, packQuery, unpackQuery, exactQuery, CLASS_BY_CATEGORY, HOST, TOO_COMPLEX };
