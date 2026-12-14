'use strict';

/**
 * Gear checker window.
 *
 * It is laid out the way the game lays out the same things, so there is
 * nothing new to learn: your gear sits in the shape of the Inventory, an item
 * reads like its description in game, and a listing has the buttons the trade
 * site gives it.
 *
 * A few rules hold everywhere in it:
 *   - One thing at a time is in the ember colour: the next step.
 *   - What Rook knows (your build, your sign-in) is said in a sentence at the
 *     top, with "Change" beside it. The controls stay folded away until asked for.
 *   - Search options are a sentence too ("Up to 20 Exalted Orbs. Instant
 *     Buyout and In Person listings."), not a wall of fields.
 *   - A problem is said where it happened, with the way out next to it.
 */
(function () {
  const UI = window.RookUI;
  const { h } = UI;
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const TABS = [
    { id: 'find', label: 'Upgrades' },
    { id: 'compare', label: 'Compare' },
    { id: 'guide', label: 'Follow a build' },
    { id: 'weights', label: 'Stat weights' },
  ];
  const SORTS = [
    { id: 'value', label: 'Best value' },
    { id: 'gain', label: 'Biggest upgrade' },
    { id: 'price', label: 'Cheapest' },
  ];
  const LIST_LIMIT = 30;
  const UNIQUE_LIMIT = 6; // uniques set apart under a search: enough to choose from, not a second list
  const LOW_LEVEL = 20; // up to here the trade site has little for sale, and Rook says so
  const WHO_SELLS = {
    available: 'Instant Buyout and In Person listings',
    securable: 'Instant Buyout listings only',
    online: 'In Person listings, seller online',
    any: 'Every listing, sellers offline included',
  };

  // Chart colours, checked against the window's surface (#0e171c): the accent
  // sits in the lightness band with enough chroma to read as a colour, and the
  // grey is there to recede.
  // (In the stone and bronze dress the accent is its gold, the same as the mark on a listing's row and in the legend.)
  const CHART = {
    feather: { accent: '#22a6ab', other: '#6f7d83', grid: '#1d2a30', axis: '#2d3f47', surface: '#0e171c', ink: '#ece5d3', muted: '#9fb0a7' },
    exile: { accent: '#c9a565', other: '#7b7468', grid: '#2a251d', axis: '#3d3529', surface: '#131110', ink: '#ebe2cc', muted: '#b5a98f' },
  };
  // With a hue chosen on the colour wheel (Settings), the chart takes that hue too.
  const C = new Proxy({}, {
    get: (_, key) => {
      const hue = UI.state && UI.state.settings ? UI.state.settings.tint : null;
      if (!Number.isFinite(hue)) return CHART.exile[key];
      const { rgb, hex } = UI.theme;
      return { accent: hex(rgb(hue, 48, 59)), other: hex(rgb(hue, 8, 45)), grid: hex(rgb(hue, 18, 14)), axis: hex(rgb(hue, 19, 20)), surface: hex(rgb(hue, 9, 7)), ink: hex(rgb(hue, 44, 86)), muted: hex(rgb(hue, 20, 63)) }[key];
    },
  });

  // ---------------------------------------------------------------- helpers

  /** Whether a part of the window is switched on (Settings; a preset sets most of these). */
  const shows = (state, part) => Boolean(state.settings.show && state.settings.show[part]);
  /** The tabs there are now: Guide and Stat weights can be switched off. */
  const tabsNow = (state) => TABS.filter((t) => (t.id !== 'weights' || shows(state, 'weights')) && (t.id !== 'guide' || shows(state, 'guide')));

  function svg(tag, attrs, ...children) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [name, value] of Object.entries(attrs || {})) {
      if (value === null || value === undefined || value === false) continue;
      el.setAttribute(name, String(value));
    }
    for (const child of children.flat()) {
      if (child === null || child === undefined || child === false) continue;
      el.appendChild(child instanceof Node ? child : document.createTextNode(String(child)));
    }
    return el;
  }

  const num = (n) => (Math.abs(n) >= 100 ? String(Math.round(n)) : String(Math.round(n * 10) / 10));

  function gainText(p) {
    if (p.gainPct !== null && p.gainPct !== undefined) return `${p.gainPct > 0 ? '+' : ''}${p.gainPct}%`;
    return `${p.gain > 0 ? '+' : ''}${num(p.gain)}`;
  }

  /**
   * How much better a listing is, as the player's preset wants it said. With the numbers out of sight
   * (Simple) it is a word, and the number is there for a pointer resting on it; otherwise the number.
   * "Better" always means: better for your build, by your stat weights, than the piece you wear there.
   */
  function gainSay(state, p) {
    const number = gainText(p);
    const meaning = 'How much more this piece is worth to your build than the one you wear in the slot, by your stat weights.';
    // It scores higher but would switch something off: said so, in every preset, with what on hover.
    if ((p.gates || []).length) return { text: 'Not yet', title: p.gates[0].text };
    if (shows(state, 'scores')) return { text: number, title: meaning };
    const pct = p.gainPct;
    const text = pct === null || pct === undefined ? (p.gain > 0 ? 'Fills the slot' : 'Not better')
      : pct >= 25 ? 'Clear upgrade' : pct >= 10 ? 'Upgrade' : pct > 0 ? 'Small upgrade' : 'Not better';
    return { text, title: `${number}. ${meaning}` };
  }

  function itemName(item) {
    if (!item) return '';
    return item.name && item.name !== item.baseType ? `${item.name}, ${item.baseType}` : item.baseType || item.name || 'Item';
  }

  function local(panel) {
    const l = panel.local;
    if (!l.selected) l.selected = {};
    if (!l.open) l.open = {};
    if (!l.sort) l.sort = 'value';
    if (l.upgradesOnly === undefined) l.upgradesOnly = true;
    if (!l.view) l.view = 'slot';
    return l;
  }

  function refresh() {
    UI.refreshPanel('gear');
  }

  function niceStep(span, count) {
    const raw = span / Math.max(1, count);
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const unit = raw / mag;
    return (unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 5 ? 5 : 10) * mag;
  }

  function ticksLinear(lo, hi, count) {
    if (!(hi > lo)) return [lo];
    const step = niceStep(hi - lo, count);
    const out = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-6; v += step) out.push(Math.round(v * 1e6) / 1e6);
    return out;
  }

  function ticksLog(lo, hi) {
    const out = [];
    for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++) {
      for (const m of [1, 2, 5]) {
        const v = m * Math.pow(10, e);
        if (v >= lo * 0.999 && v <= hi * 1.001) out.push(v);
      }
    }
    // Too many to fit: keep the powers of ten.
    return out.length > 7 ? out.filter((v) => Math.abs(Math.log10(v) - Math.round(Math.log10(v))) < 1e-9) : out;
  }

  /** "!corrupted, life": words to keep, and !words to hide. */
  function parseFilter(text) {
    const keep = [];
    const hide = [];
    for (const raw of String(text || '').split(',')) {
      const term = raw.trim().toLowerCase();
      if (!term) continue;
      if (term.startsWith('!')) {
        if (term.length > 1) hide.push(term.slice(1).trim());
      } else {
        keep.push(term);
      }
    }
    return { keep, hide };
  }

  function haystack(p) {
    const item = p.item || {};
    const flags = [];
    if (item.flags && item.flags.corrupted) flags.push('corrupted');
    if (p.instantBuyout) flags.push('instant buyout');
    return [item.name, item.baseType, item.rarity, ...flags, ...(item.mods || []).flatMap((g) => g.lines)].filter(Boolean).join('\n').toLowerCase();
  }

  function visiblePoints(result, l, all) {
    const { keep, hide } = parseFilter(l.filterText);
    return result.points.filter((p) => {
      if (!all && l.upgradesOnly && !p.upgrade) return false;
      if (l.hideCorrupted && p.item && p.item.flags && p.item.flags.corrupted) return false;
      if (l.buyoutOnly && !p.instantBuyout) return false;
      if (!keep.length && !hide.length) return true;
      const text = haystack(p);
      return keep.every((t) => text.includes(t)) && !hide.some((t) => text.includes(t));
    });
  }

  function sorted(points, sort) {
    const list = points.slice();
    const last = (v) => (v === null || v === undefined ? -Infinity : v);
    // A unique listed after the upgrades that fit the build stays after them however the list is ordered by worth.
    // (By price is by price: the cheapest is the cheapest.)
    const held = (a, b) => Number(Boolean(a.after)) - Number(Boolean(b.after));
    if (sort === 'gain') list.sort((a, b) => held(a, b) || b.gain - a.gain);
    else if (sort === 'price') list.sort((a, b) => (Number(a.cost === null) - Number(b.cost === null)) || (a.cost === null ? 0 : a.cost - b.cost) || b.gain - a.gain);
    else list.sort((a, b) => held(a, b) || last(b.value) - last(a.value) || b.gain - a.gain);
    return list;
  }

  // ------------------------------------------------- what Rook knows (top)

  function who(build) {
    const c = build && build.character;
    if (!c) return null;
    return [c.ascendancy || c.className, c.level ? `level ${c.level}` : null].filter(Boolean).join(', ') || null;
  }

  function importedText(r) {
    if (!r) return '';
    const warn = r.warnings && r.warnings.length ? ` ${r.warnings[0]}` : '';
    return `${r.update ? 'Build updated' : 'Build imported'}: ${UI.plural(r.slots, 'item')} read.${warn}`;
  }

  /** Run a build command; a failure stays in the window, beside the buttons, until the next try. */
  async function buildCommand(panel, command, payload) {
    const l = local(panel);
    l.buildBusy = true;
    refresh();
    try {
      const r = await UI.call(command, payload);
      l.buildError = null;
      if (r) {
        l.open.build = false;
        UI.notice(importedText(r), 'ok');
      }
    } catch (err) {
      l.buildError = err.message;
    }
    l.buildBusy = false;
    refresh();
  }

  function loadFiles(panel, again) {
    const l = local(panel);
    if (l.files && !again) return;
    l.files = { loading: true, dir: null, files: [] };
    UI.call('build.files')
      .then((r) => { l.files = { loading: false, dir: (r && r.dir) || null, files: (r && r.files) || [] }; })
      .catch(() => { l.files = { loading: false, dir: null, files: [] }; })
      .then(refresh);
  }

  /** The ways to give Rook a build, easiest first. */
  function buildSources(state, panel) {
    const l = local(panel);
    loadFiles(panel);
    const files = l.files || { loading: true, files: [] };
    const source = state.build && state.build.source;
    const following = source && source.kind === 'file' ? source.path : null;
    const shown = l.allFiles ? files.files : files.files.slice(0, 4);
    // With no saved builds to offer and nothing waiting, the clipboard is the next step.
    const clipFirst = !state.build && !state.pendingBuild && !files.loading && !files.files.length;

    const typed = state.build && state.build.typed;
    return h('div', { class: 'sources' },
      l.buildError ? h('p', { class: 'box box-warn', role: 'alert' }, l.buildError) : null,
      // The quick way first: no other program, a minute with the character sheet.
      !state.build || typed
        ? [h('h3', { class: 'section-title' }, typed ? 'Your numbers' : 'Type in your numbers'), UI.typedForm(state, refresh),
           h('p', { class: 'muted small' }, 'Path of Building, below, reads your gear and skills too. Set-up takes about ten minutes.')]
        : null,

      h('h3', { class: 'section-title' }, 'The build you follow in game'),
      UI.planPicker(state, refresh),

      h('h3', { class: 'section-title' }, 'Follow a saved build'),
      h('p', { class: 'small' }, 'Rook reads the file Path of Building saves, again each time you save there (Ctrl+S).'),
      h('p', { class: 'small' }, h('button', { class: 'link', type: 'button', onclick: () => UI.openPanel('pob') }, 'New to Path of Building? Set it up step by step')),
      files.loading
        ? h('p', { class: 'muted small' }, 'Looking in Path of Building’s folder.')
        : shown.length
          ? h('ul', { class: 'files' }, shown.map((f) =>
              h('li', null, h('button', {
                class: `file${f.path === following ? ' is-on' : ''}`,
                type: 'button',
                disabled: Boolean(l.buildBusy),
                'aria-pressed': String(f.path === following),
                onclick: () => buildCommand(panel, 'build.follow', f.path),
              },
                h('span', { class: 'file-name' }, f.name),
                h('span', { class: 'file-when' }, [f.folder || null, f.path === following ? 'following' : `saved ${UI.ago(f.at)}`].filter(Boolean).join(', ')),
              )),
            ))
          : h('p', { class: 'muted small' }, 'No saved builds in Documents, Path of Building (PoE2), Builds. Kept elsewhere? Choose the file.'),
      h('div', { class: 'row' },
        !l.allFiles && files.files.length > shown.length ? h('button', { class: 'link', type: 'button', onclick: () => { l.allFiles = true; refresh(); } }, `Show all ${files.files.length}`) : null,
        h('button', { class: 'link', type: 'button', disabled: Boolean(l.buildBusy), onclick: () => buildCommand(panel, 'build.pick') }, 'Choose a file'),
        h('button', { class: 'link', type: 'button', onclick: () => loadFiles(panel, true) }, 'Look again'),
      ),

      h('h3', { class: 'section-title' }, 'Or bring a code across'),
      h('p', { class: 'small' }, 'In Path of Building: Import/Export Build, Generate, then Copy. Then press the button below. (Share copies a link, not the build.)'),
      h('div', { class: 'row' },
        h('button', { class: `btn${clipFirst ? ' btn-primary' : ''}`, type: 'button', disabled: Boolean(l.buildBusy), onclick: () => buildCommand(panel, 'build.importClipboard') }, 'Import from the clipboard'),
        h('button', { class: 'link', type: 'button', 'aria-expanded': String(Boolean(l.pasteOpen)), onclick: () => { l.pasteOpen = !l.pasteOpen; refresh(); } }, l.pasteOpen ? 'Hide the paste box' : 'Paste it by hand'),
      ),
      l.pasteOpen
        ? h('div', { class: 'import' },
            h('label', { for: 'pob-code' }, 'Path of Building code'),
            h('textarea', { id: 'pob-code', rows: '3', spellcheck: 'false', placeholder: 'Click here, then press Ctrl+V', oninput: (e) => { l.code = e.target.value; } }, l.code || ''),
            h('div', { class: 'row' }, h('button', { class: 'btn btn-small', type: 'button', onclick: async () => { await buildCommand(panel, 'build.import', l.code || ''); if (!l.buildError) { l.code = ''; l.pasteOpen = false; refresh(); } } }, 'Import this code')),
          )
        : null,

      state.build
        ? h('div', { class: 'row sources-foot' },
            following ? h('button', { class: 'link', type: 'button', onclick: () => UI.run('build.unfollow') }, 'Stop following the file') : null,
            h('button', { class: 'link', type: 'button', onclick: () => { l.open.build = false; UI.run('build.forget'); } }, 'Forget this build'),
          )
        : [
            h('div', { class: 'row' }, h('button', { class: 'link', type: 'button', disabled: Boolean(l.buildBusy), onclick: () => buildCommand(panel, 'build.sample') }, 'Or try a sample build first')),
          ],
    );
  }

  function tradeSettings(state, panel) {
    const l = local(panel);
    const t = state.trade;
    const signedIn = t.auth && t.auth.signedIn === true;
    if (t.available && !t.leagues.length && !l.leaguesAsked) {
      l.leaguesAsked = true;
      UI.call('trade.leagues').catch(() => {});
    }
    const leagueOptions = t.leagues.length ? t.leagues.map((x) => ({ id: x.id, label: x.text })) : [{ id: state.settings.league, label: state.settings.league }];
    if (!leagueOptions.some((o) => o.id === state.settings.league)) leagueOptions.unshift({ id: state.settings.league, label: state.settings.league });
    const inRook = state.settings.tradeIn !== 'browser';

    return h('div', { class: 'sources' },
      UI.fieldRow('Account',
        h('div', { class: 'row' },
          h('span', null, signedIn ? 'Signed in on pathofexile.com' : 'Not signed in'),
          signedIn
            ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => UI.run('auth.signOut') }, 'Sign out')
            : h('button', { class: 'btn btn-small', type: 'button', title: 'Opens the official login page in its own window', onclick: () => UI.run('auth.signIn') }, 'Sign in'),
          signedIn ? null : h('button', { class: 'link', type: 'button', onclick: () => UI.run('auth.check') }, 'Check again'),
          UI.help('Signing in happens on the official site, in its own window. If you sign in there through Steam, Epic or another service, that service’s own page shows in the same window; its title says which site you are on. Rook never sees your password. The site’s session cookie is kept in Rook’s data folder on this computer and is only ever sent back to pathofexile.com.', 'signing in'),
        ),
        signedIn
          ? 'The trade site ranks listings by your stat weights, and Travel to Hideout works.'
          : 'Signed out, Rook still searches and scores the listings himself. Only a signed-in account can travel to a seller.'),
      UI.fieldRow('League', UI.picker({
        label: 'League',
        value: state.settings.league,
        options: leagueOptions,
        open: Boolean(l.open.league),
        onToggle: (open) => { l.open.league = open; refresh(); },
        onPick: (id) => { l.open.league = false; UI.run('settings.set', { league: id }); },
      }), t.leagueKnown === false ? `“${state.settings.league}” is no longer in the trade site’s leagues. Pick the one you play in.` : null),
      UI.fieldRow('Listings open in',
        UI.segmented({ label: 'Where trade site pages open', options: [{ id: 'rook', label: 'Rook’s window' }, { id: 'browser', label: 'My browser' }], value: inRook ? 'rook' : 'browser', onPick: (id) => UI.run('settings.set', { tradeIn: id }) }),
        inRook ? 'A window of Rook’s that shows only pathofexile.com, signed in with him.' : 'Your own browser, with whichever account is signed in there.'),
    );
  }

  /** What Rook knows, in two sentences, each with its controls folded behind "Change". */
  function statusHeader(state, panel, forcedBuild) {
    const l = local(panel);
    const b = state.build;
    const source = b && b.source;
    const t = state.trade;
    const signedIn = t.auth && t.auth.signedIn === true;
    const pending = state.pendingBuild;

    const plan = state.plan;
    let buildText;
    if (!b) {
      // A build file is a plan, not a character: it is named, and the numbers are still asked for.
      buildText = plan ? h('span', null, h('strong', null, plan.title), '. Your numbers are not in yet.') : h('span', { class: 'is-missing' }, 'No build yet.');
    } else if (source && source.kind === 'file') {
      buildText = [h('strong', null, who(b) || 'Imported'), `. Following “${source.name}”, read ${UI.ago(source.at) || 'earlier'}.`];
    } else if (b.typed) {
      const when = UI.ago(b.typed.at);
      buildText = [h('strong', null, who(b) || 'Your numbers'), `. Typed in${when ? ` ${when}` : ''}. Update them when your gear changes.`];
    } else if (source && source.kind === 'sample') {
      buildText = [h('strong', null, who(b) || 'A sample'), '. A made-up build to look around with. Replace it with yours.'];
    } else {
      const when = UI.ago((source && source.at) || b.importedAt);
      buildText = [h('strong', null, who(b) || 'Imported'), `. From a code${when ? `, imported ${when}` : ''}.`];
    }
    // The skill the damage weights are fitted to, so a wrong one is seen (it is set in Path of Building's Main Skill box).
    if (b && b.mainSkill && Array.isArray(buildText)) {
      buildText.push(h('span', { class: 'muted', title: 'The skill Path of Building works your damage out for. Rook gives no weight to Modifiers that raise skills of another kind. To change it, choose it in Path of Building’s Main Skill box and save.' },
        b.mainSkill.known ? ` Main skill: ${b.mainSkill.name}.` : ` Main skill: ${b.mainSkill.name} (not one Rook knows, so he goes by your weapon).`));
    }

    const toggle = (name) => () => {
      const next = !l.open[name];
      l.open.build = false;
      l.open.trade = false;
      l.open[name] = next;
      if (name === 'build') {
        l.buildError = null;
        if (next) l.files = null; // look in Path of Building's folder afresh each time this opens
      }
      refresh();
    };

    return h('div', { class: 'known' },
      pending
        ? h('div', { class: 'offer', role: 'status' },
            h('p', null, 'A Path of Building code is on your clipboard: ', h('strong', null, pending.who), '.'),
            h('div', { class: 'row' },
              b ? h('button', { class: 'btn btn-primary', type: 'button', title: 'Keep your build as it is and set this one beside it', onclick: () => { l.tab = 'guide'; UI.run('guide.importPending'); refresh(); } }, 'Compare it with mine') : null,
              h('button', { class: `btn${b ? '' : ' btn-primary'}`, type: 'button', title: b ? 'Replace your build with this one' : null, onclick: () => buildCommand(panel, 'build.importPending') }, b ? 'It is my build' : 'Import it'),
              h('button', { class: 'link', type: 'button', onclick: () => UI.run('build.dismissPending') }, 'Not now'),
            ),
          )
        : null,
      // One quiet line for what Rook knows, so the page starts with what to do. The detail is behind each button.
      h('div', { class: 'known-line' },
        h('span', { class: 'known-text', title: b ? 'Your build, as Rook last read it' : null }, b ? [h('strong', null, who(b) || 'Your build'), b.mainSkill && b.mainSkill.known ? ` · ${b.mainSkill.name}` : '', ' · ', h('span', { class: signedIn ? null : 'is-missing' }, signedIn ? 'signed in' : 'not signed in')] : buildText),
        forcedBuild ? null : h('button', { class: `btn btn-small${b ? ' btn-quiet' : ' btn-primary'}`, type: 'button', 'aria-expanded': String(Boolean(l.open.build)), onclick: toggle('build') }, l.open.build ? 'Done' : b ? 'Build' : 'Add a build'),
        h('button', { class: 'btn btn-quiet btn-small', type: 'button', 'aria-expanded': String(Boolean(l.open.trade)), onclick: toggle('trade') }, l.open.trade ? 'Done' : 'Trade site'),
      ),
      // His own lists older than the game: one quiet line, so a missing name is not a mystery.
      state.dataStale ? h('p', { class: 'muted small' }, state.dataStale.text) : null,
      // Which build is followed in game, under the character it is followed with.
      b && plan ? h('p', { class: 'muted small followed-line' }, `${plan.title}.`, plan.leads && plan.mainSkill ? ` Its main skill, as Rook reads it: ${plan.mainSkill}.` : '') : null,
      // With no character yet, how the build followed scales is still said: as the build's, not the character's.
      !b && plan && plan.signals && plan.signals.list.length
        ? h('ul', { class: 'signals-said' },
            plan.signals.list.map((sig) => h('li', null, sig.say)),
            plan.signals.applied ? null : h('li', { class: 'muted' }, 'The stat weights in use are your own (or a guide’s), so Rook has not changed them for this.'))
        : null,
      l.open.build && plan && plan.signals ? plan.signals.held.map((sig) => h('p', { class: 'muted small' }, sig.say)) : null,
      // How the build scales, where that is not the obvious way: said once, here, naming what does it.
      b && b.signals && b.signals.list.length
        ? h('ul', { class: 'signals-said' },
            b.signals.list.map((sig) => h('li', null, sig.say)),
            // Hand-set weights, or a guide's, are left as they are: said, so the lines above are not taken for more than they are.
            b.signals.applied ? null : h('li', { class: 'muted' }, 'The stat weights in use are your own (or a guide’s), so Rook has not changed them for this.'))
        : null,
      l.open.build && b && b.signals && b.signals.unread ? h('p', { class: 'muted small' }, b.signals.unread) : null,
      l.open.build && b ? h('p', { class: 'muted small' }, buildText) : null,
      source && source.problem
        ? h('div', { class: 'box box-warn' },
            h('p', null, source.problem),
            h('div', { class: 'row' }, h('button', { class: 'btn btn-small', type: 'button', onclick: () => buildCommand(panel, 'build.resync') }, 'Try again')),
          )
        : null,
      l.open.build && !forcedBuild ? buildSources(state, panel) : null,
      t.leagueKnown === false ? h('p', { class: 'box box-warn' }, `“${state.settings.league}” is no longer on the trade site’s list of leagues: press Trade site and pick the one you play in.`) : null,
      l.open.trade ? tradeSettings(state, panel) : null,
    );
  }

  function tabBar(panel, state) {
    const l = local(panel);
    const current = l.tab || 'find';
    return h('div', { class: 'tabs', role: 'tablist' }, tabsNow(state).map((t) =>
      h('button', {
        class: `tab${t.id === current ? ' is-on' : ''}`,
        type: 'button',
        role: 'tab',
        'aria-selected': String(t.id === current),
        onclick: () => { l.tab = t.id; refresh(); },
      }, t.label),
    ));
  }

  // --------------------------------------------- your gear, as in the Inventory

  function slotStatus(state, slot) {
    const p = state.trade.progress;
    if (state.trade.busy && p && p.slot === slot.key) return { badge: 'looking', cls: 'is-busy', say: 'searching now' };
    // Something for an empty slot is not a gain over anything: the price is what matters.
    if (slot.best && !slot.item) return { badge: 'found', cls: 'is-gain', say: `something to wear found for ${slot.best.priceText}` };
    if (slot.best) {
      const gain = slot.best.gainPct !== null ? `+${slot.best.gainPct}%` : `+${num(slot.best.gain)}`;
      return { badge: gain, cls: 'is-gain', say: `an upgrade found: ${gain} for ${slot.best.priceText}` };
    }
    if (slot.unused) return { badge: null, cls: '', say: 'not in use' };
    if (slot.searched) return { badge: slot.item ? 'no better' : 'none found', cls: '', say: slot.item ? 'searched, nothing better found' : 'searched, nothing found' };
    // From typed numbers Rook has seen only what was copied to him: a slot he has not seen is not called empty.
    if (!slot.item && state.build && state.build.typed) return { badge: 'not seen', cls: '', say: 'Rook has not seen what you wear here' };
    return { badge: slot.item ? null : 'empty', cls: slot.item ? '' : 'is-gap', say: slot.item ? '' : 'nothing worn, worth filling' };
  }

  function doll(state, panel, current) {
    const l = local(panel);
    const t = state.trade;
    // Empty slots are searched too; a slot that is not in use is left alone.
    const searchable = state.slots.filter((s) => s.category && !s.unused).length;
    // "Read what I'm wearing": while it is on, a tile whose piece has been read this time says so.
    const sweep = state.sweep && state.sweep.on ? state.sweep : null;
    const readNow = (key) => (sweep ? sweep.slots.find((x) => x.key === key && x.read) || null : null);
    const tiles = state.slots.map((s) => {
      const st = readNow(s.key) ? { badge: 'read', cls: 'is-read', say: 'read just now' } : slotStatus(state, s);
      const name = s.item ? itemName(s.item) : s.unused ? 'not in use' : 'empty';
      return h('button', {
        class: `tile tile-${s.key} ${s.item ? UI.rarityClass(s.item.rarity) : 'is-empty'}${s.unused ? ' is-unused' : ''}${s.key === current ? ' is-on' : ''}`,
        type: 'button',
        role: 'radio',
        'aria-checked': String(s.key === current),
        'aria-label': `${s.label}: ${name}${st.say ? `, ${st.say}` : ''}`,
        title: s.unused ? `${s.label}: not in use. ${s.unused.reason}` : `${s.label}: ${name}`,
        onclick: () => { l.slot = s.key; l.view = 'slot'; l.showSlot = true; refresh(); },
      },
        UI.icons.draw(UI.icons.forSlot(s), 2),
        h('span', { class: 'tile-label' }, s.label.replace(' Armour', '')),
        st.badge ? h('span', { class: `tile-badge ${st.cls}` }, st.badge) : null,
        s.kept ? h('span', { class: `tile-key${s.kept.held ? '' : ' is-wanted'}`, title: s.kept.held ? `Kept: ${s.kept.name}` : `The guide wears ${s.kept.name} here` }, s.kept.held ? 'kept' : 'key') : null,
      );
    });
    const sweepHelp = 'Open your character’s inventory in game. Hover one piece you wear and press the copy keys: Rook puts it in its slot by himself. Do the same for each piece, in any order, with no clicks here in between. The first ring you copy is Ring 1, the next Ring 2. Rook does nothing in the game: he only reads what you copy. A piece he says is “not placed” (a weapon from your second set, say) can still be set by hand: press Done, copy it, and choose “I’m wearing this” on the Compare tab. It is over when you press Done, when every slot is read, or ten minutes after you began.';
    const sweepBox = sweep
      ? h('div', { class: 'box box-note sweep-box' },
        h('p', null, `Hover each piece you wear in game and press ${UI.copyKeys(state)} on it, in any order.`, UI.help(sweepHelp, 'reading what you wear')),
        h('p', { class: 'sweep-count', role: 'status' }, h('strong', null, `${sweep.count} of ${sweep.total} read`), sweep.last ? h('span', { class: 'sweep-last' }, sweep.last.text) : null),
        h('button', { class: 'btn btn-small', type: 'button', onclick: () => UI.run('sweep.stop') }, 'Done'))
      : null;
    const sweepStart = sweep || !state.sweep
      ? null
      : h('div', { class: 'row sweep-start' },
        h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => UI.run('sweep.start') }, 'Read what I’m wearing'),
        UI.help(sweepHelp, 'reading what you wear'));
    return h('div', { class: 'gear-side' },
      h('h3', { class: 'section-title doll-title' }, 'Your gear', UI.help('Pick a slot to see what you wear there and look for something better: Rook searches the trade site once, when you press the button, and lists what beats yours for the price. “Check every slot” runs one small search for each slot, empty ones included.', 'the gear search')),
      h('div', { class: 'doll', role: 'radiogroup', 'aria-label': 'Your gear' }, tiles),
      state.checklist ? null : startHint(state, panel),
      sweepBox,
      sweepStart,
      // (One thing at a time: while he reads what is worn, the searches wait.)
      t.busy || sweep
        ? null
        : h('button', { class: 'btn btn-quiet btn-small doll-all', type: 'button', disabled: !t.available || !searchable, onclick: () => UI.run('trade.scoutAll') }, 'Check every slot'),
      t.matrix && shows(state, 'bestBuys') && !sweep
        ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => { l.view = l.view === 'matrix' ? 'slot' : 'matrix'; refresh(); } }, l.view === 'matrix' ? 'Back to one slot' : 'Best buys for a budget')
        : null,
      state.checklist ? null : health(state),
    );
  }

  /** One suggestion for where to look first. */
  function startHint(state, panel) {
    const l = local(panel);
    const s = state.start;
    if (!s) return null;
    const go = () => { l.slot = s.slot; l.view = 'slot'; refresh(); };
    const text = s.kind === 'found' && (s.gainPct === null || s.gainPct === undefined) && !(state.slots.find((x) => x.key === s.slot) || {}).item
      ? `Found for your empty ${s.label}: something to wear for ${s.priceText}.`
      : s.kind === 'found'
      ? `Best find so far: ${s.label}, ${s.gainPct !== null && s.gainPct !== undefined ? `+${s.gainPct}%` : `+${num(s.gain)}`} for ${s.priceText}.`
      : s.kind === 'empty'
        ? `A place to start: your ${s.label} slot is empty.`
        : `A place to start: your ${s.label} is worth the least of your armour and jewellery.`;
    return h('button', { class: 'start-hint', type: 'button', title: `Show ${s.label}`, onclick: go }, text);
  }

  /** Where the build stands on each Resistance, from Path of Building's own totals. */
  function health(state) {
    const hb = state.build && state.build.health;
    if (!hb || !hb.resists.length) return null;
    return h('div', { class: 'health' },
      h('h3', { class: 'section-title' }, `Resistances, maximum ${hb.cap}%`),
      h('ul', null, hb.resists.map((r) =>
        h('li', { class: r.short ? 'is-short' : null },
          h('span', { class: 'health-name' }, r.label.replace(' Resistance', '')),
          h('span', { class: 'health-value num' }, `${r.value}%`),
          h('span', { class: 'health-note' }, r.short ? `${r.short} short` : r.over ? `${r.over} over` : 'at maximum'),
        ),
      )),
    );
  }

  function typeOptions(state, slot) {
    const offhand = ['armour.shield', 'armour.buckler', 'armour.focus', 'armour.quiver'];
    return state.categories
      .filter((c) => (slot.key === 'weapon1' ? c.id.startsWith('weapon.') : slot.key === 'weapon2' ? offhand.includes(c.id) || c.id.startsWith('weapon.') : false))
      .map((c) => ({ id: c.id, label: c.label }));
  }

  /** What is worn in the slot: one line, opening to the item's full description. */
  function worn(state, panel, slot) {
    const l = local(panel);
    if (slot.unused) {
      return h('div', { class: 'box slot-unused' },
        h('p', null, h('strong', null, 'Not in use. '), slot.unused.reason, ' Rook leaves this slot out of searches and the checklist.'),
        h('div', { class: 'row' },
          h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => UI.run('slot.use', { slot: slot.key, use: true }) }, 'I do use this slot'),
          slot.unused.said ? null : h('span', { class: 'muted small' }, 'Rook cannot see your passive tree: if a passive frees this slot, say so here.'),
        ));
    }
    if (!slot.item && state.build && state.build.typed) return null; // not seen is not empty: the note above says what to do
    if (!slot.item) {
      return h('div', { class: 'slot-empty' },
        h('p', null, h('strong', null, 'Nothing in this slot. '), 'Anything you can wear here is an upgrade: take the cheapest that fits.'),
        h('p', { class: 'muted small' },
          'Empty on purpose (a passive that needs it empty, say)? ',
          h('button', { class: 'link', type: 'button', onclick: () => UI.run('slot.use', { slot: slot.key, use: false }) }, 'Tell Rook you do not use it'),
          '.'),
      );
    }
    const open = Boolean(l.open.worn);
    return h('div', { class: 'worn' },
      h('button', { class: 'worn-line', type: 'button', 'aria-expanded': String(open), title: open ? 'Hide its Modifiers' : 'Show its Modifiers', onclick: () => { l.open.worn = !open; refresh(); } },
        h('span', { class: `worn-name ${UI.rarityClass(slot.item.rarity)}` }, itemName(slot.item)),
        shows(state, 'scores') ? h('span', { class: 'worn-score' }, `Value ${num(slot.score || 0)}`) : null,
        h('span', { class: 'picker-caret', 'aria-hidden': 'true' }, open ? '▴' : '▾'),
      ),
      open ? UI.itemCard(slot.item, { compact: true }) : null,
      open && shows(state, 'scores') ? valueParts(slot) : null,
      keepLine(slot),
    );
  }

  /** Whether this slot's item is kept out of the hunt for upgrades, with the way to change that. */
  function keepLine(slot) {
    const k = slot.kept;
    const set = (keep) => UI.run('slot.keep', { slot: slot.key, keep });
    if (k) {
      const why = k.source === 'guide'
        ? (k.held ? `${k.name} is a key piece of your guide, so Rook keeps it and only looks for better copies.` : `Your guide wears ${k.name} here, so that is what Rook looks for.`)
        : k.source === 'worn' ? `${k.name} is a unique, so Rook keeps it and only looks for better copies.` : `You asked Rook to keep ${k.name}.`;
      return h('p', { class: 'keep-line' }, h('span', { class: 'chip chip-key' }, k.held ? 'Kept' : 'Key piece'), ' ', why, ' ',
        h('button', { class: 'link', type: 'button', onclick: () => set(k.source === 'kept' ? null : false) }, 'Look for any upgrade instead'));
    }
    if (slot.choice === false) {
      return h('p', { class: 'keep-line muted' }, 'You let this slot be replaced. ', h('button', { class: 'link', type: 'button', onclick: () => set(null) }, 'Keep it again'));
    }
    return null; // offered with the other choices for the slot (see slotView)
  }

  /** What an item's value is made of: each stat, how much of it counts, and what that is worth. */
  function valueParts(slot) {
    const parts = slot.parts || [];
    if (!parts.length) return h('p', { class: 'muted small' }, 'None of its stats have a weight, so it counts for nothing. Give them weight on the Stat weights tab (switch it on in Settings, Advanced, What is shown, if you do not see it).');
    return h('table', { class: 'diffs parts' },
      h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Where its value comes from'), h('th', { scope: 'col', class: 'num' }, 'Counts'), h('th', { scope: 'col', class: 'num' }, 'Weight'), h('th', { scope: 'col', class: 'num' }, 'Value'))),
      h('tbody', null, parts.map((p) =>
        h('tr', null,
          h('th', { scope: 'row' }, p.label),
          h('td', { class: 'num' }, p.of !== null && p.of !== undefined ? `${num(p.value)} of ${num(p.of)}` : num(p.value)),
          h('td', { class: 'num' }, String(Math.round(p.weight * 100) / 100)),
          h('td', { class: 'num' }, num(p.points)),
        ),
      )),
    );
  }

  function budgetControl(state, panel) {
    const l = local(panel);
    const t = state.trade;
    const budget = t.budget;
    const currency = (state.settings.budget && state.settings.budget.currency) || 'exalted';
    return h('div', { class: 'budget' },
      budget
        ? UI.stepper({
            label: 'Budget',
            value: budget.amount,
            min: 1,
            max: 100000,
            stepFor: (v) => (v < 10 ? 1 : v < 50 ? 5 : v < 200 ? 10 : 50),
            onChange: (amount) => UI.run('settings.set', { budget: { amount } }),
          })
        : h('span', { class: 'budget-none' }, 'No limit'),
      UI.picker({
        label: 'Budget currency',
        value: currency,
        options: t.currencies.map((c) => ({ id: c.id, label: c.many })),
        open: Boolean(l.open.currency),
        onToggle: (open) => { l.open.currency = open; refresh(); },
        onPick: (id) => { l.open.currency = false; UI.run('settings.set', { budget: { currency: id } }); },
      }),
      budget
        ? h('button', { class: 'link', type: 'button', onclick: () => UI.run('settings.set', { budget: { amount: null } }) }, 'No limit')
        : h('button', { class: 'link', type: 'button', onclick: () => UI.run('settings.set', { budget: { amount: 20 } }) }, 'Set a budget'),
    );
  }

  /** The search, said as a sentence. The fields behind it open on "Change". */
  function searchOptions(state, panel, slot) {
    const l = local(panel);
    const t = state.trade;
    const types = typeOptions(state, slot);
    const typeLabel = (state.categories.find((c) => c.id === slot.category) || {}).label;
    const needsType = Boolean(types.length && !slot.category);
    const open = Boolean(l.open.options) || needsType;
    const budget = t.budget;
    const currency = budget ? t.currencies.find((c) => c.id === budget.currency) : null;
    const price = budget ? `Up to ${num(budget.amount)} ${currency ? (budget.amount === 1 ? currency.one : currency.many) : budget.currency}` : 'Any price';
    const sentence = `${types.length && typeLabel ? `${typeLabel}. ` : ''}${price}. ${WHO_SELLS[state.settings.tradeStatus] || WHO_SELLS.available}.`;

    return h('div', { class: 'search-opts' },
      h('div', { class: 'opts-line' },
        h('span', { class: 'opts-text' }, needsType ? 'Choose what to look for in this slot.' : sentence),
        needsType ? null : h('button', { class: 'btn btn-quiet btn-small', type: 'button', 'aria-expanded': String(open), onclick: () => { l.open.options = !open; refresh(); } }, open ? 'Done' : 'Change'),
      ),
      open
        ? h('div', { class: 'opts-fields' },
            types.length
              ? UI.fieldRow('Look for', UI.picker({
                  label: 'Item type',
                  value: slot.category,
                  options: types,
                  placeholder: 'Choose an item type',
                  open: Boolean(l.open.type) || needsType,
                  onToggle: (o) => { l.open.type = o; refresh(); },
                  onPick: (id) => { l.open.type = false; UI.run('slot.category', { slot: slot.key, category: id }); },
                }))
              : null,
            UI.fieldRow('Budget', budgetControl(state, panel)),
            UI.fieldRow('Sold by', UI.picker({
              label: 'Listings',
              value: state.settings.tradeStatus,
              options: t.statusOptions.map((o) => ({ id: o.id, label: o.label })),
              open: Boolean(l.open.status),
              onToggle: (o) => { l.open.status = o; refresh(); },
              onPick: (id) => { l.open.status = false; UI.run('settings.set', { tradeStatus: id }); },
            })),
          )
        : null,
    );
  }

  function progressRow(state) {
    const p = state.trade.progress || {};
    const where = p.label ? `${p.label}: ` : '';
    const step = p.step || 'Searching';
    const count = p.passes ? ` (search ${p.pass} of ${p.passes})` : '';
    return h('div', { class: 'progress', role: 'status' },
      h('span', { class: 'progress-dot', 'aria-hidden': 'true' }),
      h('span', { class: 'progress-text' }, `${where}${step}${count}. ${UI.plural(p.found || 0, 'listing')} so far.`),
      h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => UI.run('trade.stop') }, 'Stop'),
    );
  }

  function actionRow(state, slot, result) {
    const t = state.trade;
    if (t.busy) return progressRow(state);
    const ready = t.available && Boolean(slot.category);
    // The ember colour marks the next step. Once there are listings, the next step is one of them.
    const first = !result && !state.pendingBuild;
    return h('div', { class: 'row' },
      h('button', { class: `btn${first ? ' btn-primary' : ''}`, type: 'button', disabled: !ready, onclick: () => UI.run('trade.scout', { slot: slot.key }) }, result ? 'Search again' : slot.kept && slot.kept.unique ? (slot.kept.held ? 'Find better copies' : `Find ${slot.kept.name}`) : 'Find upgrades'),
      h('button', { class: 'link', type: 'button', disabled: !ready, onclick: () => UI.run('trade.browse', slot.key) }, 'Open this search on the trade site'),
      UI.help('“Find upgrades” searches the trade site once and lists here what beats the item you wear, best for the price first. The link beside it has the site run the same search itself and show every listing.', 'the search'),
    );
  }

  // Set when the player chose to search without signing in: the note about signing in then has its place again.
  let skippedSignIn = false;

  function signedOutNote(state, panel) {
    // While the first-trade walkthrough is on its sign-in step, that step says it.
    if (state.settings.tradeIntro !== false && !(state.trade.auth && state.trade.auth.signedIn) && !skippedSignIn && !Object.keys(state.trade.results || {}).length) return null;
    const auth = state.trade.auth || {};
    if (auth.mode === 'weighted') return null;
    const l = local(panel);
    // Signing in has one home on this page, under "Trade site" at the top: signed out, this line says why it matters
    // and opens it. A session the site has stopped honouring is a search going wrong here, so its button stays here.
    return h('div', { class: 'mode-note' },
      h('p', { class: 'small' }, auth.signedIn === true
        ? 'The trade site refused a weighted search this session, so Rook scores the listings himself.'
        : 'Signed in, the trade site ranks listings for your build. Signed out, Rook sorts them himself.'),
      auth.signedIn === true
        ? h('button', { class: 'btn btn-small', type: 'button', title: 'Opens the official login page in its own window', onclick: () => UI.run('auth.signIn') }, 'Sign in again')
        : l.open.trade ? null : h('button', { class: 'link', type: 'button', onclick: () => { l.open.build = false; l.open.trade = true; refresh(); } }, 'Sign in under Trade site'),
    );
  }

  // ------------------------------------------------------------------ chart

  /**
   * Value against price for one slot. Each dot is a listing; the line joins
   * the ones where nothing cheaper is stronger. Hovering finds the nearest
   * dot, so there is no need to land on one exactly.
   */
  function chart(state, panel, slot, result, points, room) {
    const l = local(panel);
    const priced = points.filter((p) => p.cost !== null);
    const width = Math.max(260, room || 400);
    const height = 236;
    const m = { left: 46, right: 16, top: 16, bottom: 40 };
    const pw = width - m.left - m.right;
    const ph = height - m.top - m.bottom;
    const current = result.current;

    const wrap = h('div', { class: 'chart' });
    wrap.appendChild(h('div', { class: 'chart-legend' },
      h('span', { class: 'legend-item' }, h('span', { class: 'legend-key key-frontier', 'aria-hidden': 'true' }), 'Best for the price'),
      h('span', { class: 'legend-item' }, h('span', { class: 'legend-key key-other', 'aria-hidden': 'true' }), 'Other listings'),
    ));
    if (!priced.length) {
      wrap.appendChild(h('p', { class: 'muted chart-empty' }, 'Nothing to plot: no listing here has a price Rook can convert.'));
      return { el: wrap, highlight() {} };
    }

    const costs = priced.map((p) => p.cost);
    const loCost = Math.min(...costs);
    const hiCost = Math.max(...costs);
    const useLog = loCost > 0 && hiCost / loCost >= 30;
    const xLo = useLog ? Math.pow(10, Math.floor(Math.log10(loCost))) : 0;
    const xHi = useLog ? hiCost * 1.15 : Math.max(hiCost * 1.08, 1);
    const xt = useLog ? ticksLog(xLo, xHi) : ticksLinear(xLo, xHi, 5);
    const x = (v) => m.left + (useLog ? (Math.log10(v) - Math.log10(xLo)) / (Math.log10(xHi) - Math.log10(xLo)) : (v - xLo) / (xHi - xLo)) * pw;

    const scores = priced.map((p) => p.score);
    if (current !== null) scores.push(current);
    let yLo = Math.min(...scores);
    let yHi = Math.max(...scores);
    const pad = Math.max(1, (yHi - yLo) * 0.12);
    yLo = Math.max(0, yLo - pad);
    yHi += pad;
    const yt = ticksLinear(yLo, yHi, 4);
    const y = (v) => m.top + (1 - (v - yLo) / (yHi - yLo)) * ph;

    const root = svg('svg', { class: 'chart-svg', width, height, viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': `Value against price for ${UI.plural(priced.length, 'listing')}. The same listings are in the list below.` });

    // grid and axes: hairlines that stay out of the way
    for (const v of yt) {
      root.appendChild(svg('line', { x1: m.left, x2: m.left + pw, y1: y(v), y2: y(v), stroke: C.grid, 'stroke-width': 1 }));
      root.appendChild(svg('text', { x: m.left - 8, y: y(v) + 4, 'text-anchor': 'end', class: 'chart-tick' }, num(v)));
    }
    root.appendChild(svg('line', { x1: m.left, x2: m.left + pw, y1: m.top + ph, y2: m.top + ph, stroke: C.axis, 'stroke-width': 1 }));
    for (const v of xt) {
      if (x(v) < m.left - 1 || x(v) > m.left + pw + 1) continue;
      root.appendChild(svg('text', { x: x(v), y: m.top + ph + 16, 'text-anchor': 'middle', class: 'chart-tick' }, num(v)));
    }
    root.appendChild(svg('text', { x: m.left + pw / 2, y: height - 6, 'text-anchor': 'middle', class: 'chart-title' }, `Price in Exalted Orbs${useLog ? ' (each step is ×10)' : ''}`));
    root.appendChild(svg('text', { x: 4, y: 11, class: 'chart-title' }, 'Value'));

    // the budget, when it falls inside the picture
    const budget = state.trade.budget;
    if (budget) {
      const rate = budget.currency === 'exalted' ? 1 : Number(ratesUsed(state)[budget.currency]);
      const inBase = Number.isFinite(rate) && rate > 0 ? budget.amount * rate : null;
      if (inBase !== null && inBase >= xLo && inBase <= xHi && (!useLog || inBase > 0)) {
        root.appendChild(svg('line', { x1: x(inBase), x2: x(inBase), y1: m.top, y2: m.top + ph, stroke: C.axis, 'stroke-width': 1 }));
        root.appendChild(svg('text', { x: x(inBase) - 4, y: m.top + 10, 'text-anchor': 'end', class: 'chart-note' }, 'Budget'));
      }
    }

    // what you wear now
    if (current !== null) {
      root.appendChild(svg('line', { x1: m.left, x2: m.left + pw, y1: y(current), y2: y(current), stroke: C.ink, 'stroke-opacity': 0.5, 'stroke-width': 1 }));
      root.appendChild(svg('text', { x: m.left + pw, y: y(current) + (y(current) > m.top + ph - 16 ? -5 : 13), 'text-anchor': 'end', class: 'chart-note chart-yours' }, `Yours: ${num(current)}`));
    }

    // the frontier line, then the dots (grey first so the accent sits on top)
    const frontier = priced.filter((p) => p.frontier).sort((a, b) => a.cost - b.cost);
    if (frontier.length > 1) {
      root.appendChild(svg('polyline', { points: frontier.map((p) => `${x(p.cost).toFixed(1)},${y(p.score).toFixed(1)}`).join(' '), fill: 'none', stroke: C.accent, 'stroke-opacity': 0.6, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    }
    const dots = new Map();
    const ordered = priced.slice().sort((a, b) => Number(a.frontier) - Number(b.frontier));
    for (const p of ordered) {
      const dot = svg('circle', { cx: x(p.cost).toFixed(1), cy: y(p.score).toFixed(1), r: p.frontier ? 5 : 4, fill: p.frontier ? C.accent : C.other, stroke: C.surface, 'stroke-width': 2, 'paint-order': 'stroke' });
      root.appendChild(dot);
      dots.set(p.id, { p, cx: x(p.cost), cy: y(p.score) });
    }
    const ringSelected = svg('circle', { r: 9, fill: 'none', stroke: C.ink, 'stroke-width': 2, visibility: 'hidden' });
    const ringHover = svg('circle', { r: 9, fill: 'none', stroke: C.ink, 'stroke-opacity': 0.55, 'stroke-width': 1.5, visibility: 'hidden' });
    root.appendChild(ringSelected);
    root.appendChild(ringHover);

    const tip = h('div', { class: 'chart-tip', role: 'presentation' });
    const move = (ring, id) => {
      const d = dots.get(id);
      if (!d) {
        ring.setAttribute('visibility', 'hidden');
        return null;
      }
      ring.setAttribute('cx', d.cx.toFixed(1));
      ring.setAttribute('cy', d.cy.toFixed(1));
      ring.setAttribute('visibility', 'visible');
      return d;
    };
    move(ringSelected, l.selected[slot.key]);

    const showTip = (id) => {
      const d = move(ringHover, id);
      if (!d) {
        tip.classList.remove('is-on');
        return;
      }
      UI.clear(tip);
      const tag = result.tags[d.p.id];
      UI.append(tip, [
        h('span', { class: 'tip-value' }, `${gainText(d.p)} value, ${d.p.priceText}`),
        h('span', { class: 'tip-name' }, itemName(d.p.item)),
        tag ? h('span', { class: 'tip-tag' }, tag) : null,
      ]);
      tip.classList.add('is-on');
      const tw = tip.offsetWidth;
      const left = Math.min(width - tw - 2, Math.max(2, d.cx - tw / 2));
      const above = d.cy - tip.offsetHeight - 14;
      tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(above < 0 ? d.cy + 16 : above)}px)`;
    };

    const nearest = (e) => {
      const box = root.getBoundingClientRect();
      const px = ((e.clientX - box.left) / box.width) * width;
      const py = ((e.clientY - box.top) / box.height) * height;
      let best = null;
      let bestD = 44; // the pointer only has to be closest, within reach
      for (const [id, d] of dots) {
        const dist = Math.hypot(d.cx - px, d.cy - py);
        if (dist < bestD) {
          bestD = dist;
          best = id;
        }
      }
      return best;
    };
    root.addEventListener('mousemove', (e) => showTip(nearest(e)));
    root.addEventListener('mouseleave', () => showTip(null));
    root.addEventListener('click', (e) => {
      const id = nearest(e);
      if (!id) return;
      l.selected[slot.key] = id;
      l.reveal = id;
      refresh();
    });

    const plot = h('div', { class: 'chart-plot' }, root, tip);
    wrap.appendChild(plot);
    return { el: wrap, highlight: showTip };
  }

  // ---------------------------------------------------------------- results

  function flags(p) {
    const out = [];
    if (p.item && p.item.flags && p.item.flags.corrupted) out.push('Corrupted');
    out.push(p.instantBuyout ? 'Instant Buyout' : p.online ? 'In Person, seller online' : 'In Person, seller offline');
    return out;
  }

  /**
   * What to do about a listing. The same bar on every listing: the way to buy
   * it first (as the trade site names it), then the way to try it on the build.
   */
  function listingActions(state, panel, slot, p) {
    const l = local(panel);
    const ref = { slot: slot.key, id: p.id };
    const note = (text, done) => { l.feedback = { id: p.id, text, done: Boolean(done) }; refresh(); };
    const act = async (command, done) => {
      try {
        const r = await UI.call(command, ref);
        // The first-trade walkthrough's third step: a seller was gone to (not a listing merely looked at or copied).
        if (command === 'listing.travel' || command === 'listing.whisper') l.tradeWent = true;
        note(typeof done === 'function' ? done(r) : done, true);
      } catch (err) {
        note(err.message, false);
      }
    };
    const opened = (r) => (r && r.where === 'browser' ? 'Opened in your browser.' : 'Opened in Rook’s trade window.');
    const signedIn = state.trade.auth && state.trade.auth.signedIn === true;
    const inRook = state.settings.tradeIn !== 'browser';

    const buy = p.instantBuyout
      ? h('button', { class: 'btn btn-primary', type: 'button', onclick: () => act('listing.travel', 'On your way: the game is taking you to the seller’s hideout.') }, 'Travel to Hideout')
      : p.whisper
        ? h('button', { class: 'btn btn-primary', type: 'button', onclick: () => act('listing.whisper', 'Whisper copied. In game: Enter, Ctrl+V, Enter.') }, 'Copy whisper')
        : h('button', { class: 'btn btn-primary', type: 'button', onclick: () => act('listing.show', opened) }, 'Show on the trade site');
    const hint = p.instantBuyout
      ? 'Takes you to this seller’s hideout, as the trade site’s own button does. The game must be running.'
      : p.whisper
        ? 'An In Person trade: this copies the trade site’s own whisper to paste into the game’s chat.'
        : 'Opens this one listing on the trade site.';
    const said = l.feedback && l.feedback.id === p.id ? l.feedback : null;

    return h('div', { class: 'actions' },
      h('div', { class: 'row' },
        buy,
        UI.help(`${hint} The trade is yours to make.`, 'this button'),
        p.instantBuyout || p.whisper ? h('button', { class: 'link', type: 'button', title: 'Opens this one listing on the trade site.', onclick: () => act('listing.show', opened) }, 'Show on the trade site') : null,
        h('button', { class: 'link', type: 'button', title: 'Copies the item as text Path of Building reads. There, open Items and press Ctrl+V to try it on your build before you buy.', onclick: () => act('listing.copyItem', 'Copied. In Path of Building, open Items and press Ctrl+V to try it on your build.') }, 'Copy for Path of Building'),
      ),
      said ? h('p', { class: `actions-said${said.done ? ' is-done' : ''}`, role: 'status' }, said.text) : null,
      p.instantBuyout && !signedIn
        ? h('p', { class: 'small' }, 'The trade site only takes a signed-in account to a hideout. ', h('button', { class: 'link', type: 'button', onclick: () => UI.run('auth.signIn') }, 'Sign in'))
        : null,
    );
  }

  /** What an item changes on the character, most of it first: gains in green, losses in red. */
  function changeLine(headline, most, cls) {
    const list = (headline || []).filter((d) => d.diff).slice(0, most);
    if (!list.length) return null;
    const rest = (headline || []).filter((d) => d.diff).length - list.length;
    return h('span', { class: cls || 'changes' },
      list.map((d) => h('span', { class: d.diff > 0 ? 'gain' : 'loss' }, `${d.diff > 0 ? '+' : '−'}${num(Math.abs(d.diff))}${d.unit} ${d.label}`)),
      rest > 0 ? h('span', { class: 'muted' }, `and ${rest} more`) : null,
    );
  }

  function listingDetail(state, panel, slot, p) {
    const diffs = (p.headline || []).slice(0, 8).map((d) =>
      h('tr', null,
        h('th', { scope: 'row' }, d.label),
        h('td', { class: 'num' }, `${num(d.from)}${d.unit}`),
        h('td', { class: 'num' }, `${num(d.to)}${d.unit}`),
        h('td', { class: `num ${d.diff > 0 ? 'gain' : 'loss'}` }, `${d.diff > 0 ? '+' : ''}${num(d.diff)}${d.unit}`),
      ),
    );
    // Laid out as the trade site lays a listing out: the item's own lines first, then what is said of it,
    // then the way to buy. The row above already gives its name, its price and what it changes, so none
    // of those is repeated; the stat-by-stat table is one press away.
    const reasons = [...(p.fits || []).map((f) => f.text), ...(p.notes || [])];
    return h('div', { class: 'listing-detail' },
      UI.itemCard(p.item, { compact: true, bare: true }),
      p.unique ? h('p', { class: 'box box-note' }, 'A unique: Rook scores only its ordinary stats, not the Modifiers only it has. Read those before you decide.') : null,
      // Every gate is said (each is also among the warnings, which is then left out: said once).
      (p.gates || []).map((g, i) => h('p', { class: 'box box-warn' }, i === 0 ? h('strong', null, 'Not an upgrade yet: ') : null, g.text)),
      (p.warnings || []).filter((w) => !(p.gates || []).some((g) => g.same === w)).map((w) => h('p', { class: 'box box-warn' }, w)),
      (p.survival || []).length ? h('ul', { class: 'survival' }, p.survival.map((line) => h('li', { class: line.tone === 'gain' ? 'gain' : 'loss' }, line.text))) : null,
      // Say why, once: the first reason in view, the others with the table.
      reasons.length ? h('p', { class: 'listing-why' }, reasons[0]) : null,
      listingActions(state, panel, slot, p),
      h('p', { class: 'muted small listing-foot' }, [p.seller ? `Seller: ${p.seller}.` : null, flags(p).join('. ') + '.', p.indexed ? `Listed ${UI.ago(p.indexed)}.` : null].filter(Boolean).join(' ')),
      diffs.length || reasons.length > 1
        ? h('details', { class: 'more listing-more' },
            h('summary', null, reasons.length > 1 ? `${UI.plural(reasons.length - 1, 'more reason')}${diffs.length ? ', and yours against this stat by stat' : ''}` : 'Yours against this, stat by stat'),
            reasons.length > 1 ? h('ul', { class: 'listing-reasons' }, reasons.slice(1).map((r) => h('li', null, r))) : null,
            !diffs.length ? null : h('table', { class: 'diffs' },
              h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Stat'), h('th', { scope: 'col', class: 'num' }, 'Yours'), h('th', { scope: 'col', class: 'num' }, 'This'), h('th', { scope: 'col', class: 'num' }, 'Change'))),
              h('tbody', null, diffs),
            ),
          )
        : null,
    );
  }

  function listingRow(state, panel, slot, result, p, api) {
    const l = local(panel);
    const open = l.selected[slot.key] === p.id;
    const tag = result.tags[p.id];
    const verdict = gainSay(state, p);
    const row = h('button', {
      class: `listing${open ? ' is-open' : ''}${p.upgrade ? '' : ' is-worse'}`,
      type: 'button',
      'aria-expanded': String(open),
      data: { id: p.id },
      onclick: () => { l.selected[slot.key] = open ? null : p.id; l.feedback = null; refresh(); },
      onmouseenter: () => api.highlight(p.id),
      onmouseleave: () => api.highlight(null),
    },
      h('span', { class: `listing-key ${p.frontier ? 'key-frontier' : 'key-other'}`, 'aria-hidden': 'true' }),
      h('span', { class: 'listing-name' },
        h('span', { class: UI.rarityClass(p.item && p.item.rarity) }, itemName(p.item)),
        tag ? h('span', { class: 'chip chip-quiet' }, tag) : null,
        // What it brings beyond its score, in a word; the sentence is in the listing's detail.
        (p.fits || []).map((f) => h('span', { class: 'chip chip-quiet chip-fit', title: f.text }, f.kind[0].toUpperCase() + f.kind.slice(1))),
        p.item && p.item.flags && p.item.flags.corrupted ? h('span', { class: 'flag', title: 'Corrupted: it can never be changed again, by any orb' }, 'Corrupted') : null,
      ),
      // A unique that loses on ordinary stats is not called a loss: its worth is in what Rook cannot count.
      p.unique && !p.upgrade
        ? h('span', { class: 'listing-gain num is-unique', title: 'Rook counts only its ordinary stats' }, 'unique')
        : h('span', { class: `listing-gain num ${(p.gates || []).length ? 'is-gated' : p.gain > 0 ? 'gain' : 'loss'}`, title: verdict.title }, verdict.text),
      h('span', { class: 'listing-price num' }, p.priceText),
      changeLine(p.headline, 3, 'listing-changes'),
    );
    // The one thing most often wanted from a listing sits on its row: go to the seller, or copy the whisper.
    // (Both quick buttons go to a seller, so a success here is the first-trade walkthrough's third step done.)
    const say = (text, done) => { if (done) l.tradeWent = true; l.selected[slot.key] = p.id; l.feedback = { id: p.id, text, done }; refresh(); };
    const quick = p.instantBuyout
      ? h('button', { class: 'btn btn-quiet btn-small listing-go', type: 'button', title: 'Travel to Hideout: the game takes you to this seller, where you buy the item from their stall', onclick: () => UI.call('listing.travel', { slot: slot.key, id: p.id }).then(() => say('On your way: the game is taking you to the seller’s hideout.', true), (err) => say(err.message, false)) }, 'Travel')
      : p.whisper
        ? h('button', { class: 'btn btn-quiet btn-small listing-go', type: 'button', title: 'Copies a message for the seller (a "whisper"). Paste it into the game’s chat and they invite you to trade', onclick: () => UI.call('listing.whisper', { slot: slot.key, id: p.id }).then(() => say('Whisper copied. In game: Enter, Ctrl+V, Enter.', true), (err) => say(err.message, false)) }, 'Whisper')
        : null;
    // An open listing carries its own way to buy, in full: the short one on the row would only repeat it.
    const go = open ? null : quick;
    return h('li', { class: `listing-item${go ? ' has-go' : ''}${open ? ' is-open' : ''}` }, row, go, open ? listingDetail(state, panel, slot, p) : null);
  }

  function filterRow(panel) {
    const l = local(panel);
    const flip = (name) => () => { l[name] = !l[name]; refresh(); };
    return h('div', { class: 'filters' },
      UI.chipToggle('Upgrades only', l.upgradesOnly, flip('upgradesOnly')),
      UI.chipToggle('Hide Corrupted', l.hideCorrupted, flip('hideCorrupted')),
      UI.chipToggle('Instant Buyout only', l.buyoutOnly, flip('buyoutOnly')),
      h('input', {
        class: 'filter-text',
        type: 'text',
        spellcheck: 'false',
        'aria-label': 'Filter listings by words',
        placeholder: 'Show only listings with a word, such as life',
        title: 'Words to keep, separated by commas. Put ! in front of a word to hide listings that have it.',
        value: l.filterText || '',
        onchange: (e) => { l.filterText = e.target.value; refresh(); },
      }),
    );
  }

  /** The rates in force: the player's own, and Rook's published prices where they set none. */
  function ratesUsed(state) {
    return (state.trade.rates && state.trade.rates.used) || state.settings.rates || {};
  }

  function ratesBox(state, why) {
    const rate = (currency, name) => UI.fieldRow(`1 ${name} is worth`, UI.stepper({
      label: `Exalted Orbs per ${name}`,
      value: Number(state.settings.rates[currency]) || 0,
      min: 0,
      max: 100000,
      stepFor: (v) => (v < 10 ? 1 : v < 100 ? 5 : v < 1000 ? 25 : 100),
      unit: 'Exalted Orbs',
      onChange: (v) => UI.run('settings.set', { rates: { [currency]: v > 0 ? v : null } }),
    }));
    const snap = state.trade.snapshot;
    const live = state.trade.rates || { used: {}, from: {} };
    const unset = !(Number(live.used.divine) > 0) || !(Number(live.used.chaos) > 0);
    // Rook's own published prices fill in for a rate the player has not set, and he says so.
    const filled = [['divine', 'Divine Orb'], ['chaos', 'Chaos Orb']].filter(([id]) => live.from[id] === 'published');
    const using = filled.length
      ? h('p', { class: 'small' }, `Rook is using poe.ninja’s prices for ${live.league}${live.made ? ` (${live.made})` : ''}: ${filled.map(([id, name]) => `1 ${name} for ${num(live.used[id])} Exalted Orbs`).join(', ')}. A figure you put in here is used instead.`)
      : null;
    const when = snap ? new Date(`${snap.asOf}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
    return h('div', { class: 'rates' },
      UI.heading('Exchange rates', `${why ? `${why} ` : ''}Left at 0, Rook uses his published prices for your league when he has them. To use your own, check the Currency Exchange in game and put in what you see.`),
      using,
      rate('divine', 'Divine Orb'),
      rate('chaos', 'Chaos Orb'),
      snap && unset
        ? h('div', { class: 'snapshot' },
            h('p', { class: 'small' }, `A reading from ${when}${snap.league ? ` (${snap.league})` : ''}: 1 Divine Orb for ${snap.rates.divine} Exalted Orbs, 1 Chaos Orb for ${snap.rates.chaos}.`),
            h('button', { class: 'btn btn-small', type: 'button', onclick: () => UI.run('rates.useSnapshot') }, 'Start from these'),
            snap.otherLeague || snap.old
              ? h('p', { class: 'small snapshot-warn' }, snap.otherLeague ? `That was another league, not ${state.settings.league}. Rates start again with every league, so expect these to be well off.` : 'That is more than three weeks old. Rates drift every day.')
              : null,
          )
        : null,
    );
  }

  /** Low enough that the trade site has little to offer: vendors and crafting are worth a mention. */
  function lowLevel(state) {
    return Number.isFinite(state.level) && state.level <= LOW_LEVEL;
  }

  function resultArea(state, panel, slot, result, room) {
    const l = local(panel);
    if (!result) return null;
    const parts = [];
    if (result.error) parts.push(h('p', { class: 'box box-warn' }, result.error));
    if (result.note) parts.push(h('p', { class: 'box box-note' }, result.note));
    if (!result.points.length) {
      if (!result.error) {
        parts.push(h('p', { class: 'box box-note' }, result.partial
          ? 'Waiting for the first listings.'
          : lowLevel(state)
            ? `Nothing came back: few players list gear for level ${state.level}. Try a vendor in town or the Crafting coach. Hover an item you find and press ${UI.copyKeys(state, true)}: Rook says if it beats yours.`
            : 'Nothing came back. Try a bigger budget, or include sellers who are offline.'));
        if (!result.partial && lowLevel(state)) parts.push(vendorLine(state, panel, true));
      }
      return parts;
    }

    // Uniques that do not beat the worn item on the stats Rook counts are set apart, not thrown
    // away: what a unique is worth is mostly in Modifiers of its own, which Rook cannot value.
    // The other filters (Hide Corrupted, Instant Buyout only, the words) apply to them like any listing.
    const aside = visiblePoints(result, l, true).filter((p) => p.unique && !p.upgrade);
    const shown = visiblePoints(result, l);
    // Without the graph the list stands alone; the rows then have nothing to point at.
    const api = shows(state, 'graph') ? chart(state, panel, slot, result, shown, room) : { el: null, highlight() {} };
    if (api.el) parts.push(api.el);

    const hiddenUnpriced = shown.filter((p) => p.cost === null).length;
    if (hiddenUnpriced) {
      parts.push(ratesBox(state, `${UI.plural(hiddenUnpriced, 'listing is', 'listings are')} priced in a currency with no rate set, so ${hiddenUnpriced === 1 ? 'it is' : 'they are'} in the list but not on the graph.`));
    }

    const list = sorted(shown, l.sort);
    const limit = l.showAll ? list.length : LIST_LIMIT;
    parts.push(h('div', { class: 'row row-between list-head' },
      h('h3', { class: 'section-title' }, shown.length ? `${UI.plural(shown.length, 'listing')}${shown.length < result.points.length ? ` of ${result.points.length}` : ''}` : 'No listings match the filters'),
      UI.segmented({ label: 'Order', small: true, options: SORTS, value: l.sort, onPick: (id) => { l.sort = id; refresh(); } }),
    ));
    if (list.length) {
      parts.push(h('ul', { class: 'listings' }, list.slice(0, limit).map((p) => listingRow(state, panel, slot, result, p, api))));
      if (list.length > limit) parts.push(h('button', { class: 'link', type: 'button', onclick: () => { l.showAll = true; refresh(); } }, `Show all ${list.length}`));
    } else if (l.upgradesOnly && result.points.length) {
      parts.push(h('p', { class: 'muted' }, lowLevel(state)
        ? `Nothing listed beats what you wear: few players sell gear at level ${state.level}. Try a vendor in town or the Crafting coach.`
        : 'Nothing here beats what you wear. Turn off “Upgrades only” to see what came back.'));
    }
    if (aside.length && l.upgradesOnly) {
      const cheapest = sorted(aside, 'price').slice(0, UNIQUE_LIMIT);
      parts.push(h('section', { class: 'uniques' },
        UI.heading(`${UI.plural(aside.length, 'unique')} you can wear now`, 'Cheapest first. Rook scores only their ordinary stats: open one and read the Modifiers only it has.'),
        h('ul', { class: 'listings' }, cheapest.map((p) => listingRow(state, panel, slot, result, p, api))),
      ));
    }

    const foot = [];
    foot.push(`${UI.plural(result.fetched, 'listing')} read${result.total > result.fetched ? ` of ${result.total} the site found` : ''}.`);
    if (result.mode === 'weighted') foot.push('Ranked by the trade site with your weights.');
    if (result.at) foot.push(`Searched ${UI.ago(result.at)}.`);
    if (result.mode === 'plain') foot.push('Searched on your heaviest stats, scored on all of them.');
    else if (result.dropped) foot.push(`${UI.plural(result.dropped, 'lighter stat was', 'lighter stats were')} left out of the search, but Rook still scores them.`);
    if (result.unresolved && result.unresolved.length) foot.push(`Not searchable on the trade site: ${result.unresolved.slice(0, 3).join('; ')}${result.unresolved.length > 3 ? '; and more' : ''}.`);
    parts.push(h('p', { class: 'muted small' }, foot.join(' ')));
    return parts;
  }

  /**
   * The search and what it found. Before a search: what will be looked for, and the button. After one the
   * listings are what is wanted, so they come straight after "Search again" (and `intro`, the first-trade
   * walkthrough in Simple, while it is still on), and everything that tunes the
   * search or the list (budget, sellers, the filters, signing in, keeping the item) folds into one row.
   */
  function searchAndResults(state, panel, slot, result, room, intro) {
    const l = local(panel);
    const unavailable = state.trade.available ? null : h('p', { class: 'box box-warn' }, 'Trade searches are not available in this copy of Rook.');
    const keep = !slot.kept && slot.choice !== false && slot.item
      ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => UI.run('slot.keep', { slot: slot.key, keep: true }) }, 'Keep this item instead')
      : null;
    if (!result) {
      return [searchOptions(state, panel, slot), unavailable, actionRow(state, slot, result), intro, signedOutNote(state, panel), keep ? h('div', { class: 'row' }, keep, UI.help('For an item your build needs as it is. Rook stops suggesting replacements for this slot until you say otherwise.', 'Keep this item')) : null];
    }
    const open = l.open.tune === slot.key; // for this slot only: another slot's listings open with their options put away
    const filtering = Boolean(l.hideCorrupted || l.buyoutOnly || l.filterText || !l.upgradesOnly);
    return [
      unavailable,
      state.trade.busy
        ? progressRow(state)
        : h('div', { class: 'row tune-row' },
            h('button', { class: 'btn btn-small', type: 'button', disabled: !(state.trade.available && slot.category), onclick: () => UI.run('trade.scout', { slot: slot.key }) }, 'Search again'),
            h('button', { class: 'btn btn-quiet btn-small', type: 'button', 'aria-expanded': String(open), onclick: () => { l.open.tune = open ? null : slot.key; refresh(); } }, open ? 'Hide the options' : filtering ? 'Search and filter options (some are on)' : 'Search and filter options'),
          ),
      intro,
      open
        ? h('div', { class: 'tune' },
            searchOptions(state, panel, slot),
            filterRow(panel),
            signedOutNote(state, panel),
            h('div', { class: 'row' },
              keep,
              h('button', { class: 'link', type: 'button', disabled: !(state.trade.available && slot.category), title: 'The trade site runs this search itself and shows every listing', onclick: () => UI.run('trade.browse', slot.key) }, 'Open this search on the trade site')),
          )
        : null,
      resultArea(state, panel, slot, result, room),
    ];
  }

  /** One slot: what you wear, the search in a sentence, the next step, then what came back. */
  function slotView(main, state, panel, slot, intro) {
    const result = state.trade.results[slot.key] || null;
    UI.append(main, [
      h('div', { class: 'slot-head' },
        h('h3', { class: 'slot-title' }, slot.label),
        slot.source ? h('span', { class: 'muted small' }, slot.source === 'copied in game' ? 'copied in game' : 'from Path of Building') : null,
        slot.source === 'copied in game' ? h('button', { class: 'link', type: 'button', onclick: () => UI.run('equip.clear', slot.key) }, 'Undo') : null,
      ),
      !slot.item && state.build && state.build.typed
        ? h('p', { class: 'box box-note' }, h('strong', null, 'Rook has not seen what you wear here. '), `Hover it in game, press ${UI.copyKeys(state)}, then choose “I’m wearing this”. If the slot is empty, search away.`)
        : null,
      worn(state, panel, slot),
      planNoteLine(slot),
      carryLine(state, slot),
      // (`intro`: in Simple the first-trade walkthrough comes after the slot's search row, not above the slot.)
      ...(slot.unused ? [intro] : searchAndResults(state, panel, slot, result, main.clientWidth, intro)),
    ]);
  }

  /** A price short enough for a narrow column: "125 Exalted Orbs" is "125 ex". The full words are on the cell's title. */
  function shortPrice(text) {
    return String(text || '').replace(/\s*Exalted Orbs?/, ' ex').replace(/\s*Divine Orbs?/, ' div').replace(/\s*Chaos Orbs?/, ' chaos');
  }

  function matrixTable(state, panel) {
    const mx = state.trade.matrix;
    const l = local(panel);
    const label = (key) => (state.slots.find((s) => s.key === key) || { label: key }).label;
    const jump = (slotKey, dealId) => { l.tab = 'find'; l.view = 'slot'; l.slot = slotKey; l.selected[slotKey] = dealId; l.reveal = dealId; l.upgradesOnly = true; refresh(); };
    return h('div', { class: 'matrix-wrap' },
      h('table', { class: 'matrix' },
        h('thead', null, h('tr', null,
          h('th', { scope: 'col' }, 'Slot'),
          mx.tiers.map((t) => h('th', { scope: 'col', class: 'num', title: `Up to ${t.label}` }, `Up to ${shortPrice(t.label)}`)),
        )),
        h('tbody', null, mx.rows.map((row) =>
          h('tr', null,
            h('th', { scope: 'row' }, label(row.slot)),
            row.cells.map((cell, i) => {
              if (!cell.dealId) return h('td', { class: 'num muted' }, 'none');
              const best = mx.bestPerTier[i] && mx.bestPerTier[i].slot === row.slot && mx.bestPerTier[i].dealId === cell.dealId;
              return h('td', { class: `num${best ? ' is-best' : ''}` },
                h('button', { class: 'cell', type: 'button', title: 'Show this listing', onclick: () => jump(row.slot, cell.dealId) },
                  h('span', { class: 'cell-gain gain' }, cell.gainPct !== null ? `+${cell.gainPct}%` : `+${num(cell.gain)}`),
                  // The column already names the currency; say it again only when this listing is priced in another.
                  h('span', { class: 'cell-price', title: cell.priceText }, cell.currency && cell.currency === mx.tiers[i].currency ? `for ${num(cell.amount)}` : `for ${shortPrice(cell.priceText)}`),
                  best ? h('span', { class: 'chip chip-quiet' }, 'Best buy') : null,
                ),
              );
            }),
          ),
        )),
      ),
    );
  }

  /**
   * What to buy with what there is to spend in all: one listing for each slot
   * at most. Three modest upgrades often beat the one grand one.
   */
  function budgetPlan(state, panel) {
    const l = local(panel);
    const t = state.trade;
    const budget = t.planBudget;
    const plan = t.plan;
    const jump = (pick) => { l.tab = 'find'; l.view = 'slot'; l.slot = pick.slot; l.selected[pick.slot] = pick.id; l.reveal = pick.id; l.upgradesOnly = true; l.feedback = null; refresh(); };
    const currency = (budget && budget.currency) || (state.settings.planBudget && state.settings.planBudget.currency) || 'exalted';
    const name = (id, amount) => { const c = t.currencies.find((x) => x.id === id); return c ? (amount === 1 ? c.one : c.many) : id; };

    return h('div', { class: 'plan' },
      h('div', { class: 'plan-budget' },
        h('span', null, 'With'),
        UI.stepper({
          label: 'What there is to spend in all',
          value: budget ? budget.amount : 0,
          min: 0,
          max: 100000,
          stepFor: (v) => (v < 10 ? 1 : v < 100 ? 10 : v < 1000 ? 50 : 250),
          onChange: (amount) => UI.run('settings.set', { planBudget: { amount: amount > 0 ? amount : null } }),
        }),
        UI.picker({
          label: 'Currency',
          value: currency,
          options: t.currencies.map((c) => ({ id: c.id, label: c.many })),
          open: Boolean(l.open.planCurrency),
          onToggle: (o) => { l.open.planCurrency = o; refresh(); },
          onPick: (id) => { l.open.planCurrency = false; UI.run('settings.set', { planBudget: { currency: id } }); },
        }),
        h('span', null, 'to spend in all, the best buys are:'),
      ),
      !budget
        ? h('p', { class: 'muted' }, 'Set an amount to see what it buys.')
        : !plan
          ? h('p', { class: 'muted' }, 'Nothing to choose from yet. Press “Check every slot” under your gear.')
          : plan.needsRate
            ? h('p', { class: 'box box-note' }, `Say what a ${name(plan.needsRate, 1)} is worth, under Exchange rates below, and Rook can work this out.`)
            : plan.picks.length
              ? [
                  h('ul', { class: 'plan-picks' }, plan.picks.map((p) =>
                    h('li', null, h('button', { class: 'plan-pick', type: 'button', title: 'Show this listing', onclick: () => jump(p) },
                      h('span', { class: 'plan-slot' }, p.label),
                      h('span', { class: `plan-name ${UI.rarityClass(p.rarity)}` }, p.name),
                      h('span', { class: 'num gain' }, p.gainPct !== null && p.gainPct !== undefined ? `+${p.gainPct}%` : `+${num(p.gain)}`),
                      h('span', { class: 'num plan-price' }, p.priceText),
                    )),
                  )),
                  h('p', { class: 'small' }, `That spends ${num(plan.spent)} of ${num(plan.inBase)} Exalted Orbs${plan.inBase !== budget.amount ? ` (${num(budget.amount)} ${name(budget.currency, budget.amount)})` : ''} for ${num(plan.gain)} more value in all. One listing for each slot at most, from the listings found so far.`),
                  (plan.notes || []).map((n) => h('p', { class: 'box box-note' }, n)),
                ]
              : h('p', { class: 'muted' }, 'Nothing found so far fits that budget.'),
    );
  }

  /** Every slot against every budget: where the currency goes furthest. */
  function matrixView(main, state, panel) {
    const l = local(panel);
    UI.append(main, [
      h('div', { class: 'slot-head' },
        h('h3', { class: 'slot-title' }, 'Where your currency goes furthest'),
        h('button', { class: 'link', type: 'button', onclick: () => { l.view = 'slot'; refresh(); } }, 'Back to your gear'),
      ),
      state.trade.busy ? progressRow(state) : null,
      budgetPlan(state, panel),
      state.trade.matrix
        ? [
            UI.heading('Slot by slot', 'Each cell is the biggest gain in value that fits the budget: click one to see the listing. ex is Exalted Orbs, div is Divine Orbs; rest the pointer on a price to read it in full.'),
            matrixTable(state, panel),
          ]
        : h('p', { class: 'muted' }, 'No results yet. Press “Check every slot”.'),
      ratesBox(state, 'The Divine Orb columns appear once you say what a Divine Orb is worth.'),
    ]);
  }

  /**
   * What keeps killing you? The player names the kind of damage; Rook says what that means for their own
   * numbers and leans his searches on the fix (data/killers.json). Asked quietly until answered.
   */
  function killerRow(state, panel, slot, go) {
    const k = state.killer;
    if (!k || !k.kinds || !k.kinds.length || !state.build) return null;
    if (!k.picked) {
      return h('div', { class: 'killer-ask' },
        h('span', { class: 'killer-q' }, 'Dying a lot? What kills you:', UI.help('The game’s Death Recap, shown when you die, names what did it. Pick that here and Rook counts the fix for more in every search, until you say it has stopped.', 'this question')),
        h('div', { class: 'killer-kinds', role: 'group', 'aria-label': 'What keeps killing you' },
          k.kinds.map((kind) => h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => UI.run('killer.set', kind.id) }, kind.label))));
    }
    return h('div', { class: 'box killer' },
      h('p', null, h('strong', null, `What kills you: ${k.picked.label}. `), k.picked.say),
      h('div', { class: 'row' },
        // Only what is so: whether the fix is being counted for more just now, and whether the vendor search asks for it.
        k.picked.counted ? h('span', { class: 'muted small' }, k.picked.inVendor ? `The vendor search below asks for it, and every search counts ${k.picked.name} for more while this is on.` : `Every search counts ${k.picked.name} for more while this is on.`) : null,
        h('button', { class: 'link', type: 'button', onclick: () => UI.run('killer.set', null) }, 'It has stopped')));
  }

  /**
   * The first trade, one step at a time, for someone who has never bought from another player. Only the step
   * to do now is shown; each ticks itself when Rook can see it is done. It stays until the last step is
   * pressed or it is put away.
   */
  function tradeIntro(state, panel) {
    if (state.settings.tradeIntro === false) return null;
    const l = local(panel);
    // In Simple the page has one gold button, and it is the slot's or a listing's: the walkthrough's are plain there.
    const main = UI.isSimple(state) ? '' : ' btn-primary';
    const signedIn = state.trade.auth && state.trade.auth.signedIn === true;
    const found = Object.values(state.trade.results || {}).some((r) => r && r.points && r.points.length);
    const steps = [
      // (Someone who has already searched does not need the sign-in step put above their listings.)
      { done: signedIn || found || Boolean(l.tradeNoSignIn), title: 'Sign in to the trade site',
        body: () => [
          h('p', null, 'Other players sell gear on the official trade site, mostly for Exalted Orbs. Signed in, Rook can take you to a seller.'),
          h('div', { class: 'row' },
            h('button', { class: `btn${main} btn-small`, type: 'button', onclick: () => UI.run('auth.signIn') }, 'Sign in on pathofexile.com'),
            h('button', { class: 'link', type: 'button', onclick: () => { l.tradeNoSignIn = true; skippedSignIn = true; refresh(); } }, 'Search without signing in')),
        ] },
      { done: found, title: 'Search for one piece',
        body: () => [h('p', null, 'Press “Find a fix” in your checklist, or pick a slot and press “Find upgrades”.')] },
      { done: Boolean(l.tradeWent), title: 'Go to the seller',
        body: () => [
          h('p', null, 'Open a listing: the one marked “Best value”, if there is one.'),
          h('p', null, h('strong', null, 'Travel '), signedIn ? 'takes you to the seller’s Hideout: buy the item from the merchant there.' : 'takes you to the seller’s Hideout, where you buy from their merchant. It needs you signed in to the trade site.'),
          h('p', null, h('strong', null, 'Whisper '), 'copies a message. In game press Enter, Ctrl+V, Enter, and wait for the seller to invite you.'),
        ] },
      { done: false, title: 'Put it on and show Rook',
        body: () => [
          h('p', null, state.build && !state.build.typed && state.build.source && state.build.source.kind === 'file'
            ? 'Wear it, then import your character again in Path of Building and save.'
            : `Wear it, hover it, press ${UI.copyKeys(state)}, and choose “I’m wearing this” on the Compare tab.`),
          h('div', { class: 'row' }, h('button', { class: `btn${main} btn-small`, type: 'button', onclick: () => UI.run('settings.set', { tradeIntro: false }) }, 'Done: my first trade')),
        ] },
    ];
    const at = steps.findIndex((step) => !step.done);
    const now = steps[at];
    return h('div', { class: 'box intro first-trade' },
      h('div', { class: 'first-trade-head' },
        h('p', { class: 'first-trade-title' }, `Your first trade: ${now.title[0].toLowerCase()}${now.title.slice(1)}`),
        h('span', { class: 'first-trade-count' }, `Step ${at + 1} of ${steps.length}`)),
      h('div', { class: 'first-trade-dots', 'aria-hidden': 'true' }, steps.map((step, i) => h('span', { class: `first-trade-dot${i < at ? ' is-done' : i === at ? ' is-now' : ''}` }))),
      now.body(),
      h('button', { class: 'link', type: 'button', onclick: () => UI.run('settings.set', { tradeIntro: false }) }, 'I know how to trade: put this away'),
    );
  }

  /** The floor checklist: four lines, pass or fail, and the one next step. */
  /** What the vendor search lights up, in a sentence: what is missing by name, then how many of the build's stats. */
  function vendorLights(v) {
    const needs = v.terms.filter((t) => t.need).map((t) => t.label);
    const likes = v.terms.filter((t) => !t.need);
    const parts = needs.slice();
    if (likes.length === 1) parts.push(likes[0].label);
    else if (likes.length) parts.push(`${likes.length} things your build wants most`);
    return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0] || '';
  }

  /**
   * The vendor search: one button that copies a search string made from the
   * build, and the two keys that use it. `brief` leaves the explanation out.
   */
  function vendorLine(state, panel, brief) {
    const v = state.vendor;
    if (!v || !v.text) return null;
    const l = local(panel);
    const done = l.vendorCopied && Date.now() - l.vendorCopied < 20000;
    const copy = () => UI.call('vendor.copy', {}).then(() => { l.vendorCopied = Date.now(); refresh(); }, (err) => UI.notice(err.message));
    return h('div', { class: `vendor${brief ? ' is-brief' : ''}` },
      brief ? null : h('p', null, h('strong', null, 'At a vendor. '), `Rook can light up what is worth a look: ${vendorLights(v)}.`),
      h('div', { class: 'row' },
        h('button', { class: `btn btn-small${brief ? ' btn-quiet' : ''}`, type: 'button', title: 'Puts a search string on the clipboard. Rook does not type it for you.', onclick: copy }, done ? 'Copied' : 'Copy vendor search'),
        done
          ? h('span', { class: 'small gain', role: 'status' }, 'At the vendor: Ctrl+F, Ctrl+V.')
          : null,
        UI.help(`Puts a search on the clipboard; Rook does not type it for you. At a vendor in town press Ctrl+F, then Ctrl+V: the items worth a look light up. Hover a lit one and press ${UI.copyKeys(state, true)}, and Rook says if it beats yours.`, 'the vendor search'),
      ),
    );
  }

  /**
   * The full check-up, folded away under the checklist: everything else Path of Building's totals say the
   * build still needs. One line says how much there is to fix; the lines open on a press.
   */
  function checkupLines(cu, l) {
    if (!cu || !cu.lines.length) return null;
    const mark = (line) => (line.pass === true ? '✓' : line.pass === false ? '✗' : line.told ? '•' : '?');
    const judged = cu.lines.filter((line) => !('told' in line)).length;
    const summary = cu.failed ? `${cu.failed} more to fix` : !cu.known ? 'not known yet' : cu.known < judged ? `nothing to fix in the ${cu.known} of ${judged} Rook can read` : 'nothing more to fix';
    return h('div', { class: 'checkup' },
      h('button', { class: `link${cu.failed ? ' loss' : ''}`, type: 'button', 'aria-expanded': String(Boolean(l.checkup)), onclick: () => { l.checkup = !l.checkup; refresh(); } },
        l.checkup ? 'Hide the full check-up' : `The full check-up: ${summary}`),
      l.checkup
        ? h('ul', { class: 'check-lines' }, cu.lines.map((line) =>
            h('li', { class: `check-line ${line.pass === true ? 'is-pass' : line.pass === false ? 'is-fail' : 'is-unknown'}` },
              h('span', { class: 'check-mark', 'aria-hidden': 'true' }, mark(line)),
              h('span', { class: 'check-text' },
                h('strong', null, `${line.label}. `),
                h('span', { class: 'sr-only' }, line.pass === true ? 'Met. ' : line.pass === false ? 'Not yet. ' : ''),
                line.text,
                line.pass === false || line.told ? h('span', { class: 'muted' }, ` ${line.fix}`) : null),
            )))
        : null,
    );
  }

  /**
   * The checklist, or one line of it. Once the slot being looked at has listings the checklist has done
   * its work for now and the listings are what is wanted: it folds to a line (the count, the next step)
   * so they are not a screen's scroll away. A press opens it again, and the choice is kept.
   */
  function checklistFold(state, panel) {
    const c = state.checklist;
    if (!c) return null;
    const l = local(panel);
    const results = state.trade && state.trade.results ? state.trade.results : {};
    const reading = l.view !== 'matrix' && Boolean(results[UI.gearSlim.openSlot(l, state.slots, UI.isSimple(state))]);
    const folded = l.checkFold === undefined ? reading : l.checkFold;
    if (!folded) return checklistCard(state, panel, reading);
    const where = c.stage.name.replace(/^By the end of /, '').replace(/^In /, '');
    const n = c.next || (c.checkup && c.checkup.next) || null;
    return h('div', { class: 'check-fold' },
      h('span', { class: 'small' },
        h('strong', null, `${goalsTitle(where)}: `), `${c.passed} of ${c.lines.length} met.`,
        n ? ` Next: ${n.action || n.label.toLowerCase()}.` : ''),
      h('button', { class: 'link', type: 'button', 'aria-expanded': 'false', onclick: () => { l.checkFold = false; refresh(); } }, 'Show'),
    );
  }

  /** "Goals before Act 3 is over": goals, not requirements (Ryan, 9 Dec 2026: some builds aim elsewhere on purpose). */
  const goalsTitle = (where) => (/^Act \d/.test(where) ? `Goals before ${where} is over` : `Goals: ${where.charAt(0).toLowerCase()}${where.slice(1)}`);

  function checklistCard(state, panel, canFold) {
    const c = state.checklist;
    if (!c) return null;
    const l = local(panel);
    const where = c.stage.name.replace(/^By the end of /, '').replace(/^In /, '');
    // A goal not yet met is an open ring, not a cross: nothing here is failed.
    const mark = (line) => (line.pass === true ? '✓' : line.pass === false ? '○' : '?');
    const n = c.next;
    const slot = n && n.slot ? state.slots.find((s) => s.key === n.slot) : null;
    const resists = c.lines.find((line) => line.id === 'resists');
    const go = () => {
      if (!slot) return;
      l.tab = 'find';
      l.view = 'slot';
      l.slot = slot.key;
      l.showSlot = true;
      refresh();
      if (state.trade.available && !state.trade.busy && slot.category) UI.run('trade.scout', { slot: slot.key });
    };
    const shown = n && !shows(state, 'scores') ? 0 : 3;
    // Simple, with a next step named: one thing at a time. Everything else the checklist has (the other goals, the
    // question, the check-up, the vendor search) is behind one "More" link; warnings stay in view.
    const simple = UI.isSimple(state);
    const slim = simple && Boolean(n);
    const nextMain = UI.gearSlim.nextIsMain({ simple, open: UI.gearSlim.openSlot(l, state.slots, simple), pending: Boolean(state.pendingBuild) });
    const others = c.lines.filter((line) => line.pass !== true && line.id !== (n && n.id));
    const goalLine = (line) =>
      h('li', { class: `check-line ${line.pass === true ? 'is-pass' : line.pass === false ? 'is-fail' : 'is-unknown'}` },
        h('span', { class: 'check-mark', 'aria-hidden': 'true' }, mark(line)),
        h('span', { class: 'check-text' }, h('strong', null, `${line.pass === false && line.problem ? line.problem : line.label}. `), h('span', { class: 'sr-only' }, line.pass === true ? 'Met. ' : line.pass === false ? 'Not yet. ' : ''), line.text));
    const fine = () => (c.lines.some((line) => line.pass === true)
      ? h('li', { class: 'check-line is-pass' },
          h('span', { class: 'check-mark', 'aria-hidden': 'true' }, '✓'),
          h('span', { class: 'check-text' }, h('strong', null, 'Already fine. '), `${c.lines.filter((line) => line.pass === true).map((line) => line.label).join(', ')}.`))
      : null);
    const coming = resists && resists.ahead
      ? () => h('li', { class: 'check-line is-coming' },
          h('span', { class: 'check-mark', 'aria-hidden': 'true' }, '!'),
          h('span', { class: 'check-text' }, h('strong', null, 'Coming up. '), resists.ahead))
      : null;
    const asking = Boolean(state.killer && !state.killer.picked);
    const killer = killerRow(state, panel, slot, go);
    const checkup = checkupLines(c.checkup, l);
    const vendor = vendorLine(state, panel, true);
    const moreSays = slim ? UI.gearSlim.moreLabel({ goals: others.length, checkup: Boolean(checkup), vendor: Boolean(vendor), killer: asking && Boolean(killer) }) : null;
    const more = moreSays
      ? h('div', { class: `check-more${l.checkMore ? ' is-open' : ''}` },
          h('button', { class: 'link', type: 'button', 'aria-expanded': String(Boolean(l.checkMore)), onclick: () => { l.checkMore = !l.checkMore; refresh(); } }, l.checkMore ? 'Show less' : moreSays),
          l.checkMore
            ? [
                others.length ? h('ul', { class: 'check-lines' }, others.map(goalLine), fine()) : null,
                asking ? killer : null,
                checkup,
                vendor,
              ]
            : null)
      : null;
    return h('section', { class: 'check' },
      h('div', { class: 'row row-between' },
        UI.heading(goalsTitle(where), 'These are goals for an ordinary build to reach before this part of the campaign is over, not requirements. A build made around something else (Energy Shield with 1 Life, a large pool of effective health, a skill that needs a slot empty) can leave a line unmet on purpose.'),
        h('span', { class: 'muted small' }, `${c.passed} of ${c.lines.length} met`),
        canFold ? h('button', { class: 'link', type: 'button', 'aria-expanded': 'true', onclick: () => { l.checkFold = true; refresh(); } }, 'Hide') : null,
      ),
      // The one thing to do next comes first: a new player reads that and can stop there. (Design review, 0.20.0.)
      n
        ? h('div', { class: 'box check-next' },
            h('p', null, h('strong', null, 'Next: '), `${n.action || n.label.toLowerCase()}. `, n.why),
            slot && slot.best
              ? h('p', { class: 'gain' }, slot.item
                  ? `Best find so far for your ${slot.label}: ${slot.best.gainPct !== null ? `+${slot.best.gainPct}%` : `+${num(slot.best.gain)}`} for ${slot.best.priceText}.`
                  : `Found for your empty ${slot.label}: something to wear for ${slot.best.priceText}.`)
              : null,
            h('div', { class: 'row' },
              // No button that does nothing: from typed numbers, Rook first needs to see the gear to say which piece to replace.
              slot || !(state.build && state.build.typed) ? h('button', { class: `btn${nextMain ? ' btn-primary' : ''} btn-small`, type: 'button', disabled: !slot, onclick: go }, slot ? (slot.searched ? `Search again: ${slot.label}` : `Find a fix: ${slot.label}`) : 'Find a fix') : null,
              h('span', { class: 'muted small' }, !slot && state.build && state.build.typed ? `${n.fix} For Rook to say which piece to replace, hover each piece you wear, press ${UI.copyKeys(state)}, and choose “I’m wearing this”. Or use the vendor search ${slim ? 'under More' : 'below'}.` : n.fix),
            ))
        : c.known === c.lines.length ? h('p', { class: 'box check-done gain' }, c.checkup && c.checkup.failed ? `The checklist passes here. The full check-up below has ${c.checkup.failed} more to fix.` : 'Everything passes for this part of the campaign.') : null,
      // What needs doing is listed line by line; what already passes takes one line between them,
      // so a new player's eye goes to the step that is next and not to a wall of marks.
      // The next step is in the box above. Under it, in Simple, nothing more until asked (one thing at a time);
      // otherwise at most three more of what needs doing.
      slim ? null : h('ul', { class: 'check-lines' },
        c.lines.filter((line) => (line.pass !== true || !n) && !(n && line.id === n.id)).slice(0, l.checkAll ? 99 : shown).map((line) =>
          h('li', { class: `check-line ${line.pass === true ? 'is-pass' : line.pass === false ? 'is-fail' : 'is-unknown'}` },
            h('span', { class: 'check-mark', 'aria-hidden': 'true' }, mark(line)),
            // A line that fails is named for what is wrong, so the cross sits beside a problem and not beside a goal.
            h('span', { class: 'check-text' }, h('strong', null, `${line.pass === false && line.problem ? line.problem : line.label}. `), h('span', { class: 'sr-only' }, line.pass === true ? 'Met. ' : line.pass === false ? 'Not yet. ' : ''), line.text),
          )),
        (() => {
          const rest = c.lines.filter((line) => (line.pass !== true || !n) && !(n && line.id === n.id)).length - shown;
          return rest > 0 ? h('li', { class: 'check-line' }, h('span', { class: 'check-mark', 'aria-hidden': 'true' }), h('button', { class: 'link', type: 'button', 'aria-expanded': String(Boolean(l.checkAll)), onclick: () => { l.checkAll = !l.checkAll; refresh(); } }, l.checkAll ? 'Show fewer' : shown ? `and ${rest} more` : `${rest} more ${rest === 1 ? 'thing' : 'things'} to look at after this`)) : null;
        })(),
        n && (shown || l.checkAll) && c.lines.some((line) => line.pass === true)
          ? h('li', { class: 'check-line is-pass' },
              h('span', { class: 'check-mark', 'aria-hidden': 'true' }, '✓'),
              h('span', { class: 'check-text' }, h('strong', null, 'Already fine. '), `${c.lines.filter((line) => line.pass === true).map((line) => line.label).join(', ')}.`))
          : null,
        // The campaign takes Resistance away in steps: said once, ahead of the step that would cost a pass.
        resists && resists.ahead
          ? h('li', { class: 'check-line is-coming' },
              h('span', { class: 'check-mark', 'aria-hidden': 'true' }, '!'),
              h('span', { class: 'check-text' }, h('strong', null, 'Coming up. '), resists.ahead))
          : null,
      ),
      // Simple: the one fold, then the warning (a warning is never folded away), then an answer already given.
      more,
      slim && coming ? h('ul', { class: 'check-lines' }, coming()) : null,
      slim ? (asking ? null : killer) : [killer, checkup, vendor],
      c.outdated ? h('p', { class: 'box box-warn' }, c.outdated) : null,
      resists && resists.note ? h('p', { class: 'muted small check-note' }, resists.note) : null,
      c.stale
        ? h('p', { class: 'muted small' }, state.build && state.build.typed
            ? (c.stale.level - c.stale.buildLevel >= 3 ? `Your numbers are from level ${c.stale.buildLevel}; you are level ${c.stale.level}. Type them again (Build, above) for an exact check.` : null)
            : `Your Path of Building file is from level ${c.stale.buildLevel}; you are level ${c.stale.level}. Save it again there for an exact check.`)
        : null,
    );
  }

  function findTab(page, state, panel) {
    const l = local(panel);
    const slots = state.slots;
    // In Simple no slot is open until the player opens one (a tile, Rook's Next button, a link from another window).
    const simple = UI.isSimple(state);
    const openKey = UI.gearSlim.openSlot(l, slots, simple);
    const slot = slots.find((s) => s.key === openKey) || null;
    const hasGear = slots.some((s) => s.item);

    if (l.view === 'matrix') {
      matrixView(page, state, panel);
      return;
    }
    // The columns are in the page before they are filled, because the graph measures its column.
    const main = h('div', { class: 'gear-main' });
    const starting = !state.build && !hasGear;
    UI.append(page, [checklistFold(state, panel)]);
    // (0.39.0, Ryan: "Your gear" stays open: it is never folded away.)
    page.appendChild(h('div', { class: 'gear-cols' }, doll(state, panel, starting || !slot ? null : slot.key), main));
    if (starting) {
      UI.append(main, [
        h('div', { class: 'slot-head' }, h('h3', { class: 'slot-title' }, 'Start with your build')),
        h('p', { class: 'lede' }, 'Rook compares everything with what you wear, so show him that first.'),
        buildSources(state, panel),
      ]);
      return;
    }
    // One thing at a time: in Simple the slot's own section (what is worn, the search) waits until a slot is
    // opened, so the page opens on the checklist's next step and the picture of the slots. The first-trade
    // walkthrough waits with it, and comes after the slot's search row.
    if (!slot) {
      UI.append(main, [
        // ("Check every slot" has no slot's section to report in.)
        state.trade.busy ? progressRow(state) : null,
        h('p', { class: 'muted small slot-none' }, 'Press a slot to look for upgrades there.'),
      ]);
      return;
    }
    // Otherwise the slot's own section is open from the start: nothing of "Your gear" is folded away.
    if (simple) slotView(main, state, panel, slot, tradeIntro(state, panel));
    else {
      UI.append(main, [tradeIntro(state, panel)]);
      slotView(main, state, panel, slot);
    }
    // A slot just opened in Simple appears under the tiles: its search button is brought into view.
    const show = l.showSlot;
    l.showSlot = false;
    if (show && simple && !l.reveal) {
      const to = main.querySelector('.btn-primary, .progress') || main.querySelector('.slot-head');
      if (to && to.scrollIntoView) to.scrollIntoView({ block: 'nearest' });
    }

    if (l.reveal) {
      const id = l.reveal;
      l.reveal = null;
      const row = page.querySelector(`.listing[data-id="${String(id).replace(/"/g, '')}"]`);
      if (row && row.scrollIntoView) row.scrollIntoView({ block: 'nearest' });
    }
  }

  // ---------------------------------------------------------------- compare

  /** The verdict on a copied item, in the same words a listing gets: "better" is better for your build than the piece worn. */
  function verdictLine(cmp, slotLabel, state) {
    if (!cmp) return null;
    const amount = cmp.deltaPct !== null ? `${Math.abs(cmp.deltaPct)}%` : `${num(Math.abs(cmp.delta))} points`;
    const numbers = shows(state, 'scores');
    const size = cmp.deltaPct === null ? '' : Math.abs(cmp.deltaPct) >= 25 ? 'clear ' : Math.abs(cmp.deltaPct) < 10 ? 'small ' : '';
    if (cmp.verdict === 'gated') {
      return h('p', { class: 'verdict verdict-gated' }, `Scores higher than your ${slotLabel}, but do not wear it yet.`);
    }
    const text = cmp.verdict === 'upgrade'
      ? (numbers ? `An upgrade: ${amount} better for your build than your ${slotLabel}.` : `${size ? `A ${size}` : 'An '}upgrade on your ${slotLabel}.`)
      : cmp.verdict === 'downgrade'
        ? (numbers ? `Worse: ${amount} worse for your build than your ${slotLabel}.` : `Worse than your ${slotLabel}.`)
        : `About the same as your ${slotLabel}.`;
    return h('p', { class: `verdict verdict-${cmp.verdict}`, title: `${amount} ${cmp.delta >= 0 ? 'better' : 'worse'}, by your stat weights` }, text);
  }

  // What "Price it" last said when it could not open (the Compare tab has no window of its own to keep it in).
  let priceSaid = null;

  function compareTab(body, state) {
    const item = state.lastItem;
    const cmp = state.lastComparison;
    const slotLabel = (state.slots.find((s) => s.key === state.lastSlot) || {}).label || 'gear';
    if (!item) {
      UI.append(body, [
        h('p', { class: 'lede' }, `Hover an item in game and press ${UI.copyKeys(state)}. Rook compares it with what you wear.`),
        state.settings.clipboardMode === 'key' ? h('p', { class: 'muted' }, 'Ctrl+C works too, but Ctrl+Alt+C also shows which Modifiers are Prefixes and Suffixes.') : null,
        UI.copyStatus ? UI.copyStatus(state) : null,
      ]);
      return;
    }
    const fits = state.slots.filter((s) => s.families.includes(item.family));
    // Said once each: the verdict, what to do about it, what to watch for, then the figures. The item itself is a press away.
    const wearing = fits.length
      ? h('div', { class: 'row' }, fits.map((s) => h('button', { class: 'btn btn-small', type: 'button', onclick: () => UI.run('equip.fromLast', s.key) }, `I’m wearing this: ${s.label}`)))
      : h('p', { class: 'muted' }, 'Rook only compares equipment: Weapons, Armour and Jewellery.');
    const simple = UI.isSimple(state);
    // Why it counts for more or less, then the same change as totals and as a table of stats.
    const notes = cmp ? (cmp.notes || []).map((n) => h('p', { class: 'box box-note' }, n)) : null;
    const figures = [
      cmp && cmp.totals && cmp.totals.length
        ? h('ul', { class: 'totals' }, cmp.totals.map((t) =>
            h('li', { class: t.after > t.now ? 'gain' : t.after < t.now ? 'loss' : 'muted' }, `${t.label}: ${t.now}% now, ${t.after}% with this on (maximum ${t.cap}%)`)))
        : null,
      cmp && cmp.headline.length
        ? h('table', { class: 'diffs' },
            h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Stat'), h('th', { scope: 'col', class: 'num' }, 'Yours'), h('th', { scope: 'col', class: 'num' }, 'This'), h('th', { scope: 'col', class: 'num' }, 'Change'))),
            h('tbody', null, cmp.headline.map((d) =>
              h('tr', null,
                h('th', { scope: 'row' }, d.label),
                h('td', { class: 'num' }, `${num(d.from)}${d.unit}`),
                h('td', { class: 'num' }, `${num(d.to)}${d.unit}`),
                h('td', { class: `num ${d.diff > 0 ? 'gain' : 'loss'}` }, `${d.diff > 0 ? '+' : ''}${num(d.diff)}${d.unit}`),
              ),
            )),
          )
        : null,
    ];
    UI.append(body, [
      verdictLine(cmp, slotLabel, state),
      // What to do with it, when the answer is not simply "put it on": keep it, price it first, or how to be rid of it.
      // (Not for "wear it", which the verdict says, nor for a slot he has not seen, which the line below says.)
      state.lastWhat && state.lastWhat.kind !== 'wear' && state.lastWhat.kind !== 'unknown'
        ? h('div', { class: `box what-to-do what-${state.lastWhat.kind}` },
            h('p', null, h('strong', null, `${state.lastWhat.title}. `), state.lastWhat.why),
            h('p', { class: 'small' }, state.lastWhat.what),
            // The trade site runs the search itself, for items like this one: Rook sends no search of his own.
            state.lastWhat.kind === 'price'
              ? h('div', { class: 'row' },
                  h('button', { class: 'btn btn-small', type: 'button', disabled: !state.trade.available, onclick: async () => { const copy = state.clip && state.clip.count; try { await UI.call('item.price'); priceSaid = null; } catch (err) { priceSaid = { copy, text: (err && err.message) || 'That did not open.' }; } refresh(); } }, 'Price it on the trade site'),
                  // (What went wrong is said beside the item it went wrong for, not the next one copied.)
                  priceSaid && priceSaid.copy === (state.clip && state.clip.count) ? h('span', { class: 'muted small', role: 'status' }, priceSaid.text) : UI.help('Opens the trade site on a search for items like this one. What they are listed for is a guide, not a promise: look at the cheapest few, and price yours a little under them to sell.', 'Price it'))
              : null)
        : null,
      state.lastPrice ? h('p', null, `Priced at ${state.lastPrice.text}.`) : null,
      !cmp && fits.length ? h('p', { class: 'muted' }, 'Nothing to compare it with yet. Wearing it? Say so.') : null,
      wearing,
      cmp ? (cmp.warnings || []).map((w) => h('p', { class: 'box box-warn' }, w)) : null,
      simple ? null : notes,
      cmp && cmp.survival && cmp.survival.length
        ? h('ul', { class: 'survival' }, cmp.survival.map((line) => h('li', { class: line.tone === 'gain' ? 'gain' : 'loss' }, line.text)))
        : null,
      // EXPERIMENT (0.35.0-pob.1): what Path of Building's own calculator makes of it, for a build that came from there.
      cmp && cmp.engine && cmp.engine.text
        ? h('p', { class: `engine-says ${cmp.engine.tone === 'gain' ? 'gain' : cmp.engine.tone === 'loss' ? 'loss' : ''}`, role: 'status' }, cmp.engine.text)
        : null,
      simple ? null : figures,
      // In Simple the answer is said once (the verdict, what would be survived, the button); every figure behind
      // it is a press away, with the item itself.
      h('details', { class: 'more' }, h('summary', null, 'The item, line by line'), simple ? [notes, figures] : null, UI.itemCard(item)),
    ]);
  }

  // ---------------------------------------------------------------- weights

  const weightStep = (v) => (Math.abs(v) < 2 ? 0.1 : Math.abs(v) < 10 ? 0.5 : Math.abs(v) < 50 ? 1 : 5);

  function weightRow(row, hint) {
    return h('li', { class: `weight${row.weight ? '' : ' is-zero'}` },
      h('span', { class: 'weight-label' }, row.label, hint ? h('span', { class: 'weight-hint' }, hint) : null),
      UI.stepper({ label: `Weight of ${row.label}`, value: row.weight, min: -100, max: 1000, stepFor: weightStep, onChange: (v) => UI.run('weights.set', { key: row.key, value: v }) }),
    );
  }

  const TOTAL_HINTS = {
    '@armour': 'per point of Armour on the item',
    '@evasion': 'per point of Evasion Rating on the item',
    '@energyShield': 'per point of Energy Shield on the item',
    '@pdps': 'per point of a weapon’s Physical DPS',
    '@edps': 'per point of a weapon’s Elemental DPS',
    '@openPrefix': 'what room to craft one more Prefix is worth to you',
    '@openSuffix': 'what room to craft one more Suffix is worth to you',
  };

  function weightsTab(body, state, panel) {
    const l = local(panel);
    const rows = state.weightRows;
    const linkedKeys = new Set(state.links.filter((g) => g.linked).flatMap((g) => g.keys));
    // A word typed in the filter narrows every list on this tab to the stats that have it.
    const word = String(l.weightFilter || '').trim().toLowerCase();
    const match = (r) => !word || r.label.toLowerCase().includes(word);
    const totals = rows.filter((r) => r.total && match(r));
    const counted = rows.filter((r) => !r.total && r.weight !== 0 && !linkedKeys.has(r.key) && match(r));
    const zero = rows.filter((r) => !r.total && r.weight === 0 && !linkedKeys.has(r.key) && match(r));
    const copied = (text) => { l.weightsSaid = text; refresh(); };

    UI.append(body, [
      h('p', { class: 'lede' }, 'A weight is how much one point of a stat is worth to you. One point of maximum Life counts as 1. Value is every stat on an item times its weight, added up.'),
      UI.fieldRow('Start from', UI.segmented({ label: 'Kind of build', options: state.styles.map((s) => ({ id: s.id, label: s.short, hint: s.label })), value: state.style, onPick: (id) => UI.run('weights.reset', { style: id }) }), 'Replaces the weights below with suggestions.'),
      state.weightNotes.length ? h('ul', { class: 'notes' }, state.weightNotes.map((n) => h('li', null, n))) : null,
      UI.toggle({
        label: 'Stop counting Resistance past the maximum',
        hint: state.build && state.build.health
          ? 'Uses the Resistance totals from your build: a point that would take you over 75% is worth nothing, on your gear and on listings.'
          : 'Needs the Resistance totals from a Path of Building build. Without one, every point counts.',
        checked: state.settings.capResists !== false,
        onChange: (v) => UI.run('settings.set', { capResists: v }),
      }),
      UI.toggle({
        label: 'Count what you are short of first',
        hint: (state.needs || []).length
          ? `Each point that closes a gap counts extra, on your gear and on listings, until the gap is closed. Just now: ${state.needs.map((n) => `${n.label} (${n.have < 0 || n.target <= 0 ? `${n.target - n.have}${n.unit} under ${n.target}${n.unit}` : `${n.have}${n.unit} of ${n.target}${n.unit}`})`).join(', ')}.`
          : `A Resistance or Life under what this part of the campaign asks for, an attribute your gear and gems need, or slow boots, counts extra until the gap is closed.${state.settings.needsFirst !== false ? ' Just now you are short of nothing Rook can see.' : ''}`,
        checked: state.settings.needsFirst !== false,
        onChange: (v) => UI.run('settings.set', { needsFirst: v }),
      }),
      h('div', { class: 'weights-tools' },
        h('input', {
          class: 'filter-text',
          type: 'text',
          spellcheck: 'false',
          'aria-label': 'Find a stat',
          placeholder: 'Find a stat: life, resistance',
          value: l.weightFilter || '',
          onchange: (e) => { l.weightFilter = e.target.value; refresh(); },
        }),
        word ? h('button', { class: 'link', type: 'button', onclick: () => { l.weightFilter = ''; refresh(); } }, 'Show all') : null,
        h('button', { class: 'btn btn-quiet btn-small', type: 'button', disabled: !state.canUndoWeights, title: 'Take back the last change to the weights', onclick: () => UI.run('weights.undo') }, 'Undo'),
      ),

      state.links.length
        ? [
            h('h3', { class: 'section-title' }, 'Stats that move together'),
            h('ul', { class: 'weights' }, state.links.map((g) => {
              const first = rows.find((r) => r.key === g.keys[0]);
              return h('li', { class: 'weight weight-link' },
                h('span', { class: 'weight-label' }, g.label, h('span', { class: 'weight-hint' }, g.linked ? 'one weight for all of them' : 'set one by one below')),
                g.linked && first ? UI.stepper({ label: `Weight of ${g.label}`, value: first.weight, min: -100, max: 1000, stepFor: weightStep, onChange: (v) => UI.run('weights.set', { key: first.key, value: v }) }) : null,
                UI.chipToggle(g.linked ? 'Linked' : 'Link', g.linked, () => UI.run('weights.link', { group: g.id, linked: !g.linked })),
              );
            })),
          ]
        : null,

      h('h3', { class: 'section-title' }, 'Stats that count'),
      counted.length ? h('ul', { class: 'weights' }, counted.map((r) => weightRow(r))) : h('p', { class: 'muted' }, 'No single stat has a weight yet.'),

      h('h3', { class: 'section-title' }, 'The item as a whole'),
      h('ul', { class: 'weights' }, totals.map((r) => weightRow(r, TOTAL_HINTS[r.key]))),

      zero.length
        ? [
            h('div', { class: 'row row-between' },
              h('h3', { class: 'section-title' }, `On your gear or on listings, counted as nothing (${zero.length})`),
              h('button', { class: 'link', type: 'button', 'aria-expanded': String(Boolean(l.showZero)), onclick: () => { l.showZero = !l.showZero; refresh(); } }, l.showZero ? 'Hide' : 'Show'),
            ),
            l.showZero || word ? h('ul', { class: 'weights' }, zero.map((r) => weightRow(r))) : null,
          ]
        : null,
      h('div', { class: 'row' },
        h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => UI.run('weights.reset', { style: state.style }) }, 'Reset to the suggestions'),
        h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: async () => { try { await UI.call('weights.copy'); copied('Copied. Paste the text somewhere safe, or into Rook on another PC.'); } catch (err) { copied(err.message); } } }, 'Copy these weights'),
        h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: async () => { try { const r = await UI.call('weights.paste'); copied(`Pasted: ${UI.plural(r.stats, 'stat')} given weight. Undo takes it back.`); } catch (err) { copied(err.message); } } }, 'Paste weights'),
        UI.help(`${state.weightsCustom ? 'Weights you set by hand are remembered for this build, and come back when you return to it.' : 'These are suggestions. Change one and Rook keeps your weights for this build.'} “Copy these weights” puts them on the clipboard as text, to keep or to send to a friend; “Paste weights” takes weights that were copied from Rook.`, 'these buttons'),
      ),
      l.weightsSaid ? h('p', { class: 'small', role: 'status' }, l.weightsSaid) : null,
    ]);
  }

  // ------------------------------------------------------------------ guide

  const PIECE_STATE = { worn: 'Worn', ready: 'Can wear now', later: null };

  function pieceRow(state, panel, p) {
    const l = local(panel);
    const status = p.status === 'later' ? `From level ${p.wearAt}` : PIECE_STATE[p.status];
    const share = !p.key && p.share !== null && p.status !== 'worn' ? `yours is at ${Math.min(p.share, 999)}% of it` : null;
    return h('li', { class: `piece is-${p.status}` },
      h('div', { class: 'piece-head' },
        h('span', { class: `piece-name ${UI.rarityClass(p.rarity)}` }, p.name),
        p.key ? h('span', { class: 'chip chip-key', title: 'A unique: its own modifiers may be what the build runs on' }, 'Key piece') : null,
        h('span', { class: `piece-status is-${p.status}` }, status),
      ),
      h('p', { class: 'piece-where muted small' }, [p.label, p.baseType && p.baseType !== p.name ? p.baseType : null, p.wearAt && p.status !== 'later' ? `level ${p.wearAt}` : null, share].filter(Boolean).join(', ')),
      p.key && p.mods.length ? h('ul', { class: 'piece-mods' }, p.mods.map((m) => h('li', null, m))) : null,
      p.status === 'worn'
        ? null
        : h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => { l.tab = 'find'; l.view = 'slot'; l.slot = p.slot; refresh(); if (p.key && state.trade.available && !state.trade.busy) UI.run('trade.scout', { slot: p.slot }); } },
          p.key ? 'Find it' : `Look for ${p.label.toLowerCase()} upgrades`),
    );
  }

  const signed = (n, unit) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${num(Math.abs(n))}${unit || ''}`;

  /** Your build set against the guide: Path of Building's totals, then slot by slot with the biggest gap first. */
  function versus(state, panel) {
    const g = state.guide;
    const l = local(panel);
    if (!g.mine) return h('p', { class: 'box box-warn' }, 'Add your own build (Change, at the top) and Rook sets it beside this guide.');
    const totals = g.totals.length
      ? h('table', { class: 'versus' },
        h('thead', null, h('tr', null, h('th', null, ''), h('th', null, 'You'), h('th', null, 'Guide'), h('th', null, 'Gap'))),
        h('tbody', null, g.totals.map((t) => h('tr', null,
          h('th', { scope: 'row' }, t.label),
          h('td', null, `${num(t.mine)}${t.unit}`),
          h('td', null, `${num(t.guide)}${t.unit}`),
          h('td', { class: t.diff > 0 ? 'is-behind' : t.diff < 0 ? 'is-ahead' : '' }, t.diff === 0 ? 'level' : `${signed(t.diff, t.unit)}${t.pct !== null && t.pct !== 0 ? ` (${signed(t.pct, '%')})` : ''}`),
        ))))
      : h('p', { class: 'muted small' }, 'No totals to compare: one of the two builds was saved without Path of Building’s calculated stats. The slot comparison still works.');
    const rows = g.bySlot.map((p) => {
      const same = p.status === 'worn';
      const lead = p.behind !== null && p.behind < 0;
      return h('li', { class: `vs${same ? ' is-same' : ''}` },
        h('div', { class: 'vs-head' },
          h('span', { class: 'vs-slot' }, p.label),
          p.key ? h('span', { class: 'chip chip-key' }, 'Key piece') : null,
          h('span', { class: `vs-gap ${same ? '' : lead ? 'is-ahead' : 'is-behind'}` }, same ? (p.key ? 'You wear it' : 'Matched') : p.behind === null ? '' : !shows(state, 'scores') ? (lead ? 'Yours is ahead' : 'Guide ahead') : lead ? `Yours is ahead by ${num(-p.behind)}` : `Guide ahead by ${num(p.behind)}`),
        ),
        h('div', { class: 'vs-pair' },
          h('span', null, h('span', { class: 'vs-who' }, 'You '), p.mine ? h('span', { class: UI.rarityClass(p.mine.rarity) }, p.mine.name) : h('span', { class: 'muted' }, 'nothing'), p.scoreMine !== null && shows(state, 'scores') ? h('span', { class: 'muted' }, ` ${num(p.scoreMine)}`) : null),
          h('span', null, h('span', { class: 'vs-who' }, 'Guide '), h('span', { class: UI.rarityClass(p.rarity) }, p.name), p.scoreGuide !== null && shows(state, 'scores') ? h('span', { class: 'muted' }, ` ${num(p.scoreGuide)}`) : null),
        ),
        !same && p.gaps.length
          ? h('ul', { class: 'vs-gaps' }, p.gaps.map((x) => h('li', { class: x.diff > 0 ? 'is-behind' : 'is-ahead' }, `${x.label}: ${num(x.mine)}${x.unit} against ${num(x.guide)}${x.unit} (${signed(x.diff, x.unit)})`)))
          : null,
        same ? null : h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => { l.tab = 'find'; l.view = 'slot'; l.slot = p.slot; refresh(); } }, p.key ? `Find ${p.name}` : 'Look for upgrades'),
      );
    });
    return h('section', { class: 'versus-wrap' },
      h('h3', { class: 'guide-h' }, `You (${g.mine}) against the guide`),
      totals,
      g.resistsRebased && g.totals.length ? h('p', { class: 'muted small' }, 'The guide’s Fire, Cold and Lightning Resistance are shown as its gear would read at your point in the campaign, so the two columns compare like with like.') : null,
      g.resistsUnknown && g.totals.length ? h('p', { class: 'muted small' }, 'One of these two builds was taken by an older Rook, which did not keep the Resistance penalty its file was saved with. Its Fire, Cold and Lightning Resistance are shown as the file has them, so they may not be on the same footing. Take it again to put that right.') : null,
      UI.heading('Slot by slot, biggest gap first', shows(state, 'scores') ? 'The number after each item is its value by your stat weights. The gaps listed are the guide’s item minus yours.' : 'The gaps listed are the guide’s item against yours.', 'guide-h'),
      h('ul', { class: 'pieces' }, rows),
    );
  }

  /**
   * What the worn item is worth once the next build takes over. A plain line; close to the switch,
   * an item for this build only is called out, because that is where money is wasted.
   */
  function carryLine(state, slot) {
    if (!slot.carry) return null;
    const plan = state.guide && state.guide.switch;
    const warn = slot.carry.label === 'stage' && plan && (plan.near || plan.due);
    return h('p', { class: warn ? 'box box-warn carry' : 'muted small carry' },
      slot.carry.text,
      warn ? ` ${plan.due ? 'You are at the level for that build' : `It takes over in ${plan.away} level${plan.away === 1 ? '' : 's'}`}: think twice before buying for this slot.` : null);
  }

  /** What the author of the build followed in game wrote for this slot: theirs, said as theirs, in one plain line. */
  function planNoteLine(slot) {
    return slot.planNote ? h('p', { class: 'small followed-note' }, h('span', { class: 'muted' }, 'From the build you follow: '), slot.planNote) : null;
  }

  /** The plan: the build that takes over next, how far off it is, and which of its pieces are in hand. */
  function planSection(state) {
    const g = state.guide;
    const plan = g.switch;
    const back = g.earlier ? h('button', { class: 'link', type: 'button', onclick: () => UI.run('guide.switch', -1) }, 'Go back to the build before this one') : null;
    if (!plan) {
      return h('section', { class: 'switch-plan' },
        UI.heading('The build after this one', 'Levelling with one build and switching to another later? Copy the second build’s code and press the button: Rook keeps both. He says which of your items the next build can use, and lists what it still needs.', 'guide-h'),
        h('div', { class: 'row' },
          g.canAddNext === false
            ? h('span', { class: 'muted small' }, 'Rook keeps three builds, and this is the third.')
            : h('button', { class: 'btn btn-small', type: 'button', onclick: () => UI.run('guide.importNext') }, 'Add the next build from the clipboard'),
          back,
        ),
      );
    }
    const t = state.trade || {};
    const mark = { have: '✓', need: '•', later: '•' };
    const row = (p) => h('li', { class: `switch-piece is-${p.status}` },
      h('span', { class: 'check-mark', 'aria-hidden': 'true' }, mark[p.status]),
      h('span', { class: 'switch-text' },
        h('span', { class: 'muted' }, `${p.label}: `),
        h('span', { class: UI.rarityClass(p.rarity) }, p.name),
        p.key ? h('span', { class: 'muted' }, ' (key piece)') : null,
        // A Unique is had or not. A Rare cannot be bought again as the same item: yours either does as well or it does not.
        h('span', { class: 'muted' }, p.status === 'have' ? (p.key ? ' · you have it' : ' · yours can serve') : p.status === 'later' && p.wearAt ? ` · from level ${p.wearAt}` : p.key ? ' · still to get' : ' · yours will not do'),
        p.price ? h('span', { class: 'switch-price' }, ` · ${p.price.text}`) : null,
      ),
      // Prices move and a search can come back empty, so it can be asked again.
      p.key && p.status !== 'have' && t.available
        ? h('button', { class: 'link', type: 'button', disabled: Boolean(t.busy), 'aria-label': `${p.price ? 'Price again' : 'Price'} ${p.name}`, title: 'One search on the trade site for this Unique by name', onclick: () => UI.run('guide.price', p.slot) }, p.price ? 'Price it again' : 'Price it')
        : null,
    );
    return h('section', { class: 'switch-plan' },
      h('h3', { class: 'guide-h' }, `Next build: ${plan.title}`),
      plan.outdated ? h('p', { class: 'box box-warn' }, plan.outdated) : null,
      h('p', { class: `box ${plan.near || plan.due ? 'box-warn' : 'box-note'}` }, plan.advice),
      UI.fieldRow('Takes over at level', UI.stepper({
        label: 'the level the next build takes over at',
        value: plan.from,
        min: 2,
        max: 100,
        onChange: (v) => UI.run('guide.setFrom', v),
      })),
      h('p', { class: 'muted small' }, `${plan.have} of its ${plan.total} pieces in hand.`),
      h('ul', { class: 'switch-pieces' }, plan.pieces.map(row)),
      plan.costLine ? h('p', { class: 'small switch-cost' }, plan.costLine) : null,
      h('div', { class: 'row guide-actions' },
        h('button', { class: `btn${plan.due ? ' btn-primary' : ''}`, type: 'button', title: 'Make the next build your guide. You can go back.', onclick: () => UI.run('guide.switch', 1) }, 'Switch now'),
        h('button', { class: 'link', type: 'button', onclick: () => UI.run('guide.importNext') }, 'Take another from the clipboard'),
        h('button', { class: 'link', type: 'button', onclick: () => UI.run('guide.dropNext') }, 'Drop the next build'),
        back,
      ),
      h('p', { class: 'muted small' }, 'Rook sees gear only. He can say these pieces are ready, not that the passive tree and skills are. For Uniques the labels are exact; for Rares they are a judgement (the same kind of item with most of the same stats).'),
    );
  }

  function guideTab(body, state, panel) {
    const g = state.guide;
    const take = h('button', { class: 'btn', type: 'button', onclick: () => UI.run('guide.importClipboard') }, g ? 'Take another from the clipboard' : 'Take the guide from the clipboard');
    if (!g) {
      UI.append(body, [
        h('p', { class: 'lede' }, 'Pick a finished build to gear towards. Rook shows which of its pieces you can wear at each point in the campaign, and keeps its uniques from being swapped out for higher numbers.'),
        h('ol', { class: 'steps' },
          h('li', null, `Copy a build’s Path of Building code: on poe.ninja, from a character’s page; in Path of Building, with Generate, then Copy.${state.support && state.support.hasContact ? ' A pobb.in link works too.' : ''}`),
          h('li', null, 'Come back here and press the button.'),
        ),
        take,
        h('p', { class: 'muted small' }, state.support && state.support.hasContact
          ? 'A code is read where it is: Rook contacts nobody. A pobb.in link is fetched from pobb.in when you press the button, and at no other time. Rook does not fetch from poe.ninja, which keeps its build pages for its own use.'
          : 'A code is read where it is: Rook contacts nobody. He does not fetch from poe.ninja, which keeps its build pages for its own use, nor from pobb.in until this copy of Rook has a contact to send with the request, as pobb.in asks.'),
      ]);
      return;
    }
    const n = g.next;
    UI.append(body, [
      h('div', { class: 'guide-head' },
        h('p', { class: 'guide-title' }, g.title),
        h('p', { class: 'muted small' }, `${g.done} of ${g.total} pieces matched${g.level ? `, you are level ${g.level}` : ''}${g.source && g.source.kind === 'link' ? `. From ${g.source.label}` : ''}.`),
      ),
      n
        ? h('div', { class: 'box box-note guide-next' },
          h('strong', null, n.status === 'later' ? `Next, at level ${n.wearAt}: ` : 'Next: '),
          n.key ? `${n.name} (${n.label.toLowerCase()}). The build runs on it.` : `${n.label}. The guide wears ${n.name}; yours is furthest behind it.`)
        : h('p', { class: 'box box-note' }, 'Every piece is matched. Nothing left to chase.'),
      g.outdated ? h('p', { class: 'box box-warn' }, g.outdated) : null,
      versus(state, panel),
      planSection(state),
      UI.heading('When each piece can be worn', 'A shared build is one finished character, so each piece sits at the point you are first high enough to wear it. Until then, wear whatever scores best. Act levels are approximate.', 'guide-h'),
      g.stages.map((s) => h('section', { class: `stage${s.reached ? ' is-reached' : ''}` },
        h('h3', { class: 'stage-name' }, s.name, h('span', { class: 'stage-level muted' }, s.id === 'endgame' ? '' : `around level ${s.level}`), h('span', { class: 'stage-count muted' }, `${s.done} of ${s.pieces.length}`)),
        h('ul', { class: 'pieces' }, s.pieces.map((p) => pieceRow(state, panel, p))),
      )),
      h('div', { class: 'row guide-actions' },
        h('button', { class: 'btn btn-quiet btn-small', type: 'button', title: 'Value gear the way the guide’s finished build does', onclick: () => UI.run('guide.useWeights') }, 'Use the guide’s stat weights'),
        take,
        h('button', { class: 'link', type: 'button', onclick: () => UI.run('guide.forget') }, g.switch || g.earlier ? 'Forget all these builds' : 'Forget this guide'),
      ),
    ]);
  }

  // ------------------------------------------------------------------ panel

  UI.definePanel('gear', {
    title: 'Gear checker',
    width: 664,
    render(body, state, panel) {
      const l = local(panel);
      // Windows opened by older links ("all slots") land on the matching view.
      if (l.tab === 'all') { l.tab = 'find'; l.view = 'matrix'; }
      const tab = tabsNow(state).some((t) => t.id === l.tab) ? l.tab : 'find';
      l.tab = tab;
      if (l.view === 'matrix' && !shows(state, 'bestBuys')) l.view = 'slot';
      const starting = tab === 'find' && l.view !== 'matrix' && !state.build && !state.slots.some((s) => s.item);
      body.appendChild(statusHeader(state, panel, starting));
      body.appendChild(tabBar(panel, state));
      const page = h('div', { class: 'tab-page', role: 'tabpanel' });
      body.appendChild(page);
      const draw = { find: findTab, compare: compareTab, guide: guideTab, weights: weightsTab }[tab] || findTab;
      draw(page, state, panel);
    },
  });
})();
