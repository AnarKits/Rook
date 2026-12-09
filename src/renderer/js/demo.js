'use strict';

/**
 * Stand-in for the app when the interface is opened as a plain web page (the
 * preview). It answers the same commands from recorded sample data, so the
 * crow and every window can be looked at without the game.
 *
 * The real app never loads this file.
 */
(function () {
  if (window.rook) return;
  const fx = window.rookDemoFixtures;
  if (!fx) return;

  const clone = (v) => JSON.parse(JSON.stringify(v));

  // The sample data was recorded at a fixed moment; slide its timestamps so
  // "imported 3 minutes ago" reads sensibly whenever the preview is opened.
  (function rebase(node, shift) {
    if (!node || typeof node !== 'object') return;
    for (const [key, value] of Object.entries(node)) {
      if ((key === 'importedAt' || key === 'at') && typeof value === 'number' && value > 1e11) node[key] = value + shift;
      else if (key === 'indexed' && typeof value === 'string') node[key] = new Date(Date.parse(value) + shift).toISOString();
      else rebase(value, shift);
    }
  })(fx, Date.now() - (fx.recordedAt || Date.now()));

  const listeners = [];
  const emit = (event) => listeners.slice().forEach((fn) => fn(event));

  // Size on screen, as the app does it with the window's zoom: here the whole page is zoomed.
  function applyZoom() {
    const h = window.screen && window.screen.height ? window.screen.height : 1080;
    const auto = h >= 2000 ? 1.5 : h >= 1400 ? 1.15 : 1;
    const chosen = state && state.settings ? state.settings.uiScale : 'auto';
    const zoom = chosen === 'auto' || !Number.isFinite(chosen) ? auto : chosen;
    document.documentElement.style.zoom = zoom === 1 ? '' : String(zoom);
    emit({ type: 'display', autoScale: auto, zoom, width: window.screen ? window.screen.width : 1920, height: h });
  }
  setTimeout(() => applyZoom(), 0);
  let state = clone(fx.scenes.build);
  if (window.innerWidth < 640) {
    // On a phone, keep Rook small and down in the corner.
    state.settings.crowSize = 'small';
    state.settings.perch = { x: 0.86, y: 0.9 };
  }
  // The preview starts in town: Rook answers at once and holds nothing back.
  state.where = 'town';
  // A stand-in donation link, so it can be seen working.
  state.support = { donateUrl: 'https://example.invalid/', donateLabel: 'Support Rook' };
  let coachStage = 0;
  let lastPoint = null;

  let counter = 0; // makes each pretend copy, area and search a different one
  let waiting = []; // notices held back until the character is in town

  // The preview has no session behind it. When a price changes or a search comes back, the recorded crafting
  // sums are redone here the way src/core/craft-cost.js and the session do them, wording included.
  const sayAmount = (amount) => {
    const n = Number(amount);
    if (!Number.isFinite(n) || n <= 0) return 'nothing';
    if (n < 1) return 'less than 1 Exalted Orb';
    const round = n < 10 ? Math.round(n * 2) / 2 : n < 100 ? Math.round(n) : Math.round(n / 10) * 10;
    return `about ${round} Exalted Orb${round === 1 ? '' : 's'}`;
  };
  function recost() {
    const c = state.coach && state.coach.cost;
    if (!c) return;
    const own = state.settings.orbPrices || {};
    const each = { 'Exalted Orb': 1 };
    for (const orb of c.prices.list) {
      const mine = Number(orb.rate ? state.settings.rates[orb.rate] : own[orb.name]);
      orb.yours = mine > 0;
      orb.each = orb.yours ? mine : orb.shipped;
      each[orb.name] = orb.each;
    }
    c.prices.yours = c.prices.list.filter((orb) => orb.yours).length;
    c.prices.allYours = c.prices.list.length > 0 && c.prices.yours === c.prices.list.length;
    c.prices.stale = Boolean(c.prices.old || c.prices.otherLeague) && !c.prices.allYours;
    const sum = (part) => {
      let total = 0;
      part.unpriced = [];
      for (const orb of part.orbs) {
        orb.each = each[orb.name] || null;
        if (orb.each) total += orb.each * orb.count;
        else if (!part.unpriced.includes(orb.name)) part.unpriced.push(orb.name);
      }
      part.total = total > 0 ? Math.max(Math.round(total * 1000) / 1000, 0.001) : 0;
    };
    if (c.spent) {
      sum(c.spent);
      c.spent.say = c.spent.say.replace(/^Spent so far: (at least )?[^(]*\(/, (all, least) => `Spent so far: ${least || ''}${sayAmount(c.spent.total)} (`);
    }
    if (c.finish) {
      sum(c.finish);
      const gap = c.finish.unpriced.length ? `, not counting ${c.finish.unpriced.join(' or ')}, which Rook has no price for` : '';
      c.finish.say = `Filling every empty Modifier costs ${sayAmount(c.finish.total)}${c.spent ? ' more' : ''}${gap}.`;
    }
    if (c.next) {
      c.next.each = each[c.next.name] || null;
      c.next.say = c.next.each ? `The next orb costs ${sayAmount(c.next.each)}.` : `Rook has no price for ${c.next.name}.`;
    }
    const m = state.coach.market;
    if (!m) return;
    const fill = c.finish && !c.finish.unpriced.length && c.finish.total > 0 ? c.finish : null;
    const nextInFill = Boolean(fill && c.next && fill.orbs.some((orb) => orb.name === c.next.name));
    const ahead = fill && (nextInFill || !c.next || !c.next.each) ? { total: fill.total, kind: 'fill' } : c.next && c.next.each ? { total: c.next.each, kind: 'next' } : null;
    const result = state.trade.results[m.slot];
    if (!ahead || !result || !Array.isArray(result.points) || !result.at) return;
    const better = result.points.filter((d) => d.upgrade);
    const priced = better.filter((d) => Number.isFinite(d.cost)).sort((a, b) => a.cost - b.cost);
    Object.assign(m, { at: result.at, ahead: ahead.total, price: null, priceText: null, verdict: null, headline: 'Craft or buy?' });
    if (result.error || (result.partial && !better.length)) {
      Object.assign(m, { at: null, state: 'none', say: `Rook’s last search for your ${m.label} did not finish, so he cannot say whether buying is cheaper.` });
    } else if (!better.length) {
      Object.assign(m, { state: 'nothing', verdict: 'craft', headline: 'Rook found nothing better for sale.', say: `Rook’s last search found nothing better than your ${m.label}, so crafting is the way to try.` });
    } else if (!priced.length) {
      Object.assign(m, { state: 'unpriced', say: `Upgrades for your ${m.label} are listed, but priced in a currency you have set no rate for. Set it under Exchange rates in the Gear checker.` });
    } else {
      const cheapest = priced[0];
      const buy = cheapest.cost <= ahead.total;
      Object.assign(m, {
        state: 'found',
        price: cheapest.cost,
        priceText: cheapest.priceText,
        verdict: buy ? 'buy' : 'craft',
        headline: buy ? 'Buying is cheaper.' : 'Crafting is cheaper.',
        say: buy
          ? `An upgrade for your ${m.label} is listed from ${cheapest.priceText}. ${ahead.kind === 'fill' ? `Filling this one costs ${sayAmount(ahead.total)}, and what it rolls is chance.` : `The next orb alone costs ${sayAmount(ahead.total)}.`}`
          : `The cheapest upgrade for your ${m.label} Rook found costs ${cheapest.priceText}. ${ahead.kind === 'fill' ? 'Filling this one' : 'The next orb'} costs ${sayAmount(ahead.total)}, though what it rolls is chance.`,
      });
    }
  }

  const pushState = () => {
    recost();
    emit({ type: 'state', state: clone(state) });
  };
  // He flies to an item only if asked to (Settings); otherwise he says it from his perch.
  // A notice (a "!" on him) waits for town, one for each visit, as in the app.
  const say = (actions, cursor) => {
    const flying = state.settings.pointAt === 'fly';
    let list = clone(actions || []).map((a) => ({ ...a, fly: flying && (a.category === 'upgrade' || a.category === 'craft') }));
    if (state.where === 'field') {
      waiting.push(...list.filter((a) => a.kind === 'act'));
      list = list.filter((a) => a.kind !== 'act');
    }
    if (list.length) emit({ type: 'crow', actions: list, cursor: cursor || null });
  };

  const cannot = () => {
    emit({ type: 'notice', text: 'That works in the app, not in this preview.', tone: 'ok' });
    return null;
  };
  const sayCoach = (actions) => say(actions, lastPoint || { x: window.innerWidth * 0.4, y: window.innerHeight * 0.5 });

  const mode = () => (state.trade.auth && state.trade.auth.signedIn ? 'weighted' : 'plain');

  const itemName = (item) => (item.name && item.name !== item.baseType ? `${item.name}, ${item.baseType}` : item.baseType || item.name || 'Item');
  const r2 = (n) => Math.round(n * 100) / 100;

  /** Best buys for the budget, worked out with the app's own planner from the sample listings shown. */
  function recomputePlan() {
    const b = state.settings.planBudget || {};
    const amount = Number(b.amount);
    const currency = b.currency || 'exalted';
    state.trade.planBudget = amount > 0 ? { amount, currency } : null;
    const slots = Object.keys(state.trade.results);
    if (!state.trade.planBudget || !slots.length || !window.rookDemoPlan) {
      state.trade.plan = null;
      return;
    }
    const rate = currency === 'exalted' ? 1 : Number(state.settings.rates[currency]);
    if (!(rate > 0)) {
      state.trade.plan = { budget: state.trade.planBudget, needsRate: currency, picks: [], spent: 0, gain: 0, notes: [] };
      return;
    }
    const inBase = amount * rate;
    const deals = {};
    for (const slot of slots) deals[slot] = state.trade.results[slot].points;
    const plan = window.rookDemoPlan(deals, inBase);
    const label = (slot) => (state.slots.find((s) => s.key === slot) || { label: slot }).label;
    state.trade.plan = {
      budget: state.trade.planBudget,
      inBase: r2(inBase),
      spent: plan.spent,
      left: r2(inBase - plan.spent),
      gain: plan.gain,
      notes: [],
      picks: plan.picks.slice().sort((a, b) => state.slots.findIndex((s) => s.key === a.slot) - state.slots.findIndex((s) => s.key === b.slot)).map(({ slot, deal }) => ({ slot, label: label(slot), id: deal.id, name: itemName(deal.item), rarity: deal.item.rarity, gain: deal.gain, gainPct: deal.gainPct, cost: deal.cost, priceText: deal.priceText })),
    };
  }

  /** The hint under the gear: the biggest find so far, once anything has been searched. */
  function recomputeStart() {
    let best = null;
    for (const s of state.slots) if (s.best && (!best || s.best.gain > best.best.gain)) best = s;
    if (best) state.start = { kind: 'found', slot: best.key, label: best.label, gain: best.best.gain, gainPct: best.best.gainPct, priceText: best.best.priceText };
  }

  // Earlier weights, for Undo.
  let weightHistory = [];
  function rememberWeights() {
    weightHistory.push(clone({ weights: state.weights, weightRows: state.weightRows, links: state.links }));
    if (weightHistory.length > 20) weightHistory.shift();
    state.canUndoWeights = true;
    state.weightsCustom = true;
  }

  /** Keep the list the Stat weights tab draws in step with the weights. */
  function syncWeightRows() {
    for (const row of state.weightRows) row.weight = state.weights[row.key];
    state.weightRows.sort((x, y) => Math.abs(y.weight) - Math.abs(x.weight) || x.label.localeCompare(y.label));
  }

  function applyMarket(slots) {
    const market = fx.market[mode()];
    for (const slot of slots) {
      if (!market.results[slot]) continue;
      state.trade.results[slot] = clone(market.results[slot]);
      const row = state.slots.find((s) => s.key === slot);
      if (row) Object.assign(row, clone(market.slots[slot]));
    }
    // The matrix covers the slots searched so far.
    const done = new Set(Object.keys(state.trade.results));
    const matrix = clone(market.matrix);
    matrix.rows = matrix.rows.filter((r) => done.has(r.slot));
    matrix.bestPerTier = matrix.tiers.map((tier, i) => {
      let best = null;
      for (const r of matrix.rows) {
        const cell = r.cells[i];
        if (cell.dealId && (!best || cell.gain > best.gain)) best = { slot: r.slot, ...cell };
      }
      return best;
    });
    state.trade.matrix = matrix.rows.length ? matrix : null;
    recomputePlan();
    recomputeStart();
  }

  let vendorTerms = null; // the sample build's vendor terms as recorded, before any slot was set aside
  const commands = {
    'state': () => clone(state),
    'settings.set': (patch) => {
      const p = patch || {};
      state.settings = {
        ...state.settings,
        ...p,
        rates: { ...state.settings.rates, ...(p.rates || {}) },
        hotkeys: { ...state.settings.hotkeys, ...(p.hotkeys || {}) },
        perch: { ...state.settings.perch, ...(p.perch || {}) },
        budget: { ...state.settings.budget, ...(p.budget || {}) },
        planBudget: { ...state.settings.planBudget, ...(p.planBudget || {}) },
        show: { ...state.settings.show, ...(p.show || {}) },
        // Kept as the session keeps them: above nothing, to the hundredth, and never past a million.
        orbPrices: Object.fromEntries(Object.entries({ ...(state.settings.orbPrices || {}), ...(p.orbPrices || {}) }).filter(([, v]) => Number(v) > 0).map(([k, v]) => [k, Math.min(1000000, Math.max(0.01, Math.round(Number(v) * 100) / 100))])),
      };
      // A setting a preset governs, changed by hand: whichever preset now matches, or Custom.
      if ('alerts' in p || 'tidy' in p || p.show) {
        const fits = (sets) => sets.alerts === state.settings.alerts && (sets.tidy !== false) === (state.settings.tidy !== false) && Object.entries(sets.show || {}).every(([k, v]) => Boolean(state.settings.show[k]) === v);
        const match = Object.entries(fx.presetSets || {}).find(([, sets]) => fits(sets));
        state.settings.preset = match ? match[0] : 'custom';
      }
      for (const k of Object.keys(state.settings.rates)) {
        const n = Number(state.settings.rates[k]);
        state.settings.rates[k] = Number.isFinite(n) && n > 0 ? n : null;
      }
      const b = state.settings.budget;
      state.trade.budget = Number(b.amount) > 0 ? { amount: Number(b.amount), currency: b.currency } : null;
      state.trade.leagueKnown = !state.trade.leagues.length || state.trade.leagues.some((l) => l.id === state.settings.league);
      if (state.trade.snapshot) state.trade.snapshot.otherLeague = state.trade.snapshot.league !== state.settings.league;
      recomputePlan();
      if ('uiScale' in p) applyZoom();
      pushState();
      return clone(state.settings);
    },
    'hush': () => {
      state.settings.chattiness = 'quiet';
      pushState();
      say([{ type: 'say', category: 'hush', text: state.settings.tone === 'gentle' ? 'I’ll stay quiet.' : 'Fine. Beak shut.', mood: 'neutral', where: 'perch', ttl: 4000, buttons: [] }]);
    },
    'open.craftOfExile': () => {
      emit({ type: 'notice', text: 'Preview: in the app this opens Craft of Exile in your browser.', tone: 'ok' });
      return true;
    },
    'open.pob': () => {
      emit({ type: 'notice', text: 'Preview: in the app this opens Path of Building’s download page in your browser.', tone: 'ok' });
      return true;
    },
    'open.donate': () => {
      emit({ type: 'notice', text: 'Preview: in the app this opens the donation page set in data/support.json.', tone: 'ok' });
      return true;
    },
    'pet': () => null,
    'preset.apply': (id) => {
      const sets = (fx.presetSets || {})[id];
      if (!sets) throw new Error('That preset does not exist.');
      state.settings = { ...state.settings, ...sets, show: { ...state.settings.show, ...(sets.show || {}) }, preset: id };
      pushState();
      return clone(state.settings);
    },
    'notice.dismiss': () => null,
    'guide.importClipboard': () => {
      guideOn = true;
      applyGuide();
      pushState();
      return { pieces: fx.guide.view.total, keys: fx.guide.view.keys.length, weighted: false, warnings: [] };
    },
    'guide.importNext': () => {
      if (!guideOn) throw new Error('Take a guide for now first: the next build is the one you switch to later.');
      // The preview has two builds to show; the app keeps three.
      if (switched) throw new Error('The preview has only two builds to show.');
      planOn = true;
      planPriced = {};
      applyGuide();
      pushState();
      return { pieces: fx.guide.plan.switch.total, keys: fx.guide.plan.switch.pieces.filter((p) => p.key).length, weighted: false, warnings: [], next: true };
    },
    'guide.setFrom': (level) => {
      if (!Number.isFinite(Number(level))) throw new Error('The level must be a number.');
      planFrom = Math.min(100, Math.max(2, Math.round(Number(level))));
      applyGuide();
      pushState();
    },
    'guide.dropNext': () => {
      planOn = false;
      planFrom = null;
      planPriced = {};
      applyGuide();
      pushState();
    },
    'guide.switch': (direction) => {
      if (direction !== 1 && direction !== -1) throw new Error('The direction must be 1 or -1.');
      if (direction === -1) {
        if (!switched) throw new Error('There is no earlier build to go back to.');
        switched = false;
      } else {
        if (!planOn || switched) throw new Error('There is no next build to switch to.');
        switched = true;
      }
      keepChoice = {};
      planPriced = {};
      applyGuide();
      pushState();
    },
    'guide.price': (slot) => {
      planPriced[slot] = true;
      applyGuide();
      pushState();
    },
    'guide.forget': () => {
      guideOn = false;
      planOn = false;
      switched = false;
      planFrom = null;
      planPriced = {};
      keepChoice = {};
      applyGuide();
      pushState();
    },
    'guide.useWeights': () => { throw new Error('In the app, this sets your stat weights from the guide’s finished build. The preview keeps its sample weights.'); },
    // The vendor search. In the app the text goes on the clipboard; here the browser is asked to do the same.
    // What keeps killing you, as recorded for the sample build.
    'killer.set': (kind) => {
      state.killer = { kinds: (state.killer && state.killer.kinds) || [], picked: kind && fx.killer && fx.killer[kind] ? fx.killer[kind] : null };
      pushState();
    },
    'vendor.copy': (p) => {
      const text = p && Number.isInteger(p.which) ? state.vendor.saved[p.which] : state.vendor.text;
      try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(() => {}); } catch (err) { /* the preview may not be allowed to */ }
      return true;
    },
    'vendor.save': (p) => {
      const text = String((p && p.text) || '').trim();
      if (!text) throw new Error('There is nothing to keep.');
      if (text.length > state.vendor.limit) throw new Error(`The game's search box takes ${state.vendor.limit} characters; that is ${text.length}.`);
      const saved = state.vendor.saved.slice();
      if (p && Number.isInteger(p.which) && saved[p.which] !== undefined) saved[p.which] = text;
      else { const at = saved.indexOf(text); if (at >= 0) saved.splice(at, 1); saved.unshift(text); }
      state.vendor.saved = saved.slice(0, state.vendor.maxSaved);
      pushState();
      return true;
    },
    'vendor.forget': (p) => {
      state.vendor.saved.splice(p && Number.isInteger(p.which) ? p.which : -1, 1);
      pushState();
      return true;
    },
    // The player's say on a slot. The app also reads a weapon that takes both hands; the sample build has a bow.
    'slot.use': (p) => {
      const slot = state.slots.find((x) => x.key === String((p && p.slot) || ''));
      if (!slot) throw new Error('Unknown slot.');
      const off = p && p.use === false;
      slot.unused = off ? { reason: 'You told Rook you do not use this slot.', said: true } : null;
      slot.useSaid = off ? false : null;
      if (off) { delete state.trade.results[slot.key]; slot.best = null; slot.searched = false; }
      const empty = state.slots.filter((x) => !x.item && !x.unused);
      const line = state.checklist && state.checklist.lines.find((x) => x.id === 'slots');
      if (line) {
        line.pass = empty.length === 0;
        line.text = empty.length ? `Empty: ${empty.map((x) => x.label).join(', ')}.` : 'Nothing is empty.';
        line.slot = empty.length ? empty[0].key : null;
        state.checklist.passed = state.checklist.lines.filter((x) => x.pass === true).length;
        state.checklist.next = state.checklist.lines.find((x) => x.pass === false) || null;
      }
      if (state.start && state.start.kind === 'empty' && state.start.slot === slot.key && off) state.start = null;
      // The vendor search stops asking for what would go in a slot that is not used.
      if (state.vendor && state.vendor.text) {
        if (!vendorTerms) vendorTerms = clone(state.vendor.terms);
        const idle = state.slots.filter((x) => x.unused).map((x) => `${x.label} slot is empty`);
        state.vendor.terms = vendorTerms.filter((t) => !idle.some((why) => t.why.includes(why)));
        state.vendor.text = `"${state.vendor.terms.map((t) => t.term).join('|')}"`;
        state.vendor.length = state.vendor.text.length;
      }
      pushState();
    },
    'slot.keep': (p) => {
      const key = String((p && p.slot) || '');
      if (p && (p.keep === true || p.keep === false)) keepChoice[key] = p.keep;
      else delete keepChoice[key];
      applyGuide();
      pushState();
    },
    'guide.importPending': () => {
      state.pendingBuild = null;
      return commands['guide.importClipboard']();
    },
    'build.import': () => loadBuild('code'),
    'build.importClipboard': () => {
      state.clip.check = { at: Date.now(), kind: 'build-code' };
      return loadBuild('code');
    },
    'build.importPending': () => loadBuild('code'),
    'build.dismissPending': () => {
      state.pendingBuild = null;
      pushState();
    },
    'build.files': () => clone(fx.files),
    'build.follow': (file) => {
      const found = fx.files.files.find((f) => f.path === file);
      if (!found) throw new Error('Choose the build from the list, or use “Choose a file”.');
      return loadBuild('file', found);
    },
    'build.resync': () => {
      if (!state.build || state.build.source.kind !== 'file') throw new Error('Rook is not following a saved build.');
      state.build.source = { ...state.build.source, at: Date.now(), problem: null };
      pushState();
      return { slots: 9, warnings: [], update: true, gearChanged: false };
    },
    'build.unfollow': () => {
      if (state.build) state.build.source = { kind: 'code', at: state.build.source.at };
      pushState();
      return true;
    },
    'build.pick': cannot,
    // The build followed in the game's own Build Planner: two sample files, read by the app's own code when the fixtures were made.
    'plan.files': () => clone(fx.planFiles),
    'plan.use': (file) => {
      if (!fx.plans[file]) throw new Error('Choose the build from the list, or use “Choose a file”.');
      planPath = file;
      if (!(state.build && !state.build.typed)) rememberWeights();
      layPlan();
      pushState();
      return { plan: true, name: state.plan.name, mainSkill: state.plan.mainSkill, weighted: state.plan.leads };
    },
    'plan.pick': cannot,
    'plan.forget': () => {
      if (!state.plan) return false;
      const led = state.plan.leads;
      planPath = null;
      state.plan = null;
      for (const slot of state.slots) slot.planNote = null;
      if (led) {
        const base = clone(state.build ? fx.scenes.typed : fx.scenes.fresh);
        Object.assign(state, { style: base.style, weights: base.weights, weightRows: base.weightRows, weightNotes: base.weightNotes, links: base.links });
        if (state.build && base.build) state.build.signals = base.build.signals;
      }
      pushState();
      return true;
    },
    'build.forget': () => {
      const keep = { settings: state.settings, trade: state.trade };
      state = clone(fx.scenes.fresh);
      state.settings = keep.settings;
      state.trade.auth = keep.trade.auth;
      state.trade.budget = keep.trade.budget;
      layPlan();
      pushState();
    },
    'weights.undo': () => {
      const last = weightHistory.pop();
      if (!last) throw new Error('Nothing to undo.');
      Object.assign(state, last);
      state.canUndoWeights = weightHistory.length > 0;
      pushState();
    },
    'weights.copy': () => { throw new Error('In the app, this puts your weights on the clipboard as text. The preview leaves your clipboard alone.'); },
    'weights.paste': () => { throw new Error('In the app, this takes weights copied from Rook. The preview leaves your clipboard alone.'); },
    'rates.useSnapshot': () => {
      state.settings.rates = { ...state.trade.snapshot.rates };
      recomputePlan();
      pushState();
      return clone(state.settings);
    },
    'trade.refreshStats': () => { throw new Error('In the app, this fetches the trade site’s stat list again. The preview has no trade site to ask.'); },
    'open.lookup': () => { throw new Error('In the app, this opens the page on poe2db.tw in your browser.'); },
    'build.sample': () => loadBuild('sample'),
    // Typed numbers: the recorded scene, with the numbers just typed put in (the checklist's wording stays the recording's).
    'build.type': (p) => {
      const n = (v) => Math.round(Number(v));
      if (![p.level, p.life, p.fire, p.cold, p.lightning].every((v) => String(v).trim() !== '' && Number.isFinite(Number(v))) || n(p.life) < 1 || n(p.level) < 1) throw new Error('Each box needs a number, as your character sheet shows it.');
      const keep = { settings: state.settings, auth: state.trade.auth, clip: state.clip, where: state.where, support: state.support };
      state = clone(fx.scenes.typed);
      Object.assign(state, { where: keep.where, support: keep.support, settings: keep.settings, clip: keep.clip });
      state.trade.auth = keep.auth;
      state.build.character.level = n(p.level);
      Object.assign(state.build.stats, { Life: n(p.life), FireResist: n(p.fire), ColdResist: n(p.cold), LightningResist: n(p.lightning) });
      state.build.typed = { at: Date.now() };
      layPlan();
      pushState();
    },
    'weights.set': (p) => {
      const n = Number(p && p.value);
      if (!Number.isFinite(n)) throw new Error('Weights must be numbers.');
      rememberWeights();
      const group = state.links.find((g) => g.linked && g.keys.includes(p.key));
      for (const key of group ? group.keys : [p.key]) state.weights[key] = n;
      syncWeightRows();
      pushState();
    },
    'weights.link': (p) => {
      const found = state.links.find((g) => g.id === (p && p.group));
      if (!found) throw new Error('Unknown group of stats.');
      rememberWeights();
      const group = state.links.find((g) => g.id === p.group);
      group.linked = Boolean(p.linked);
      if (group.linked) {
        const top = Math.max(...group.keys.map((k) => state.weights[k] || 0));
        for (const k of group.keys) state.weights[k] = top;
        syncWeightRows();
      }
      pushState();
    },
    'weights.reset': () => {
      rememberWeights();
      state.weightsCustom = false;
      state.weights = clone(fx.scenes.build.weights);
      state.weightRows = clone(fx.scenes.build.weightRows);
      state.links = clone(fx.scenes.build.links);
      pushState();
    },
    'craft.reset': () => {
      const c = state.coach && state.coach.cost;
      if (c) c.spent = null;
      pushState();
    },
    // The way to the picked Modifiers: the app's own function, over what the sample item can roll.
    'craft.wanted': (p) => {
      const ctx = state.lastItem && fx.wanted ? fx.wanted[state.lastItem.name] : null;
      if (!ctx || !window.rookDemoWanted) return null;
      return Object.assign({}, clone(ctx), window.rookDemoWanted(ctx, (p && p.picks) || []));
    },
    'clipboard.recheck': () => {
      if (!state.coach.active) return play('upgrade');
      const stages = fx.coach[state.coach.recipeId];
      coachStage = (coachStage + 1) % stages.length;
      showStage(stages[coachStage]);
      return true;
    },
    'clipboard.test': () => {
      play(state.coach.active ? 'craft' : 'junk');
      state.clip.check = { at: Date.now(), kind: 'item' };
      pushState();
      return { kind: 'item' };
    },
    'trade.leagues': () => {
      state.trade.leagues = clone(fx.leagues);
      pushState();
      return state.trade.leagues;
    },
    'trade.scout': (p) => search([p && p.slot]),
    'trade.scoutAll': () => search(state.slots.filter((s) => s.item && s.category).map((s) => s.key)).then((done) => {
      pushState();
      return done;
    }),
    'trade.stop': () => {
      stopSearch = true;
      return null;
    },
    'auth.signIn': () => {
      emit({ type: 'notice', text: 'In the app this opens the official login page in its own window. The preview just pretends you signed in.', tone: 'ok' });
      state.trade.auth = { signedIn: true, mode: 'weighted' };
      pushState();
      return true;
    },
    'auth.signOut': () => {
      state.trade.auth = { signedIn: false, mode: 'plain' };
      pushState();
      return true;
    },
    'auth.check': () => state.trade.auth.signedIn,
    'trade.browse': cannot,
    'item.price': cannot,
    // The preview has no trade site, clipboard or Path of Building to talk to; say so where the button is.
    'listing.travel': () => { throw new Error('In the app, this asks the trade site to take you to the seller’s hideout. The preview has no game to travel in.'); },
    'listing.show': () => { throw new Error('In the app, this opens the listing on the official trade site. The preview has no trade site to open.'); },
    'listing.whisper': () => { throw new Error('In the app, this copies the trade site’s whisper for you to paste in game. The preview leaves your clipboard alone.'); },
    'listing.copyItem': () => { throw new Error('In the app, this copies the item for Path of Building. The preview leaves your clipboard alone.'); },
    'equip.fromLast': cannot,
    'equip.clear': cannot,
    // "Read what I'm wearing": in the preview, each pretend copy of an item reads the next piece worn.
    'sweep.start': () => {
      const wanted = state.slots.filter((s) => !s.unused);
      state.sweep = { on: true, slots: state.slots.map((s) => ({ key: s.key, label: s.label, read: false, name: null, unused: Boolean(s.unused) })), count: 0, total: wanted.length, last: null };
      pushState();
      return null;
    },
    'sweep.stop': () => {
      if (state.sweep) Object.assign(state.sweep, { on: false, count: 0, last: null, slots: state.sweep.slots.map((s) => ({ ...s, read: false, name: null })) });
      pushState();
      return null;
    },
    'slot.category': cannot,
    'log.pick': cannot,
    'log.auto': cannot,
    'open.trade': cannot,
    'app.quit': cannot,
    // The preview shows what an offered update looks like; nothing is fetched here.
    'update.check': () => {
      state.update = { status: 'available', installed: true, canInstall: true, version: '9.9.0', page: '', problem: null, notes: ['This is what an update looks like: what changed, in a few lines.', 'Nothing is fetched or installed in the preview.'] };
      pushState();
      return clone(state.update);
    },
    'update.install': cannot,
    'update.page': cannot,
  };

  /** @param {'code'|'file'} kind where the build came from @param {object} [file] the saved build chosen */
  // The guide in the preview is the recorded sample guide; which slots it keeps follows the choices made here.
  let guideOn = false;
  let keepChoice = {};
  // Staged guides, as the session keeps them: whether a next build is on the plan, whether it has taken over,
  // the level it takes over at, and the pieces priced.
  let planOn = false;
  let switched = false;
  let planFrom = null;
  let planPriced = {};
  function planView() {
    const plan = clone(fx.guide.plan.switch);
    if (planFrom !== null) plan.from = planFrom;
    plan.away = Number.isFinite(plan.level) ? plan.from - plan.level : null;
    plan.due = plan.away !== null && plan.away <= 0;
    plan.near = !plan.due && plan.away !== null && plan.away <= 5;
    const levels = (n) => `${n} level${n === 1 ? '' : 's'}`;
    const keysMissing = plan.pieces.filter((p) => p.key && p.status !== 'have').length;
    plan.advice = plan.due
      ? `You are level ${plan.level} and your next build is for level ${plan.from} on. ${plan.have === plan.total ? `All ${plan.total} of its pieces are ready: switch when you like.` : `${plan.have} of its ${plan.total} pieces ${plan.have === 1 ? 'is' : 'are'} ready; ${keysMissing ? `get its ${keysMissing} key piece${keysMissing === 1 ? '' : 's'} first, then switch.` : 'what is missing can be replaced after you switch.'}`}`
      : plan.near
        ? `Your next build takes over at level ${plan.from}, ${levels(plan.away)} away: buy only what it can also use.`
        : plan.away !== null
          ? `Your next build takes over at level ${plan.from}, ${levels(plan.away)} away: upgrade freely until then.`
          : `Your next build takes over at level ${plan.from}.`;
    // A made-up price for the preview's made-up market.
    for (const piece of plan.pieces) if (planPriced[piece.slot]) piece.price = { cost: 3, text: 'listed from 3 Exalted Orbs', at: Date.now() };
    const missing = plan.pieces.filter((p) => p.status !== 'have');
    const priced = missing.filter((p) => p.price);
    const unpricedKeys = missing.filter((p) => p.key && !p.price).length;
    plan.costLine = priced.length
      ? `The ${priced.length} piece${priced.length === 1 ? '' : 's'} Rook has priced cost${priced.length === 1 ? 's' : ''} ${sayAmount(priced.reduce((n, p) => n + p.price.cost, 0))}.${unpricedKeys ? ` ${unpricedKeys} more key piece${unpricedKeys === 1 ? ' is' : 's are'} not priced yet.` : ''}`
      : null;
    return plan;
  }

  function applyGuide() {
    const after = guideOn && planOn && switched;
    state.guide = guideOn ? clone(after ? fx.guide.plan.after.view : fx.guide.view) : null;
    if (state.guide && planOn && !switched) state.guide.switch = planView();
    const from = guideOn ? (after ? fx.guide.plan.after.kept : fx.guide.kept) : fx.guide.unkept;
    for (const slot of state.slots) {
      slot.carry = guideOn && planOn && !switched ? clone(fx.guide.plan.carry[slot.key] || null) : null;
      const choice = slot.key in keepChoice ? keepChoice[slot.key] : null;
      let kept = slot.item || (guideOn && from[slot.key] && from[slot.key].source === 'guide') ? clone(from[slot.key] || null) : null;
      if (choice === false) kept = null;
      else if (choice === true && !kept && slot.item) kept = { name: slot.item.name || slot.item.baseType, source: 'kept', held: true, unique: false };
      slot.kept = kept;
      slot.choice = choice;
    }
  }

  // The build file followed in game, if one was chosen: laid over whatever build the preview shows.
  let planPath = null;
  function layPlan() {
    const found = planPath ? fx.plans[planPath] : null;
    if (!found) return;
    const pob = Boolean(state.build && !state.build.typed);
    const parts = clone(state.build ? found.typed : found.fresh);
    for (const slot of state.slots) slot.planNote = parts.notes[slot.key] || null;
    if (pob) {
      // Path of Building says what the character has: the plan only adds its notes.
      state.plan = { ...parts.plan, leads: false, mainSkill: null, signals: null };
      return;
    }
    Object.assign(state, { plan: parts.plan, style: parts.style, weights: parts.weights, weightRows: parts.weightRows, weightNotes: parts.weightNotes, links: parts.links });
    if (state.build && parts.signals) state.build.signals = parts.signals;
  }

  function loadBuild(kind, file) {
    const keep = { settings: state.settings, auth: state.trade.auth, budget: state.trade.budget, clip: state.clip, where: state.where, support: state.support };
    const update = Boolean(state.build);
    state = clone(fx.scenes.build);
    state.where = keep.where;
    state.support = keep.support;
    state.settings = keep.settings;
    state.trade.auth = keep.auth;
    state.trade.budget = keep.budget;
    state.clip = keep.clip;
    state.pendingBuild = null;
    state.build.importedAt = Date.now();
    state.build.source = kind === 'file' && file ? { kind: 'file', path: file.path, name: file.name, at: Date.now() } : { kind: kind === 'sample' ? 'sample' : 'code', at: Date.now() };
    weightHistory = [];
    applyGuide();
    layPlan();
    pushState();
    return { slots: 9, warnings: [], update, gearChanged: !update };
  }

  function showStage(stage) {
    state.coach = clone(stage.coach);
    state.lastItem = clone(stage.lastItem);
    state.lastComparison = clone(stage.lastComparison);
    state.lastSlot = stage.lastSlot;
    noteCopy(stage.lastItem);
    counter += 1;
    pushState();
    sayCoach(stage.actions);
  }

  function noteCopy(item) {
    state.clip = { ...state.clip, count: (state.clip.count || 0) + 1, at: Date.now(), name: item ? `${item.name || item.baseType} (${item.rarity})` : 'an item', problem: null };
  }

  let stopSearch = false;
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  /** Pretend to search: the listings arrive in two lots, as they do from the trade site. */
  async function search(slots) {
    let list = slots.filter(Boolean);
    // A slot kept for a unique: the app asks the trade site for that item by name. The sample market holds no uniques.
    const named = list.filter((key) => { const s = state.slots.find((x) => x.key === key); return s && s.kept && s.kept.unique; });
    if (named.length && list.length === 1) {
      const s = state.slots.find((x) => x.key === named[0]);
      throw new Error(`In the app, this searches the trade site for ${s.kept.name} by name, cheapest first. The preview’s sample market has no uniques in it.`);
    }
    list = list.filter((key) => !named.includes(key));
    if (!list.length) return true;
    stopSearch = false;
    state.trade.busy = true;
    for (const slot of list) {
      if (stopSearch) break;
      const label = (state.slots.find((s) => s.key === slot) || { label: slot }).label;
      const full = fx.market[mode()].results[slot];
      state.trade.progress = { slot, label, step: 'Looking for the cheapest upgrades', pass: 1, passes: 2, found: 0 };
      pushState();
      await wait(list.length > 1 ? 250 : 550);
      if (full && full.points.length > 6 && list.length === 1) {
        const partial = clone(full);
        partial.partial = true;
        partial.points = partial.points.filter((_, i) => i % 2 === 0);
        partial.fetched = partial.points.length;
        state.trade.results[slot] = partial;
        state.trade.progress = { slot, label, step: 'Looking for the strongest within your budget', pass: 2, passes: 2, found: partial.points.length };
        pushState();
        await wait(650);
      }
      if (full) applyMarket([slot]);
      else state.trade.results[slot] = { at: Date.now(), mode: mode(), partial: false, url: null, total: 0, fetched: 0, error: null, note: null, unresolved: [], dropped: 0, current: null, tags: {}, unpriced: 0, upgrades: 0, points: [] };
      pushState();
    }
    state.trade.busy = false;
    state.trade.progress = null;
    pushState();
    if (list.length === 1) say((fx.market[mode()].say || {})[list[0]] || fx.crow.deal);
    return true;
  }

  /** Act out something that would happen in game. */
  function play(name, point) {
    if (point) lastPoint = point;
    const cursor = point || lastPoint || { x: window.innerWidth * 0.4, y: window.innerHeight * 0.5 };
    if (name === 'craft') return commands['clipboard.recheck']();
    if ((name === 'upgrade' || name === 'junk') && state.sweep && state.sweep.on) {
      const sw = state.sweep;
      const worn = (s) => state.slots.find((x) => x.key === s.key && x.item);
      const next = sw.slots.find((s) => !s.read && !s.unused && worn(s));
      if (next) {
        const item = worn(next).item;
        Object.assign(next, { read: true, name: item.name || item.baseType || 'Item' });
        sw.count += 1;
        const all = sw.count >= sw.total;
        const text = all ? `${next.label} read. That is all ${sw.total}: Rook knows what you wear.` : `${next.label} read. ${sw.count} of ${sw.total}.`;
        sw.last = { text, tone: 'info' };
        if (all) commands['sweep.stop']();
        else pushState();
        emit({ type: 'item', ack: { title: next.name, sub: '', text, tone: 'info' }, spoken: false, cursor });
      }
      return true;
    }
    if (name === 'upgrade' || name === 'junk') {
      if (state.coach.active) return commands['clipboard.recheck']();
      const scene = name === 'upgrade' ? fx.scenes.build : fx.scenes.junk;
      state.lastItem = clone(scene.lastItem);
      state.lastComparison = clone(scene.lastComparison);
      state.lastSlot = scene.lastSlot;
      state.coach.suggested = clone(scene.coach.suggested);
      // The plan is for the item copied, so it changes with it.
      state.coach.plan = clone(scene.coach.plan);
      noteCopy(scene.lastItem);
      counter += 1;
      pushState();
      const ack = fx.acks[name];
      if (ack) emit({ type: 'item', ack: clone(ack.ack), spoken: ack.spoken, cursor });
    } else if (name === 'death' || name === 'flask') {
      emit({ type: 'mood', mood: name === 'death' ? 'death' : 'levelup' });
      pushState();
    } else if (name === 'buildOffer') {
      // Pretend a build code was just copied in Path of Building.
      state.pendingBuild = { ...clone(fx.pendingBuild), at: Date.now() };
      pushState();
    } else if (name === 'zone') {
      // Walk out of town into an area not seen before: the window is put away and news is held back.
      state.where = 'field';
      counter += 1;
      pushState();
      if (state.settings.tidy !== false) emit({ type: 'tidy' });
    } else if (name === 'town') {
      state.where = 'town';
      pushState();
      if (waiting.length) emit({ type: 'crow', actions: [waiting.shift()], cursor: null });
      return true;
    }
    say(fx.crow[name] || [], cursor);
    return true;
  }

  window.rookDemo = {
    invoke(command, payload) {
      const handler = Object.prototype.hasOwnProperty.call(commands, command) ? commands[command] : null;
      if (!handler) return Promise.resolve({ ok: false, error: `Unknown command: ${command}` });
      try {
        return Promise.resolve(handler(payload)).then(
          (value) => ({ ok: true, value: value === undefined ? null : value }),
          (err) => ({ ok: false, error: err.message }),
        );
      } catch (err) {
        return Promise.resolve({ ok: false, error: err.message });
      }
    },
    onEvent(fn) {
      listeners.push(fn);
      return () => listeners.splice(listeners.indexOf(fn), 1);
    },
    setInteractive() {},
    setTyping() {},
    releaseFocus() {},
    play,
    greet() {
      say(fx.crow.greeting);
    },
  };
})();
