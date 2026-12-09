'use strict';

/** Settings window. */
(function () {
  const UI = window.RookUI;
  const { h } = UI;

  const LOUDNESS = [
    { id: 'silent', label: 'Silent', hint: 'Never speaks. He naps; the windows still work, and a copied item still gets its plain answer.' },
    { id: 'quiet', label: 'Quiet', hint: 'Upgrades, the crafting coach, and notices about your guide.' },
    { id: 'normal', label: 'Normal', hint: 'Also the first-time hint about bringing a build, and the odd remark when you die (if you read his lines).' },
    { id: 'chatty', label: 'Chatty', hint: 'Comments on junk too.' },
  ];
  const ALERTS = [
    { id: 'answers', label: 'Marks, and a line only for answers', hint: 'A “!” or “?” on him when he has something for you. A short line of text only when he answers something you just did.' },
    { id: 'line', label: 'A short line for everything', hint: 'Small text for a few seconds, passing remarks included. It never takes a click and fades when the pointer comes near.' },
    { id: 'mark', label: 'Only a mark on him', hint: 'Nothing to read until you rest the pointer on him.' },
  ];
  const WAKE = [
    { id: 'auto', label: 'At once in town, after a rest elsewhere', hint: 'Out of town the pointer has to rest on him for a moment, so a stray click in a fight goes to the game and not to him.' },
    { id: 'rest', label: 'Always after a rest', hint: 'The pointer has to rest on him for a moment, wherever you are.' },
    { id: 'touch', label: 'At once, everywhere', hint: 'He answers as soon as the pointer touches him.' },
  ];
  const DOCK = [
    { id: 'auto', label: 'Away from Rook' },
    { id: 'left', label: 'Left edge' },
    { id: 'right', label: 'Right edge' },
    { id: 'inventory', label: 'Beside Inventory', hint: 'Between the game’s stash and Inventory, so both stay in view' },
  ];
  const ROOM = [
    { id: 'slim', label: 'Slim', hint: 'A fifth of the screen on each side.' },
    { id: 'regular', label: 'Regular', hint: 'A quarter of the screen on each side.' },
    { id: 'roomy', label: 'Roomy', hint: 'A third of the screen on each side.' },
  ];
  const TONES = [
    { id: 'grim', label: 'Grim', hint: 'Dry and unimpressed.' },
    { id: 'gentle', label: 'Gentle', hint: 'Plain and kind.' },
  ];
  const SIZES = [
    { id: 'small', label: 'Small' },
    { id: 'medium', label: 'Medium' },
    { id: 'large', label: 'Large' },
  ];
  const PET = [
    { id: 'lively', label: 'Lively', hint: 'Fidgets every few seconds' },
    { id: 'calm', label: 'Calm', hint: 'Fidgets now and then' },
    { id: 'still', label: 'Still', hint: 'No movement unless he is talking or flying' },
  ];
  const HOTKEYS = [
    { id: 'summon', label: 'Bring Rook up, or put him away' },
    { id: 'toggleOverlay', label: 'Show or hide everything' },
    { id: 'readClipboard', label: 'Read what I just copied' },
    { id: 'copyRead', label: 'Copy the item under the pointer and read it (the one-key way)' },
  ];

  /** Size on screen, the part of a wide screen kept to, the window's background and the contrast. */
  function sizeSection(s) {
    const d = UI.display || null;
    const auto = d && Number.isFinite(d.autoScale) ? Math.round(d.autoScale * 100) : null;
    const sizes = [0.9, 1, 1.15, 1.3, 1.5, 1.75, 2];
    const set = (patch) => UI.run('settings.set', patch);
    const ratio = d && d.height ? d.width / d.height : null;
    const wide = ratio ? ratio > 16 / 9 + 0.05 : true;
    const sizeButton = (value, label) => h('button', {
      class: `size-choice${s.uiScale === value ? ' is-on' : ''}`,
      type: 'button',
      'aria-pressed': String(s.uiScale === value),
      onclick: () => set({ uiScale: value }),
    }, label);
    // Four choices in words; every size by number is a press away for whoever wants one.
    const named = [['auto', auto ? `Auto (${auto}%)` : 'Auto'], [1.15, 'Larger'], [1.3, 'Large'], [1.5, 'For a TV']];
    const exact = sizeSection.all || !named.some(([v]) => v === s.uiScale);
    return [
      UI.heading('Size on screen', 'Auto goes by your screen: larger on 1440p and 4K.'),
      h('div', { class: 'size-choices', role: 'group', 'aria-label': 'Size on screen' },
        exact
          ? [sizeButton('auto', auto ? `Auto (${auto}%)` : 'Auto'), sizes.map((v) => sizeButton(v, `${Math.round(v * 100)}%`))]
          : [named.map(([v, label]) => sizeButton(v, label)), h('button', { class: 'link', type: 'button', onclick: () => { sizeSection.all = true; UI.refreshPanel('settings'); } }, 'Every size')],
      ),
      // Only where it does something: a screen no wider than 16:9 has no middle area to keep to.
      wide ? UI.heading('On a wide screen', 'On an ultra-wide, Rook and his window can keep to a 16:9 or 21:9 area in the middle, closer to where you are looking, instead of the far edges. If the game shows black bars at the sides, “Whole screen” with a slim strip puts him in the bars.') : null,
      !wide ? null : UI.segmented({
        label: 'On a wide screen',
        options: [{ id: 'full', label: 'Whole screen' }, { id: '21:9', label: 'Middle 21:9' }, { id: '16:9', label: 'Middle 16:9' }],
        value: s.frame || 'full',
        onPick: (id) => set({ frame: id }),
      }),
    ];
  }

  /** The window: when Rook is on screen, how solid the window is, and the contrast. (Advanced, Window.) */
  function windowRows(s) {
    const set = (patch) => UI.run('settings.set', patch);
    return h('div', { class: 'signals' },
      UI.fieldRow('Rook on screen', UI.segmented({
        label: 'When Rook is on screen',
        options: [{ id: 'call', label: 'When I call him' }, { id: 'always', label: 'Always' }],
        value: s.presence === 'always' ? 'always' : 'call',
        onPick: (id) => set({ presence: id }),
      }), s.presence === 'always'
        ? 'Rook sits at the edge of the screen all the time, as he used to.'
        : `${(s.hotkeys && s.hotkeys.summon) || 'Shift+Tab'} brings Rook and his window up as you left them; the same key puts them away, and nothing is on screen in between. He shows himself for a moment when he has something to say.`),
      UI.fieldRow('Transparency', UI.slider({
        label: 'How see-through the window is',
        value: 100 - (Number.isFinite(s.opacity) ? s.opacity : 98),
        min: 0,
        max: 60,
        step: 2,
        unit: '%',
        onInput: (v) => UI.applyLook({ ...s, opacity: 100 - v }),
        onChange: (v) => set({ opacity: 100 - v }),
      }), 'Drag to the right and the game shows through Rook’s window. It stops at 60%, where his text is still readable.'),
      UI.fieldRow('Contrast', UI.segmented({
        label: 'Contrast',
        options: [{ id: 'normal', label: 'Normal' }, { id: 'high', label: 'High' }],
        value: s.contrast || 'normal',
        onPick: (id) => set({ contrast: id }),
      }), 'High contrast brightens grey text and edges.'),
      UI.fieldRow('Place and size', h('div', { class: 'row' },
        h('button', { class: 'btn btn-quiet btn-small', type: 'button', disabled: !s.windowBox, onclick: () => set({ windowBox: null }) }, 'Put it back at the edge'),
      ), 'Hold the left mouse button on the top of Rook’s window to move it, or on one of its corners to make it larger or smaller. It stays where you leave it. This button, or ⇄ on the window, puts it back at the edge of the screen at its usual size.'),
    );
  }

  /**
   * A newer Rook. At the top of Settings only when there is one to offer; under About always, with the button
   * that looks now. Nothing is fetched or installed until "Install it" is pressed.
   */
  function updateBox(state, about) {
    const u = state.update || { status: 'idle' };
    const skipped = u.version && state.settings.skipVersion === u.version;
    const offer = u.status === 'available' || u.status === 'downloading' || u.status === 'installing';
    if (!about && (!offer || skipped)) return null;
    const look = h('button', { class: 'btn btn-quiet btn-small', type: 'button', disabled: u.status === 'checking', onclick: () => UI.run('update.check') }, u.status === 'checking' ? 'Looking…' : 'Check for a newer Rook');
    if (!offer) {
      return h('div', { class: 'row' }, look,
        u.status === 'current' ? h('span', { class: 'muted small', role: 'status' }, `Rook ${state.version} is the newest.`) : null,
        u.status === 'failed' ? h('span', { class: 'muted small', role: 'status' }, u.problem) : null);
    }
    const busy = u.status !== 'available';
    return h('div', { class: 'box update-box' },
      h('p', null, h('strong', null, `Rook ${u.version} is out. `), `You have ${state.version}.`),
      u.notes && u.notes.length ? h('ul', { class: 'update-notes' }, u.notes.map((n) => h('li', null, n))) : null,
      u.status === 'downloading' ? h('p', { class: 'small', role: 'status' }, 'Fetching the setup file…') : null,
      u.status === 'installing' ? h('p', { class: 'small', role: 'status' }, 'Installing: Rook will close and come back.') : null,
      u.problem ? h('p', { class: 'box box-warn', role: 'alert' }, u.problem) : null,
      h('div', { class: 'row' },
        u.canInstall
          ? h('button', { class: 'btn btn-primary btn-small', type: 'button', disabled: busy, onclick: () => UI.run('update.install') }, 'Install it and restart Rook')
          : h('span', { class: 'small' }, u.installed ? 'This release has no setup file yet.' : 'Close Rook and double-click update.bat in his folder to get it.'),
        h('button', { class: 'link', type: 'button', onclick: () => UI.run('update.page') }, 'Read about it on Rook’s page'),
        about || busy ? null : h('button', { class: 'link', type: 'button', onclick: () => UI.run('settings.set', { skipVersion: u.version }) }, 'Skip this one'),
        UI.help('Rook fetches the setup file from his own page on GitHub, checks it against the checksum published with it, closes, installs and starts again. Your settings are kept. Windows may ask you to allow the setup file, because Rook is not signed by a paid certificate.', 'the update'),
      ),
    );
  }

  function choice(name, options, current, onPick) {
    return h('div', { class: 'choices', role: 'radiogroup', 'aria-label': name }, options.map((o) =>
      h('button', { class: `choice${current === o.id ? ' is-on' : ''}`, type: 'button', role: 'radio', 'aria-checked': String(current === o.id), onclick: () => onPick(o.id) },
        h('span', { class: 'choice-mark', 'aria-hidden': 'true' }),
        h('span', { class: 'choice-text' }, h('span', { class: 'choice-label' }, o.label), h('span', { class: 'choice-hint' }, o.hint)),
      ),
    ));
  }

  // What can be shown or left out. A preset sets most of these; each can also be set by hand.
  const SHOWS = [
    { id: 'scores', label: 'Item values', hint: 'The number Rook gives each item by your stat weights, and what it is made of.' },
    { id: 'graph', label: 'The value-against-price graph', hint: 'Every listing as a dot, with the best-for-the-price line.' },
    { id: 'bestBuys', label: 'Best buys for a budget', hint: 'The most gain a total budget buys across all slots.' },
    { id: 'weights', label: 'The Stat weights tab', hint: 'Set by hand what each stat is worth to your build.' },
    { id: 'guide', label: 'The Guide tab', hint: 'A build to gear towards.' },
    { id: 'craftDetail', label: 'Crafting detail', hint: 'Each Modifier’s tier, and everything that can still roll on the item.' },
    { id: 'costs', label: 'Crafting costs', hint: 'What a craft has cost, what each step costs, and whether buying is cheaper.' },
    { id: 'coach', label: 'The Crafting coach page' },
  ];

  // Which heading each section sits under, and what the closed heading says about it.
  const GROUPS = [
    { id: 'detail', title: 'What is shown', hint: 'Values, the graph, tabs and pages, each on its own switch', sections: ['What is shown'] },
    { id: 'vendor', title: 'Vendor search', hint: 'The search Rook copies for vendors, and your own', sections: ['Vendor search'] },
    { id: 'rook', title: 'Rook', hint: 'Size, alerts, how much he talks, when he wakes', sections: ['Rook', 'How he tells you things', 'How much he talks', 'His manner', 'When he answers the pointer'] },
    { id: 'window', title: 'Window', hint: 'Called up or always there, transparency, which edge, put away out of town', sections: ['Window'] },
    { id: 'keys', title: 'Hotkeys', hint: 'Bring Rook up, hide everything', sections: ['Hotkeys'] },
    { id: 'game', title: 'Game and build', hint: 'Copying items, Path of Building, the game log', sections: ['Copying items', 'Path of Building', 'Game log'] },
    { id: 'trade', title: 'Trade site', hint: 'Sign in, where listings open, stat list', sections: ['Trade site account', 'Trade site data'] },
    { id: 'setup', title: 'Set-up help', hint: 'The Getting started guide, and Path of Building step by step', sections: ['Set-up help'] },
    { id: 'about', title: 'About', hint: 'What Rook reads, support, quit', sections: ['Support', 'About'] },
  ];

  /** Gather the flat sections under their headings; only the ones the player opened are drawn open. */
  function fold(body, flat, panel) {
    const open = (panel.local.folds = panel.local.folds || {});
    const parts = new Map(GROUPS.map((g) => [g.id, []]));
    let group = GROUPS[0];
    for (const node of Array.from(flat.childNodes)) {
      if (node.nodeType === 1 && node.classList.contains('section-title')) {
        group = GROUPS.find((g) => g.sections.includes((node.dataset.title || node.textContent))) || group;
        // A heading that only repeats its group's name is dropped.
        if (group.sections.length === 1 || (node.dataset.title || node.textContent) === group.title) continue;
      }
      parts.get(group.id).push(node);
    }
    for (const g of GROUPS) {
      const nodes = parts.get(g.id);
      if (!nodes.length) continue;
      const isOpen = Boolean(open[g.id]) || (g.id === 'keys' && Boolean(panel.local.capturing));
      body.appendChild(
        h('section', { class: `fold${isOpen ? ' is-open' : ''}` },
          h('button', { class: 'fold-head', type: 'button', 'aria-expanded': String(isOpen), onclick: () => { open[g.id] = !isOpen; UI.refreshPanel('settings'); } },
            h('span', { class: 'fold-mark', 'aria-hidden': 'true' }, isOpen ? '–' : '+'),
            h('span', { class: 'fold-title' }, g.title),
            h('span', { class: 'fold-hint' }, g.hint),
          ),
          isOpen ? h('div', { class: 'fold-body' }, nodes) : null,
        ),
      );
    }
  }

  /**
   * The vendor search, for those who want to see or change it: Rook's string
   * as it stands, and strings of the player's own to copy with one press.
   */
  function vendorGroup(state) {
    const v = state.vendor;
    if (!v) return null; // the data file is missing
    const copy = (which) => UI.call('vendor.copy', Number.isInteger(which) ? { which } : {}).then(() => UI.notice('Copied. At a vendor: Ctrl+F, then Ctrl+V.', 'ok'), (err) => UI.notice(err.message));
    const field = (value, which) => h('input', {
      class: 'vendor-text',
      type: 'text',
      spellcheck: 'false',
      maxlength: String(v.limit),
      'aria-label': which === null ? 'A vendor search of your own' : 'Your vendor search',
      placeholder: 'A search of your own, for example "crossbow|movement speed"',
      value,
      onchange: (e) => {
        const text = e.target.value.trim();
        if (text) UI.run('vendor.save', which === null ? { text } : { text, which });
        else if (which !== null) UI.run('vendor.forget', { which });
      },
    });
    // Flat, like every other group: the heading says which fold these go under.
    return [
      UI.heading('Vendor search', `What “Copy vendor search” puts on the clipboard. Rook writes it again whenever your build or checklist changes. Your own searches (up to ${v.maxSaved}) are kept below: terms are joined with | and the whole string sits in double quotes, and Rook does not change those.`),
      v.text
        ? h('div', { class: 'vendor-own' },
            h('code', { class: 'vendor-string' }, v.text),
            h('ul', { class: 'vendor-why' }, v.terms.map((t) => h('li', null, h('code', null, t.term), ` ${t.label}: ${t.why}.`))),
            h('p', { class: 'muted small' },
              `${v.length} of ${v.limit} characters.`,
              v.left.length ? ` Left out to keep it short: ${v.left.slice(0, 4).join(', ')}${v.left.length > 4 ? ` and ${v.left.length - 4} more` : ''}.` : ''),
            h('div', { class: 'row' },
              h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => copy(null) }, 'Copy'),
              v.saved.length < v.maxSaved
                ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', title: 'Keeps this string in your own list below, where you can change it', onclick: () => UI.run('vendor.save', { text: v.text }) }, 'Keep a copy to change')
                : null,
            ))
        : h('p', { class: 'muted small' }, 'Import your build and Rook writes a vendor search from it.'),
      h('p', { class: 'muted small' }, 'Your own searches'),
      h('ul', { class: 'vendor-saved' },
        v.saved.map((text, i) => h('li', null,
          field(text, i),
          h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => copy(i) }, 'Copy'),
          h('button', { class: 'link', type: 'button', onclick: () => UI.run('vendor.forget', { which: i }) }, 'Remove'),
        )),
        v.saved.length < v.maxSaved ? h('li', null, field('', null)) : null,
      ),
    ];
  }

  function hotkeyRow(state, panel, def) {
    const capturing = panel.local.capturing === def.id;
    const change = () => {
      panel.local.capturing = def.id;
      UI.refreshPanel('settings');
      UI.captureKeys((accelerator) => {
        panel.local.capturing = null;
        if (accelerator) UI.run('settings.set', { hotkeys: { [def.id]: accelerator } });
        else UI.refreshPanel('settings');
      });
    };
    return UI.fieldRow(def.label, h('div', { class: 'hotkey' },
      h('kbd', { class: `keys${capturing ? ' is-capturing' : ''}` }, capturing ? 'Press the new keys' : state.settings.hotkeys[def.id] || 'none'),
      capturing ? h('span', { class: 'muted small' }, 'Esc cancels') : h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: change }, 'Change'),
    ));
  }

  UI.definePanel('settings', {
    title: 'Settings',
    width: 404,
    render(body, state, panel) {
      const s = state.settings;
      const signedIn = state.trade.auth && state.trade.auth.signedIn === true;
      const source = state.build && state.build.source;
      const following = source && source.kind === 'file';

      // Everything is written out flat below, then gathered under a few headings that open and close.
      const flat = h('div');
      UI.append(flat, [
        h('h3', { class: 'section-title' }, 'What is shown'),
        SHOWS.map((def) => UI.toggle({
          label: def.label,
          hint: def.hint,
          checked: Boolean(s.show && s.show[def.id]),
          onChange: (v) => UI.run('settings.set', { show: { [def.id]: v } }),
        })),
        UI.toggle({
          label: 'Only search for items I can wear',
          hint: 'Leaves out listings that need a higher level, or more Strength, Dexterity or Intelligence, than your build has.',
          checked: s.wearableOnly !== false,
          onChange: (v) => UI.run('settings.set', { wearableOnly: v }),
        }),
        UI.toggle({
          label: 'Include uniques in searches',
          hint: 'Uniques may come back with everything else, and while you level Rook also looks for cheap ones you can wear. He counts only their ordinary stats.',
          checked: s.includeUniques !== false,
          onChange: (v) => UI.run('settings.set', { includeUniques: v }),
        }),
        UI.toggle({
          label: 'List uniques after upgrades that fit your build',
          hint: 'An upgrade marked Utility, Tech or Synergy brings something Rook can name. A unique is still checked and shown, but listed after those and given none of the labels, since Rook counts only its ordinary stats.',
          checked: s.uniquesAfterFit !== false,
          onChange: (v) => UI.run('settings.set', { uniquesAfterFit: v }),
        }),
        vendorGroup(state),
        UI.heading('Rook', 'Rest the pointer on him for his card; keep it there and he likes it. Drag him to move his perch: he keeps to the edges of the screen.'),
        UI.fieldRow('Size', UI.segmented({ label: 'Rook’s size', options: SIZES, value: s.crowSize, onPick: (id) => UI.run('settings.set', { crowSize: id }) })),
        UI.fieldRow('Fidgeting', UI.segmented({ label: 'How much Rook fidgets', options: PET, value: s.pet, onPick: (id) => UI.run('settings.set', { pet: id }) }), (PET.find((p) => p.id === s.pet) || PET[1]).hint),

        h('h3', { class: 'section-title' }, 'How he tells you things'),
        choice('How he tells you things', ALERTS, ALERTS.some((a) => a.id === s.alerts) ? s.alerts : 'answers', (id) => UI.run('settings.set', { alerts: id })),
        UI.toggle({
          label: 'Fly over to an upgrade',
          hint: 'Off: he says so from his perch. On: he flies to the item you copied, points for a moment and goes home. Away from his perch he never takes a click.',
          checked: s.pointAt === 'fly',
          onChange: (v) => UI.run('settings.set', { pointAt: v ? 'fly' : 'perch' }),
        }),
        UI.heading('How much he talks', 'A notice waits until you are in town or a hideout, and you get one new notice each time you come back. Only an answer to something you just did comes at once.'),
        choice('How much he talks', LOUDNESS, s.chattiness, (id) => UI.run('settings.set', { chattiness: id })),
        h('h3', { class: 'section-title' }, 'His manner'),
        choice('His manner', TONES, s.tone, (id) => UI.run('settings.set', { tone: id })),

        h('h3', { class: 'section-title' }, 'When he answers the pointer'),
        choice('When he answers the pointer', WAKE, WAKE.some((w) => w.id === s.wake) ? s.wake : 'auto', (id) => UI.run('settings.set', { wake: id })),
        state.where === 'unknown' ? h('p', { class: 'muted small' }, 'Rook tells town from elsewhere by the game log. Until the log has said where you are, he waits for a rest.') : null,

        h('h3', { class: 'section-title' }, 'Window'),
        windowRows(s),
        UI.fieldRow('Opens on', UI.segmented({ label: 'The edge Rook’s window opens on', options: DOCK, value: DOCK.some((d) => d.id === s.dock) ? s.dock : 'auto', onPick: (id) => UI.dockTo(id) })),
        UI.fieldRow('Room at the edges', UI.segmented({ label: 'How much of each screen edge Rook may use', options: ROOM, value: ROOM.some((r) => r.id === s.room) ? s.room : 'regular', onPick: (id) => UI.run('settings.set', { room: id }) }),
          `${(ROOM.find((r) => r.id === s.room) || ROOM[1]).hint} Rook and his window keep to those strips; the middle is left to the game.`),
        UI.toggle({
          label: 'Put the window away when I leave town',
          hint: 'Open the window again from Rook’s card and it is where you left it.',
          checked: s.tidy !== false,
          onChange: (v) => UI.run('settings.set', { tidy: v }),
        }),

        h('h3', { class: 'section-title' }, 'Copying items'),
        UI.copyStatus(state),
        UI.fieldRow('Rook reads a copy', UI.segmented({
          label: 'How you show Rook an item',
          options: [{ id: 'one', label: 'One key' }, { id: 'key', label: 'Two keys' }],
          value: s.clipboardMode === 'key' ? 'key' : 'one',
          onPick: (id) => UI.run('settings.set', { clipboardMode: id }),
        }), s.clipboardMode === 'key'
          ? `Copy an item in game (Ctrl+Alt+C), then press ${(s.hotkeys && s.hotkeys.readClipboard) || 'his key'}. Use this if the one key does nothing on your PC.`
          : `Hover an item and press ${(s.hotkeys && s.hotkeys.copyRead) || 'Ctrl+C'}. Rook presses the game’s own copy-with-details key for you, once, and reads the item. In any other program the same keys copy as they always do. Change the key under Hotkeys.`),
        UI.toggle({
          label: 'Notice the same item copied twice',
          hint: 'Empties the clipboard once Rook has read an item. Leave this off if you paste items into Path of Building or other tools.',
          checked: s.clearClipboard,
          onChange: (v) => UI.run('settings.set', { clearClipboard: v }),
        }),

        h('h3', { class: 'section-title' }, 'Path of Building'),
        h('p', null, following
          ? `Following the saved build “${source.name}”. Rook reads it again each time you save in Path of Building.`
          : state.build ? 'Your build came from a code. Follow the saved file instead and it stays up to date by itself.' : 'No build yet.'),
        following ? h('p', { class: 'path' }, source.path) : null,
        h('div', { class: 'row' },
          h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => UI.openPanel('gear', { tab: 'find', view: 'slot', open: { build: true } }) }, following ? 'Change the build' : 'Choose a build'),
          following ? h('button', { class: 'link', type: 'button', onclick: () => UI.run('build.resync') }, 'Read it again now') : null,
          h('button', { class: 'link', type: 'button', onclick: () => UI.openPanel('pob') }, 'How to set up Path of Building'),
        ),

        UI.heading('Trade site account', 'Signing in happens on the official site, in its own window. If you sign in there through Steam, Epic or another service, that service’s own page shows in the same window; its title says which site you are on. Rook never sees your password. The site’s session cookie is kept in Rook’s data folder on this computer and is only ever sent back to pathofexile.com. The trade site only ranks by stat weights for signed-in accounts; signed out, Rook still searches, more simply.'),
        h('p', null, signedIn ? 'Signed in on pathofexile.com.' : 'Not signed in.'),
        h('div', { class: 'row' },
          signedIn
            ? h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => UI.run('auth.signOut') }, 'Sign out and delete the saved session')
            : h('button', { class: 'btn btn-small', type: 'button', onclick: () => UI.run('auth.signIn') }, 'Sign in on pathofexile.com'),
          h('button', { class: 'link', type: 'button', onclick: () => UI.run('auth.check') }, 'Check again'),
        ),
        UI.fieldRow('Listings open in',
          UI.segmented({ label: 'Where trade site pages open', options: [{ id: 'rook', label: 'Rook’s window' }, { id: 'browser', label: 'My browser' }], value: s.tradeIn === 'browser' ? 'browser' : 'rook', onPick: (id) => UI.run('settings.set', { tradeIn: id }) }),
          s.tradeIn === 'browser'
            ? 'Your own browser, with whichever account is signed in there.'
            : 'A window of Rook’s that shows pathofexile.com and nothing else, signed in with him. It is put away when you walk out of town.'),

        UI.heading('Trade site data', 'Rook keeps the list for a week. Fetch it again after a patch, and on the day 1.0 arrives: stats can change, and an old list would search by ones the site no longer has.'),
        h('p', null, state.trade.statsSource === 'trade site' || state.trade.statsSource === 'trade site (saved)'
          ? `Stat list from the trade site${state.trade.statsAt ? `, fetched ${UI.ago(state.trade.statsAt)}` : ''}.`
          : 'Using the built-in stat list until the first search fetches the trade site’s own.'),
        h('div', { class: 'row' },
          h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: async () => { const r = await UI.run('trade.refreshStats'); if (r) UI.notice(`Stat list fetched: ${r.stats} stats.`, 'ok'); } }, 'Fetch it again'),
        ),

        h('h3', { class: 'section-title' }, 'Game log'),
        state.log.found
          ? h('p', { class: 'path' }, state.log.path)
          : h('p', { class: 'box box-warn' }, state.log.path ? `Not found: ${state.log.path}` : 'Client.txt has not been found yet.'),
        h('div', { class: 'row' },
          h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => UI.run('log.pick') }, 'Choose Client.txt'),
          h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => UI.run('log.auto') }, 'Look in the usual places'),
        ),

        UI.heading('Hotkeys', 'The first one brings up Rook’s card and the window you last had open, exactly as you left it; press it again and both are put away. Pick combinations the game does not use. The copy key may be Ctrl+C: in the game Rook answers it by pressing the game’s own Ctrl+Alt+C once, and in every other program he hands it straight back, so it copies as usual. Ctrl+Alt+C itself stays the game’s.'),
        HOTKEYS.map((def) => hotkeyRow(state, panel, def)),
        /^Shift\+Tab$/i.test(state.settings.hotkeys.summon || '') ? h('p', { class: 'muted small' }, 'While Rook runs, Shift+Tab is his in every program. Steam’s overlay uses the same keys by default: if you want both, change one of them (Steam: Settings, In Game).') : null,

        h('h3', { class: 'section-title' }, 'Set-up help'),
        h('p', null, 'Getting started walks through setting Rook up, one step at a time. Path of Building, step by step, is the long version of its biggest step: installing Path of Building, getting your character into it, and saving it so Rook can read it.'),
        h('div', { class: 'row' },
          h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => UI.openPanel('start') }, 'Open Getting started'),
          h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => UI.openPanel('pob') }, 'Path of Building, step by step'),
        ),

        state.support && state.support.donateUrl ? h('h3', { class: 'section-title' }, 'Support') : null,
        state.support && state.support.donateUrl
          ? [
              h('p', null, 'Rook is free, and nothing in him is behind a payment. If he has been useful and you would like to chip in, thank you. It is entirely up to you.'),
              h('div', { class: 'row' }, h('button', { class: 'btn btn-small', type: 'button', onclick: () => UI.run('open.donate') }, state.support.donateLabel), h('span', { class: 'muted small' }, 'Opens in your browser.')),
            ]
          : null,

        h('h3', { class: 'section-title' }, 'About'),
        h('p', null, `Rook ${state.version}. He reads four things: items and build codes you copy, the game’s log file, the build file Path of Building saves, and the official trade site when you ask for a search. He never reads the game’s memory, and the only thing he ever presses in the game is its own copy key, once, when you press his (or nothing at all, with “Two keys”). On the trade site he does one thing for you, and only when you press Travel to Hideout: he sends the request that the site’s own button sends. If you give him a pobb.in link as a guide, he fetches that one build from pobb.in, once, when you press the button, at the address pobb.in publishes for tools and with his name on the request. When he starts he looks once at his own page on GitHub for a newer version (you can switch that off below), and fetches the setup file from there only when you press Install. He fetches nothing from poe.ninja. Rook keeps to the terms and stated wishes of the sites and tools he builds on; the README lists each one.`),
        h('p', { class: 'muted small' }, 'This product isn’t affiliated with or endorsed by Grinding Gear Games in any way.'),
        updateBox(state, true),
        UI.toggle({
          label: 'Look for a newer Rook when he starts',
          hint: 'One look at Rook’s page on GitHub each time he starts. It sends his version number and nothing about you or the game. Nothing is installed unless you press the button.',
          checked: s.updates !== false,
          onChange: (v) => UI.run('settings.set', { updates: v }),
        }),
        state.update && state.update.installed
          ? UI.toggle({
              label: 'Start Rook when Windows starts',
              hint: 'He waits out of sight until you call him, as always.',
              checked: s.startWithWindows === true,
              onChange: (v) => UI.run('settings.set', { startWithWindows: v }),
            })
          : null,
        UI.isDemo ? null : h('div', { class: 'row' }, h('button', { class: 'btn btn-quiet btn-small', type: 'button', onclick: () => UI.run('app.quit') }, 'Quit Rook')),
      ]);
      // What a player meets first: one choice of how much Rook shows, and his look. Every single switch is under Advanced.
      const local = panel.local;
      const presets = state.presets || [];
      const custom = s.preset === 'custom' || !presets.some((x) => x.id === s.preset);
      const options = presets.map((x) => ({ id: x.id, label: `${x.name}${x.for ? `: ${x.for.toLowerCase()}` : ''}`, hint: x.blurb }));
      if (custom) options.push({ id: 'custom', label: 'Custom', hint: 'Your own set-up, from the switches under Advanced.' });
      const pick = (id) => {
        if (id === 'custom' || id === s.preset) return;
        // Leaving a set-up made by hand is asked about first: a preset would replace it.
        if (custom && local.replacing !== id) {
          local.replacing = id;
          UI.refreshPanel('settings');
          return;
        }
        local.replacing = null;
        UI.run('preset.apply', id);
      };
      const asking = custom && local.replacing ? presets.find((x) => x.id === local.replacing) : null;
      const looks = state.looks || [];
      UI.append(body, [
        updateBox(state, false),
        h('h3', { class: 'section-title' }, 'How much Rook shows'),
        choice('How much Rook shows', options, custom ? 'custom' : s.preset, pick),
        // An offer Rook made and nobody answered waits here, so a mark that was never read is not lost.
        state.stageOffer && !asking
          ? h('div', { class: 'box' },
              h('p', null, `Rook thinks you are ready for ${state.stageOffer.name}. He will not switch by himself.`),
              h('div', { class: 'row' },
                h('button', { class: 'btn btn-small', type: 'button', onclick: () => UI.run('preset.apply', state.stageOffer.to) }, `Switch to ${state.stageOffer.name}`),
                h('button', { class: 'link', type: 'button', onclick: () => UI.run('notice.dismiss', `stage:${state.stageOffer.to}`) }, 'No thanks'),
              ))
          : null,
        asking
          ? h('div', { class: 'box box-warn' },
              h('p', null, `Switch to ${asking.name}? That replaces the set-up you made by hand.`),
              h('div', { class: 'row' },
                h('button', { class: 'btn btn-small', type: 'button', onclick: () => pick(asking.id) }, `Yes, use ${asking.name}`),
                h('button', { class: 'link', type: 'button', onclick: () => { local.replacing = null; UI.refreshPanel('settings'); } }, 'Keep mine'),
              ))
          : null,
        sizeSection(s),
        h('h3', { class: 'section-title' }, 'Rook’s look'),
        h('div', { class: 'looks', role: 'radiogroup', 'aria-label': 'Rook’s look' }, looks.map((look) =>
          h('button', { class: `look${s.look === look.id ? ' is-on' : ''}`, type: 'button', role: 'radio', 'aria-checked': String(s.look === look.id), title: look.name, onclick: () => UI.run('settings.set', { look: look.id }) },
            UI.sprite.portrait(look.id, 2),
            h('span', { class: 'look-name' }, look.name),
          ))),
        UI.heading('Colour scheme', 'Press or drag on the ring to pick a colour for Rook’s windows: the middle shows it as you go. The button to press next stays ember, and better and worse keep their own colours.'),
        h('div', { class: 'wheel-row' },
          UI.colourWheel({
            label: 'Colour scheme',
            value: s.tint,
            onInput: (hue) => UI.applyLook({ ...s, tint: hue }),
            onChange: (hue) => UI.run('settings.set', { tint: hue }),
          }),
          h('div', { class: 'wheel-side' },
            h('button', { class: 'btn btn-quiet btn-small', type: 'button', disabled: !Number.isFinite(s.tint), onclick: () => UI.run('settings.set', { tint: null }) }, 'Rook’s own bronze'),
          ),
        ),
        UI.heading('Colours for better and worse', 'Blue and orange suit players who see green and red as one colour.'),
        h('div', { class: 'signals' },
          UI.segmented({
            label: 'Colours for better and worse',
            options: [{ id: 'greenred', label: 'Green and red' }, { id: 'blueorange', label: 'Blue and orange' }],
            value: s.signals === 'blueorange' ? 'blueorange' : 'greenred',
            onPick: (id) => UI.run('settings.set', { signals: id }),
          }),
          h('p', { class: 'muted small' },
            'Like this: ',
            h('span', { class: 'swatch gain' }, '+12 better'),
            h('span', { class: 'swatch loss' }, '−12 worse'),
            '.'),
        ),
        h('button', { class: `fold-head advanced-head${local.advanced ? ' is-open' : ''}`, type: 'button', 'aria-expanded': String(Boolean(local.advanced)), onclick: () => { local.advanced = !local.advanced; UI.refreshPanel('settings'); } },
          h('span', { class: 'fold-mark', 'aria-hidden': 'true' }, local.advanced ? '–' : '+'),
          h('span', { class: 'fold-title' }, 'Advanced'),
          h('span', { class: 'fold-hint' }, 'Every switch: layout, hotkeys, the trade site and more'),
        ),
      ]);
      if (local.advanced || local.capturing) {
        const inner = h('div', { class: 'advanced' });
        fold(inner, flat, panel);
        body.appendChild(inner);
      }
    },
  });
})();
