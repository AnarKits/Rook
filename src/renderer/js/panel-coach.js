'use strict';

/** Crafting coach window. */
(function () {
  const UI = window.RookUI;
  const { h } = UI;

  const CHECK_TEXT = {
    item: 'The clipboard holds an item, and Rook has read it.',
    other: 'The clipboard holds something that is not a Path of Exile 2 item. If you just pressed Ctrl+Alt+C over an item, the game did not get the keys: click once in the game, then try again.',
    empty: 'The clipboard is empty. If you just pressed Ctrl+Alt+C over an item, the game did not get the keys: click once in the game, then try again.',
    'build-code': 'The clipboard holds a Path of Building code, not an item. Rook has offered to import it: see the Gear checker.',
    'build-link': 'The clipboard holds a link to a build, not an item. To gear towards that build, open the Gear checker’s Guide tab and take it from there.',
    'item-foreign': 'The clipboard holds what looks like an item, but not in English. Rook reads items only as the English game writes them: set the game’s language to English and copy it again.',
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
      h('p', { class: 'muted small' }, 'Rook never fetches prices. Check the Currency Exchange in game and put in what you see. An Exalted Orb is the unit: everything here is counted in them.'),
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
          showCosts && Number.isFinite(st.each) ? h('span', { class: 'plan-cost' }, st.count > 1 ? `${ex(st.each * st.count)}` : ex(st.each)) : null,
        ),
        h('p', { class: 'plan-does' }, st.does),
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
      return h('p', { class: 'lede' }, `Hover an item in game and press ${UI.copyKeys(UI.state)}. Rook says exactly how to build it, or make it better, and what that costs.`);
    }
    return h('div', { class: `plan plan-${plan.kind}` },
      h('p', { class: 'plan-item' }, h('span', { class: UI.rarityClass(item.rarity) }, item.name || item.baseType)),
      h('p', { class: 'plan-headline' }, plan.headline),
      plan.why ? h('p', { class: 'plan-why' }, plan.why) : null,
      plan.steps.length ? planSteps(plan, showCosts) : null,
      // The thing a first-day player does not know, said where it is needed.
      plan.steps.length ? h('p', { class: 'plan-how' }, h('strong', null, 'To use an orb: '), 'right-click it in your Inventory, then left-click the item.') : null,
      planTotal(plan, showCosts),
      plan.stop ? h('p', { class: 'muted small' }, plan.stop) : null,
      state.coach.spent && showCosts ? h('p', { class: 'plan-spent' }, state.coach.spent.say, ' ',
        h('button', { class: 'link', type: 'button', title: 'For when Rook has taken two like items for one', onclick: () => UI.run('craft.reset') }, 'Start the count again')) : null,
      plan.kind === 'restart' || plan.kind === 'finished'
        ? h('div', { class: 'row' }, h('button', { class: 'link', type: 'button', onclick: () => UI.openPanel('gear', { tab: 'find', view: 'slot', slot: state.lastSlot || undefined }) }, 'Look for an upgrade in the Gear checker'))
        : null,
    );
  }

  /** Craft or buy, and the orb prices the sums rest on. */
  function costFooter(state, panel) {
    if (state.settings.show && state.settings.show.costs === false) return null;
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
    return h('div', { class: 'cost' },
      m
        ? h('div', { class: 'cost-buy' },
            h('p', { class: 'cost-line' }, h('strong', null, `${m.headline} `), m.say),
            h('div', { class: 'row' }, action, m.at && m.state !== 'none' ? h('span', { class: 'muted small' }, `Searched ${UI.ago(m.at)}.`) : null),
          )
        : null,
      prices
        ? h('p', { class: 'muted small cost-dated' },
            prices.allYours ? 'Costs use your own prices.' : `Costs use orb prices from ${when || 'an unknown date'}${prices.league ? ` (${prices.league})` : ''}${prices.yours ? `, ${prices.yours} of them yours` : ''}.`, ' ',
            h('button', { class: 'link', type: 'button', 'aria-expanded': String(Boolean(l.prices)), onclick: () => { l.prices = !l.prices; refresh(); } }, l.prices ? 'Hide the prices' : 'Change prices'))
        : null,
      prices && prices.stale
        ? h('p', { class: 'small snapshot-warn' }, prices.otherLeague ? `Those prices are from another league, not ${state.settings.league}. Put in what the Currency Exchange shows now.` : 'Those prices are more than three weeks old. Put in what the Currency Exchange shows now.')
        : null,
      l.prices && prices ? pricesEditor(prices) : null,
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
      h('p', { class: 'muted small' }, 'Path of Exile 2 does not publish how likely each Modifier is, so Rook shows what can roll, not the odds. Craft of Exile collects the odds from players’ crafts.'),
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
      h('p', { class: 'plan-why' }, 'Start from a plain (white) ', h('strong', null, n.base), n.itemLevel ? `, Item Level ${n.itemLevel} or more: one dropped in the areas you are in now will do, or buy one cheaply.` : '.'),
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
            h('li', null, 'Ctrl+Alt+C is the game’s own key for copying an item with its Prefix and Suffix details (Ctrl+C copies it without them). Rook presses nothing for you, with one exception you have to switch on: the one-key way (Settings), where one press of his key sends the game’s own copy key, once. Otherwise he only reads what the game copies.'),
            h('li', null, 'The game must have the keyboard. Clicking Rook’s windows leaves it with the game, but typing in one of his text fields borrows it: press Enter or Esc, or click once in the game.'),
            h('li', null, 'The pointer must be over the item when you press the keys, with the item’s description showing.'),
            h('li', null, 'Copying the same unchanged item twice looks the same to Rook as one copy. Press “Check the clipboard now”, or switch on “Notice the same item copied twice” in Settings.'),
            h('li', null, 'Still nothing? Press “Check the clipboard now” straight after copying. It says whether the game copied anything at all.'),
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
      UI.append(body, [
        h('div', { class: 'coach-views' }, UI.segmented({
          label: 'What the coach shows',
          options: [{ id: 'item', label: 'The item you copied' }, { id: 'next', label: 'What to craft next' }],
          value: view,
          onPick: (id) => { l.view = id; UI.refreshPanel('coach'); },
        })),
        view === 'item' ? itemPlan(state, panel) : nextBlock(state),
        costFooter(state, panel),
        view === 'item' && detailOn ? detailBlock(state, panel) : null,
        h('div', { class: 'row coach-foot' },
          view === 'item' && coach.plan && coach.plan.detail
            ? h('button', { class: 'link', type: 'button', onclick: () => UI.run('settings.set', { show: { craftDetail: !detailOn } }) }, detailOn ? 'Hide the detail' : 'Show the detail: tiers and what can roll')
            : null,
          h('button', { class: 'link', type: 'button', onclick: () => UI.run('open.craftOfExile') }, 'Open Craft of Exile'),
        ),
        help(panel),
      ]);
    },
  });
})();
