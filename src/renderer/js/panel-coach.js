'use strict';

/** Crafting coach window. */
(function () {
  const UI = window.RookUI;
  const { h } = UI;

  const CHECK_TEXT = {
    item: 'The clipboard holds an item, and Rook has read it.',
    other: 'The clipboard holds something that is not a Path of Exile 2 item. If you just copied an item, the game did not get the keys: click once in the game and try again.',
    empty: 'The clipboard is empty. If you just copied an item, the game did not get the keys: click once in the game and try again.',
    'build-code': 'That is a Path of Building code, not an item. Rook has offered to import it: see the Gear checker.',
    'build-link': 'That is a build link, not an item. To gear towards it, open the Gear checker’s Guide tab.',
    'item-foreign': 'That looks like an item, but not in English. Set the game’s language to English and copy it again.',
  };

  /**
   * Whether item copies are arriving, said plainly. This is the first place
   * to look when "nothing happens": it shows the last item Rook read, and
   * the button says what is on the clipboard right now.
   */
  UI.copyStatus = function copyStatus(state, opts) {
    const clip = state.clip || {};
    const check = clip.check;
    return h('div', { class: 'copy-status' },
      h('div', { class: 'copy-line' },
        h('span', { class: `copy-dot${clip.count ? ' is-on' : ''}`, 'aria-hidden': 'true' }),
        clip.count
          ? h('span', null, 'Last item read: ', h('strong', null, clip.name || 'an item'), `, ${UI.ago(clip.at)}.`)
          : h('span', null, `No item read yet. Hover an item in game and press ${UI.copyKeys(UI.state)}.`),
      ),
      clip.problem && !(opts && opts.quiet) ? h('p', { class: 'box box-warn' }, clip.problem) : null,
      h('div', { class: 'row' },
        h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => UI.run('clipboard.test') }, 'Check the clipboard now'),
        check ? h('span', { class: 'muted small' }, `Checked ${UI.ago(check.at)}.`) : null,
      ),
      check ? h('p', { class: `box ${check.kind === 'item' || check.kind === 'build-code' ? 'box-note' : 'box-warn'}` }, CHECK_TEXT[check.kind] || CHECK_TEXT.other) : null,
    );
  };

  const longDate = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

  /** The orb prices in use, each one changeable. A price put to 0 goes back to the one that ships with Rook. */
  function pricesEditor(prices) {
    const row = (orb) => UI.fieldRow(`1 ${orb.name}`, UI.stepper({
      label: `Exalted Orbs for one ${orb.name}`,
      value: orb.each,
      min: 0,
      max: 100000,
      // Fine steps below 1: a cheap orb is worth a small part of an Exalted Orb.
      stepFor: (v) => (v < 0.1 ? 0.01 : v < 1 ? 0.05 : v < 10 ? 0.5 : v < 100 ? 5 : 25),
      unit: 'Exalted Orbs',
      // A Chaos Orb's price is its exchange rate, kept in the one place.
      onChange: (v) => UI.run('settings.set', orb.rate ? { rates: { [orb.rate]: v > 0 ? v : null } } : { orbPrices: { [orb.name]: v > 0 ? v : null } }),
    }), orb.yours
      ? (orb.rate ? 'Your exchange rate, shared with the Gear checker.' : `Your price. Rook's is ${orb.shipped}; put 0 to go back to it.`)
      : null);
    return h('div', { class: 'rates cost-prices' },
      prices.list.map(row),
    );
  }

  // ------------------------------------------------------------------ plans

  const ex = (n) => {
    const v = Math.round(n * 100) / 100;
    return `${v} Exalted Orb${v === 1 ? '' : 's'}`;
  };

  /** The steps of a plan, in order: the orb, what it does, and what it costs. */
  function planSteps(plan, showCosts) {
    return h('ol', { class: 'plan-steps' }, plan.steps.map((st) =>
      h('li', { class: 'plan-step' },
        h('p', { class: 'plan-orb' },
          h('strong', null, st.count > 1 ? `${st.count} × ${st.orb}` : st.orb),
          // Costs are counted in Exalted Orbs, so "3 × Exalted Orb" is its own price: said once, not twice.
          showCosts && Number.isFinite(st.each) && st.orb !== 'Exalted Orb' ? h('span', { class: 'plan-cost' }, st.count > 1 ? `${ex(st.each * st.count)}` : ex(st.each)) : null,
        ),
        h('p', { class: 'plan-does' }, st.does),
        // How sure the step is: "Guaranteed", or a count of what can roll (never a chance).
        st.chance ? h('p', { class: 'plan-chance' }, st.chance) : null,
        st.check ? h('p', { class: 'plan-check' }, st.check) : null,
      ),
    ));
  }

  function planTotal(plan, showCosts) {
    // One step's cost is on the step: saying it again as a total adds nothing.
    if (!showCosts || !plan.total || plan.steps.length < 2) return null;
    const t = plan.total;
    const gap = t.unpriced.length ? `, not counting ${t.unpriced.join(' or ')}, which Rook has no price for` : '';
    return h('p', { class: 'plan-total' }, `About ${ex(t.sum)} in all${gap}.`);
  }

  /** The plan for the item copied last: what to do with it, step by step. */
  function itemPlan(state, panel) {
    const plan = state.coach.plan;
    const item = state.lastItem;
    const showCosts = !(state.settings.show && state.settings.show.costs === false);
    if (!plan || !item) {
      return h('p', { class: 'lede' }, `Hover an item in game and press ${UI.copyKeys(UI.state)}. Rook says how to make it better, and what that costs.`);
    }
    return h('div', { class: `plan plan-${plan.kind}` },
      h('p', { class: 'plan-item' }, h('span', { class: UI.rarityClass(item.rarity) }, item.name || item.baseType)),
      h('p', { class: 'plan-headline' }, plan.headline, plan.steps.length ? UI.help('To use an orb: right-click it in your Inventory, then left-click the item.', 'this plan') : null),
      plan.why ? h('p', { class: 'plan-why' }, plan.why) : null,
      plan.steps.length ? planSteps(plan, showCosts) : null,
      planTotal(plan, showCosts),
      plan.stop ? h('p', { class: 'muted small' }, plan.stop) : null,
      state.coach.spent && showCosts ? h('p', { class: 'plan-spent' }, state.coach.spent.say, ' ',
        h('button', { class: 'link', type: 'button', title: 'For when Rook has taken two like items for one', onclick: () => UI.run('craft.reset') }, 'Start the count again')) : null,
      plan.kind === 'restart' || plan.kind === 'finished'
        ? h('div', { class: 'row' }, h('button', { class: 'link', type: 'button', onclick: () => UI.openPanel('gear', { tab: 'find', view: 'slot', slot: state.lastSlot || undefined }) }, 'Look for an upgrade in the Gear checker'))
        : null,
    );
  }

  // ------------------------------------------------------------------ the Modifiers you want

  const SIDES = [['prefix', 'Prefix', 'Prefixes'], ['suffix', 'Suffix', 'Suffixes']];
  const WANT_ROWS = 6;

  /**
   * "Choose the Modifiers you want": folded behind one link. Open, it lists what can still roll on the
   * item, each row a button; for the rows picked Rook names the surest way to each, and how sure that is
   * ("guaranteed", or a count of what can roll). The picks are kept here, in the page, for as long as the
   * same base at the same Item Level is the item copied; the answer comes from the app (craft.wanted).
   */
  function wantedBlock(state, panel) {
    const plan = state.coach.plan;
    const item = state.lastItem;
    const d = plan && plan.detail;
    if (!item || !d) return null;
    const l = panel.local;
    const w = (l.wanted = l.wanted || { open: false, key: null, picks: [], sig: null, askedSig: null, token: null, data: null, all: {} });
    const key = `${d.base}|${d.itemLevel || ''}`;
    if (w.key !== key) Object.assign(w, { key, picks: [], sig: null, askedSig: null, token: null, data: null, all: {} });
    const refresh = () => UI.refreshPanel('coach');
    const toggle = h('button', { class: 'link', type: 'button', 'aria-expanded': String(Boolean(w.open)), onclick: () => { w.open = !w.open; refresh(); } },
      w.open ? 'Hide the Modifiers to choose from' : 'Choose the Modifiers you want');
    if (!w.open) return h('div', { class: 'wanted' }, toggle);

    // The item as it stands: when an orb has changed it, Rook counts afresh.
    const sig = [key, item.rarity, d.have.map((m) => m.text).join(';')].join('|');
    const ask = (picks) => {
      const token = (w.token = `${sig}\n${picks.join('\n')}`);
      w.askedSig = sig;
      UI.run('craft.wanted', { picks }).then((res) => {
        if (w.token !== token) return;
        w.data = res || null;
        w.sig = sig;
        w.picks = res && Array.isArray(res.picks) ? res.picks : [];
        refresh();
      });
    };
    if (w.sig !== sig && w.askedSig !== sig) ask(w.picks);
    const data = w.data;
    const head = h('h3', { class: 'section-title' }, 'Choose the Modifiers you want', data && data.explain ? UI.help(data.explain, 'the Modifiers you want') : null);
    if (!data) {
      return h('div', { class: 'wanted is-open' }, head, h('p', { class: 'muted small' }, w.sig === sig ? 'Rook could not work that out for this item.' : 'Rook is counting…'), toggle);
    }
    if (!data.ok) return h('div', { class: 'wanted is-open' }, head, h('p', { class: 'muted small' }, data.why || data.headline), toggle);

    const showCosts = !(state.settings.show && state.settings.show.costs === false);
    const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
    const pick = (id) => {
      w.picks = w.picks.includes(id) ? w.picks.filter((x) => x !== id) : w.picks.concat(id);
      refresh();
      ask(w.picks);
    };
    const side = ([type, one, many]) => {
      const open = data.open[type];
      const rows = data.options.filter((x) => x.type === type);
      const picked = rows.filter((x) => w.picks.includes(x.id)).length;
      const full = picked >= open || w.picks.length >= data.room;
      if (!open) return h('p', { class: 'muted small' }, `No open ${one}: nothing to choose there.`);
      const shown = w.all[type] ? rows : rows.filter((x, n) => n < WANT_ROWS || w.picks.includes(x.id));
      return [
        h('p', { class: 'detail-head' }, many, h('span', { class: 'want-room' }, full ? ` ${picked} chosen: no more room` : ` choose up to ${open}`)),
        h('div', { class: 'want-list' }, shown.map((x) => {
          const on = w.picks.includes(x.id);
          return h('button', { class: `want-row${on ? ' is-on' : ''}${x.wanted ? ' is-wanted' : ''}`, type: 'button', 'aria-pressed': String(on), disabled: full && !on, onclick: () => pick(x.id) },
            h('span', { class: 'want-mark', 'aria-hidden': 'true' }, on ? '✓' : ''),
            h('span', { class: 'want-body' },
              h('span', { class: 'want-text' }, x.text),
              h('span', { class: 'detail-meta' }, [`best now Tier ${x.tier} of ${x.tiers}`, x.wanted ? 'suits your build' : null, x.essence ? 'an Essence guarantees one' : null].filter(Boolean).join(', ')),
            ),
          );
        })),
        rows.length > shown.length || w.all[type]
          ? h('button', { class: 'link', type: 'button', onclick: () => { w.all[type] = !w.all[type]; refresh(); } }, w.all[type] ? 'Show fewer' : `Show all ${count(rows.length, one, many)}`)
          : null,
      ];
    };
    // The answer shown is for the picks it was worked out from; a newer pick is on its way.
    const fresh = data.picks.length === w.picks.length && data.picks.every((id) => w.picks.includes(id));
    const t = data.total;
    const gap = t && t.unpriced.length ? `, not counting ${t.unpriced.join(' or ')}, which Rook has no price for` : '';
    const answer = !data.lines.length || !fresh ? null : h('div', { class: 'want-answer' },
      h('p', { class: 'detail-head' }, 'The surest way'),
      h('ul', { class: 'want-lines' }, data.lines.map((line) => h('li', { class: `want-line${line.how === 'guaranteed' ? ' is-sure' : ''}` }, line.say))),
      data.hedge ? h('p', { class: 'muted small' }, data.hedge) : null,
      planSteps(data, showCosts),
      showCosts && t && data.steps.length > 1 ? h('p', { class: 'plan-total' }, data.random ? `About ${ex(t.sum)} if the first try lands${gap}.` : `About ${ex(t.sum)} in all${gap}.`) : null,
      data.after ? h('p', { class: 'muted small' }, data.after) : null,
    );
    return h('div', { class: 'wanted is-open' },
      head,
      data.room
        ? h('p', { class: 'muted small' }, `${d.base}${d.itemLevel ? `, Item Level ${d.itemLevel}` : ''}: room for ${count(data.open.prefix, 'Prefix', 'Prefixes')} and ${count(data.open.suffix, 'Suffix', 'Suffixes')} more${item.rarity === 'Rare' ? '' : ' once it is Rare'}.`)
        : h('p', { class: 'muted small' }, 'Every Modifier slot is used: nothing can be added.'),
      data.room ? SIDES.map(side) : null,
      data.refused && fresh ? data.refused.map((r) => h('p', { class: 'box box-warn' }, r.why)) : null,
      data.room && !w.picks.length ? h('p', { class: 'muted small' }, 'Pick one, and Rook names the surest way to it.') : null,
      answer,
      toggle,
    );
  }

  /** Craft or buy, and the orb prices the sums rest on. */
  function costFooter(state, panel, part) {
    if (state.settings.show && state.settings.show.costs === false) return null;
    // `part`: 'buy' leaves the line about which prices are used (and the way to change them) for the foot's "More";
    // 'prices' is that line alone. A warning that the prices are old is never put away.
    const buy = part !== 'prices';
    const dated = part !== 'buy';
    const m = state.coach.market;
    const prices = state.coach.prices;
    const l = panel.local;
    const refresh = () => UI.refreshPanel('coach');
    const t = state.trade || {};
    const openGear = () => UI.openPanel('gear', { tab: 'find', view: 'slot', slot: m.slot });
    let action = null;
    if (m && m.state === 'none') {
      action = t.busy
        ? h('span', { class: 'muted small' }, 'Searching…')
        : t.available
          ? h('button', { class: 'btn btn-small', type: 'button', onclick: () => UI.run('trade.scout', { slot: m.slot }) }, 'Search the market')
          : h('button', { class: 'link', type: 'button', onclick: openGear }, 'Set up searching in the Gear checker');
    } else if (m && (m.state === 'found' || m.state === 'unpriced')) {
      action = h('button', { class: 'link', type: 'button', onclick: openGear }, 'See the listings');
    }
    const when = prices && prices.asOf ? longDate(prices.asOf) : null;
    if (!(m && buy) && !(prices && dated) && !(prices && prices.stale && buy)) return null;
    return h('div', { class: 'cost' },
      m && buy
        ? h('div', { class: 'cost-buy' },
            h('p', { class: 'cost-line' }, h('strong', null, `${m.headline} `), m.say),
            h('div', { class: 'row' }, action, m.at && m.state !== 'none' ? h('span', { class: 'muted small' }, `Searched ${UI.ago(m.at)}.`) : null),
          )
        : null,
      prices && dated
        ? h('p', { class: 'muted small cost-dated' },
            prices.allYours ? 'Costs use your own prices.' : `Costs use ${prices.source === 'exchange' ? 'the Currency Exchange’s prices' : 'orb prices'} from ${when || 'an unknown date'}${prices.league ? ` (${prices.league})` : ''}${prices.yours ? `, ${prices.yours} of them yours` : ''}.`, ' ',
            h('button', { class: 'link', type: 'button', 'aria-expanded': String(Boolean(l.prices)), onclick: () => { l.prices = !l.prices; refresh(); } }, l.prices ? 'Hide the prices' : 'Change prices'))
        : null,
      prices && prices.stale && buy
        ? h('p', { class: 'small snapshot-warn' }, prices.otherLeague ? `Those prices are from another league, not ${state.settings.league}. Put in what the Currency Exchange shows now.` : 'Those prices are more than three weeks old. Put in what the Currency Exchange shows now.')
        : null,
      l.prices && prices && dated ? pricesEditor(prices) : null,
    );
  }

  /** The detail: Prefix and Suffix room, each Modifier's tier, and everything that can still roll. */
  function detailBlock(state, panel) {
    const plan = state.coach.plan;
    const d = plan && plan.detail;
    if (!d) return null;
    const l = panel.local;
    const tier = (t, of) => (t && of ? `Tier ${t} of ${of}` : t ? `Tier ${t}` : null);
    const side = (type) => (type === 'prefix' ? 'Prefix' : type === 'suffix' ? 'Suffix' : null);
    const all = d.canRoll;
    const shown = l.allRolls ? all : all.slice(0, 10);
    const sum = (c, name) => (d.hasWeights ? `${name}: ${c.wanted} of ${c.all} suit your build` : `${name}: ${c.all}`);
    return h('div', { class: 'craft-detail' },
      h('h3', { class: 'section-title' }, 'The detail'),
      h('p', { class: 'muted small' }, `${d.base}${d.itemLevel ? `, Item Level ${d.itemLevel}` : ''}. Item Level decides which tiers can roll.`),
      state.lastItem && state.lastItem.rarity !== 'Normal'
        ? h('div', { class: 'pip-row' }, UI.pips('Prefix Modifiers', d.prefixes.used, d.prefixes.max), UI.pips('Suffix Modifiers', d.suffixes.used, d.suffixes.max))
        : null,
      d.have.length
        ? [
            h('p', { class: 'detail-head' }, 'On it now'),
            h('ul', { class: 'detail-list' }, d.have.map((m) =>
              h('li', { class: `detail-mod${m.wanted ? ' is-wanted' : ''}` },
                h('span', { class: 'detail-text' }, m.text),
                h('span', { class: 'detail-meta' }, [side(m.type), tier(m.tier, m.tiers)].filter(Boolean).join(', ') || 'Not in Rook’s data'),
              ))),
          ]
        : null,
      h('p', { class: 'detail-head' }, 'What can still roll'),
      h('p', { class: 'muted small' }, `${sum(d.counts.prefix, 'Prefixes')}. ${sum(d.counts.suffix, 'Suffixes')}.`),
      h('ul', { class: 'detail-list' }, shown.map((c) =>
        h('li', { class: `detail-mod${c.wanted ? ' is-wanted' : ''}` },
          h('span', { class: 'detail-text' }, c.text),
          h('span', { class: 'detail-meta' }, [side(c.type), `best now ${tier(c.tier, c.tiers)}`, c.topNeeds ? `Tier 1 needs Item Level ${c.topNeeds}` : null].filter(Boolean).join(', ')),
        ))),
      all.length > 10
        ? h('button', { class: 'link', type: 'button', onclick: () => { l.allRolls = !l.allRolls; UI.refreshPanel('coach'); } }, l.allRolls ? 'Show fewer' : `Show all ${all.length}`)
        : null,
      // (Why there are no odds is behind the "?" beside "Open Craft of Exile".)
    );
  }

  /** "a ring", "an amulet", "gloves": the piece named as one says it. */
  const one = (label) => {
    const w = label.toLowerCase();
    if (/(gloves|boots)$/.test(w)) return `new ${w}`;
    return `a new ${w}`;
  };

  /** What to craft next: the weakest piece worn, a base to build its replacement on, and the plan. */
  function nextBlock(state) {
    const n = state.coach.next;
    const showCosts = !(state.settings.show && state.settings.show.costs === false);
    if (!n) {
      return h('p', { class: 'lede' }, state.build
        ? 'Rook needs at least three pieces of armour or jewellery in your build to say which is weakest.'
        : 'Import your build in the Gear checker and Rook says which piece to craft next.');
    }
    return h('div', { class: 'plan plan-next' },
      h('p', { class: 'plan-headline' }, `Craft ${one(n.label)}`),
      h('p', { class: 'plan-why' }, n.why, n.wearing ? ` You wear ${n.wearing}.` : ''),
      h('p', { class: 'plan-why' }, 'Start from a plain (white) ', h('strong', null, n.base), n.itemLevel ? `, Item Level ${n.itemLevel} or more: a drop from your current areas will do, or buy one cheaply.` : '.'),
      n.plan.headline && n.plan.headline !== `Build this ${n.base} into a Rare` ? h('p', { class: 'plan-why' }, n.plan.why) : null,
      planSteps(n.plan, showCosts),
      planTotal(n.plan, showCosts),
      h('div', { class: 'row' },
        h('button', { class: 'link', type: 'button', onclick: () => UI.openPanel('gear', { tab: 'find', view: 'slot', slot: n.slot }) }, `Or buy ${one(n.label).replace(/^a new /, 'a ').replace(/^new /, '')} instead`),
      ),
    );
  }

  function help(panel) {
    const open = Boolean(panel.local.help);
    return h('div', { class: 'help' },
      h('button', { class: 'btn btn-quiet btn-small', type: 'button', 'aria-expanded': String(open), onclick: () => { panel.local.help = !open; UI.refreshPanel('coach'); } }, open ? 'Hide the help' : 'Help: nothing happens when I copy an item'),
      open ? UI.copyStatus(UI.state, { quiet: Boolean(UI.state.clip && UI.state.clip.problem) }) : null,
      open
        ? h('ul', { class: 'help-list' },
            h('li', null, 'Ctrl+Alt+C is the game’s own key for copying an item with its Prefix and Suffix details (Ctrl+C copies it without them). The only thing Rook ever presses in the game is its own copy key, once, when you press his.'),
            h('li', null, 'The game must have the keyboard. Typing in one of Rook’s text fields borrows it: press Enter or Esc, or click once in the game.'),
            h('li', null, 'The pointer must be over the item, with its description showing, when you press the keys.'),
            h('li', null, 'The same unchanged item copied twice looks like one copy. Press “Check the clipboard now”, or switch on “Notice the same item copied twice” in Settings.'),
            h('li', null, 'Still nothing? Press “Check the clipboard now” straight after copying: it says whether the game copied anything.'),
          )
        : null,
    );
  }

  UI.definePanel('coach', {
    title: 'Crafting coach',
    width: 440,
    render(body, state, panel) {
      const coach = state.coach;
      const l = panel.local;
      // Whether copies are arriving is under Help, at the foot: the plan is what the page is for. A copy that
      // went wrong is the exception: it is said here, where it is seen.
      if (state.clip && state.clip.problem) body.appendChild(h('p', { class: 'box box-warn' }, state.clip.problem));
      if (coach.priceProblems && coach.priceProblems.length) {
        body.appendChild(h('div', { class: 'box box-warn' }, h('p', null, 'orb-prices.json has problems, so some costs are missing:'), h('ul', null, coach.priceProblems.map((p) => h('li', null, p)))));
      }
      const view = l.view || (state.lastItem ? 'item' : 'next');
      const detailOn = Boolean(state.settings.show && state.settings.show.craftDetail);
      const simple = UI.isSimple(state);
      // Open while the prices are being changed, and from the start when they are old (the warning asks for new ones).
      const moreOpen = Boolean(l.prices || (l.more === undefined ? coach.prices && coach.prices.stale : l.more));
      const footLinks = [
        view === 'item' && coach.plan && coach.plan.detail
          ? h('button', { class: 'link', type: 'button', onclick: () => UI.run('settings.set', { show: { craftDetail: !detailOn } }) }, detailOn ? 'Hide the detail' : 'Show the detail: tiers and what can roll')
          : null,
        h('button', { class: 'link', type: 'button', onclick: () => UI.run('open.craftOfExile') }, 'Open Craft of Exile'),
        UI.help('Path of Exile 2 does not publish how likely each Modifier is, so Rook shows what can roll, not the odds. Craft of Exile, a site of its own, collects the odds from players’ crafts.', 'Craft of Exile'),
      ];
      UI.append(body, [
        h('div', { class: 'coach-views' }, UI.segmented({
          label: 'What the coach shows',
          options: [{ id: 'item', label: 'The item you copied' }, { id: 'next', label: 'What to craft next' }],
          value: view,
          onPick: (id) => { l.view = id; UI.refreshPanel('coach'); },
        })),
        view === 'item' ? itemPlan(state, panel) : nextBlock(state),
        view === 'item' ? wantedBlock(state, panel) : null,
        costFooter(state, panel, simple ? 'buy' : undefined),
        view === 'item' && detailOn ? detailBlock(state, panel) : null,
        // In Simple the foot is two things: Help, and "More" for whoever wants the prices, the detail or the odds.
        simple ? null : h('div', { class: 'row coach-foot' }, footLinks),
        simple
          ? h('div', { class: 'row coach-foot' },
              h('button', { class: 'link', type: 'button', 'aria-expanded': String(moreOpen), onclick: () => { l.more = !moreOpen; if (moreOpen) l.prices = false; UI.refreshPanel('coach'); } }, moreOpen ? 'Less' : 'More: prices, detail, odds'))
          : null,
        simple && moreOpen ? h('div', { class: 'coach-more' }, costFooter(state, panel, 'prices'), h('div', { class: 'row coach-foot' }, footLinks)) : null,
        help(panel),
      ]);
    },
  });
})();
