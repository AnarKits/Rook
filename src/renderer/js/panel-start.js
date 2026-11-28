'use strict';

/**
 * Getting started: the first thing a new player sees. One step at a time, in order,
 * each ticked off by itself when Rook can see it is done (he found the game's log, an
 * item was copied, a build is followed, the trade site is signed in) and by hand when
 * he cannot. Most of it is Path of Building, because that is where Rook learns what
 * the character is wearing and how it is built.
 *
 * It opens by itself on a new install, and stays in the window list after.
 */
(function () {
  const UI = window.RookUI;
  const { h } = UI;

  /** The steps, each with whether it is done, as Rook sees things now. */
  function steps(state) {
    const s = state.settings;
    const marks = s.setupMarks || [];
    const marked = (id) => marks.includes(id);
    return [
      { id: 'log', title: 'Let Rook find the game', done: Boolean(state.log && state.log.found), body: logStep },
      { id: 'pob', title: 'Tell Rook about your character', done: Boolean(state.build), body: characterStep, byHand: false },
      { id: 'preset', title: 'Choose how much Rook shows', done: marked('preset'), body: presetStep, byHand: true },
      { id: 'copy', title: 'Copy an item from the game', done: Boolean(state.clip && state.clip.count > 0), body: copyStep },
      { id: 'trade', title: 'Sign in to the trade site', optional: true, done: Boolean(state.trade && state.trade.auth && state.trade.auth.signedIn) || marked('trade'), body: tradeStep, byHand: true },
    ];
  }

  const mark = (state, id, on = true) => {
    const marks = new Set(state.settings.setupMarks || []);
    if (on) marks.add(id);
    else marks.delete(id);
    return UI.run('settings.set', { setupMarks: [...marks] });
  };

  // ------------------------------------------------------------------ the steps

  function logStep(state) {
    const found = state.log && state.log.found;
    return [
      h('p', null, 'Rook reads Client.txt, the log Path of Exile 2 writes as you play. From it he knows which area you are in and your level. He never touches the game itself.'),
      found
        ? h('p', { class: 'box box-ok' }, `Found: ${state.log.path}`)
        : [
            h('p', null, 'He has not found it in the usual places. It is in the game’s folder, under logs:'),
            h('ul', { class: 'start-paths' },
              h('li', null, 'Steam: …\\steamapps\\common\\Path of Exile 2\\logs\\Client.txt'),
              h('li', null, 'Standalone: …\\Grinding Gear Games\\Path of Exile 2\\logs\\Client.txt'),
            ),
            h('div', { class: 'row' },
              h('button', { class: 'btn btn-primary', type: 'button', onclick: () => UI.run('log.pick') }, 'Find Client.txt'),
              h('button', { class: 'link', type: 'button', onclick: () => UI.run('log.auto') }, 'Look again'),
            ),
            h('p', { class: 'muted small' }, 'Start the game once if you have only just installed it: the log is written on the first start.'),
          ],
    ];
  }

  function presetStep(state) {
    const current = state.settings.preset;
    return [
      h('p', null, 'You can change this whenever you like, in Settings.'),
      // How big he is drawn is settled here too: too small to read is the first thing that sends a new player away.
      UI.fieldRow('Size on screen', UI.segmented({
        label: 'Size on screen',
        options: [{ id: 'auto', label: 'Auto' }, { id: 1.15, label: 'Larger' }, { id: 1.3, label: 'Large' }, { id: 1.5, label: 'For a TV' }],
        // A size from Settings that is none of these four shows none of them chosen, so any can be pressed.
        value: [1.15, 1.3, 1.5].includes(state.settings.uiScale) ? state.settings.uiScale : Number.isFinite(state.settings.uiScale) ? null : 'auto',
        onPick: (id) => UI.run('settings.set', { uiScale: id }),
      })),
      h('div', { class: 'start-choices' },
        state.presets.map((p) =>
          h('button', {
            class: `start-choice${p.id === current ? ' is-on' : ''}`,
            type: 'button',
            'aria-pressed': String(p.id === current),
            onclick: async () => {
              await UI.run('preset.apply', p.id);
              mark(UI.state, 'preset');
            },
          },
            h('span', { class: 'start-choice-name' }, `${p.name}${p.id === 'simple' ? ' (start here)' : ''}`),
            h('span', { class: 'start-choice-for' }, p.for),
            h('span', { class: 'start-choice-blurb' }, p.blurb),
          ),
        ),
      ),
    ];
  }

  function copyStep(state) {
    const keys = UI.copyKeys(state);
    return [
      h('p', null, `In game, hover any item, in your bags or on the ground, and press ${keys}. Rook reads it and tells you whether it beats what you wear.`),
      h('p', { class: 'muted small' }, 'This is the one thing you will do most. Rook only reads what you copy. He presses nothing in the game unless you switch on the one-key way in Settings, where his key presses the game’s copy key for you, once.'),
      state.clip && state.clip.count > 0
        ? h('p', { class: 'box box-ok' }, `Read: ${state.clip.name || 'an item'}.`)
        : h('p', { class: 'muted small' }, 'This step ticks itself once Rook has read a copy.'),
    ];
  }

  /** A minute with the character sheet first; Path of Building, which reads everything, for those who want it. */
  function characterStep(state, panel) {
    const l = panel.local;
    const typed = state.build && state.build.typed;
    return [
      state.build && !typed
        ? h('p', { class: 'box box-ok' }, 'Rook has your build from Path of Building.')
        : [
            typed ? h('p', { class: 'box box-ok' }, 'Rook has your numbers. Next: show him your weapon. Hover it in game, copy it, and say you are wearing it.') : h('p', null, 'Five numbers and Rook can tell you what to fix first. It takes a minute.'),
            UI.typedForm(state, () => UI.refreshPanel('start')),
          ],
      h('button', { class: 'link', type: 'button', 'aria-expanded': String(Boolean(l.pobOpen)), onclick: () => { l.pobOpen = !l.pobOpen; UI.refreshPanel('start'); } }, l.pobOpen ? 'Hide Path of Building' : 'Or use Path of Building: reads your gear and skills too, about ten minutes'),
      l.pobOpen ? pobStep(state, panel) : null,
    ];
  }

  function pobStep(state, panel) {
    const l = panel.local;
    const files = l.files || null;
    const sub = (title, ...body) => h('li', { class: 'start-sub' }, h('p', { class: 'start-sub-title' }, title), ...body);
    return [
      h('p', null, 'Path of Building is a free planner the community makes. Rook reads the build you save there: what you wear, your skills, and your Resistances. With it he can tell what an upgrade is worth to you, not just in general.'),
      h('ol', { class: 'start-subs' },
        sub('Install Path of Building for Path of Exile 2',
          h('p', { class: 'small' }, 'Take the Setup file from its makers’ page and run it. Make sure it is the PoE2 version.'),
          h('div', { class: 'row' }, h('button', { class: 'btn btn-small', type: 'button', onclick: () => UI.run('open.pob') }, 'Open the download page')),
        ),
        sub('Let your characters be seen',
          h('p', { class: 'small' }, 'On pathofexile.com, signed in, open My Account, then Privacy, and make sure your characters are not hidden. Path of Building can only import a character the site will show it.'),
        ),
        sub('Import your character',
          h('p', { class: 'small' }, 'In Path of Building, start a new build, then press Import/Export Build at the top left. Under Character Import, type your account name exactly as pathofexile.com shows it, capitals and the # with its numbers included, and press Start. Pick your league and character, then press Passive Tree and Jewels, and Items and Skills.'),
        ),
        sub('Tell it how far into the campaign you are',
          h('p', { class: 'small' }, 'On the Configuration tab, set the resistance penalty to the act you have reached. Then Path of Building’s Resistances match your character sheet in game. (Rook puts them right himself if you forget, but the two should agree.)'),
        ),
        sub('Save it',
          h('p', { class: 'small' }, 'Press Ctrl+S and give the build a name. It goes into Documents, Path of Building (PoE2), Builds, where Rook looks.'),
        ),
        sub('Point Rook at it',
          state.build && state.build.source && state.build.source.kind === 'file'
            ? h('p', { class: 'box box-ok' }, `Following ${state.build.source.name}.`)
            : files === null
              ? h('div', { class: 'row' }, h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: () => loadFiles(panel) }, 'Show my saved builds'))
              : files.length
                ? h('ul', { class: 'files' }, files.slice(0, 5).map((f) =>
                    h('li', null, h('button', { class: 'file', type: 'button', onclick: () => follow(panel, f.path) },
                      h('span', { class: 'file-name' }, f.name),
                      h('span', { class: 'file-when' }, `saved ${UI.ago(f.at)}`),
                    ))))
                : [
                    h('p', { class: 'muted small' }, 'No saved builds found yet. Save one in Path of Building (step 5), then look again.'),
                    h('div', { class: 'row' },
                      h('button', { class: 'btn btn-small', type: 'button', onclick: () => loadFiles(panel) }, 'Look again'),
                      h('button', { class: 'link', type: 'button', onclick: () => follow(panel, null) }, 'Choose the file myself'),
                    ),
                  ],
          l.error ? h('p', { class: 'box box-warn', role: 'alert' }, l.error) : null,
        ),
        sub('Keep it up to date',
          h('p', { class: 'small' }, 'When your gear changes, press Import/Export Build in Path of Building, import the items and skills again, and press Ctrl+S. Rook reads the file again by himself.'),
        ),
      ),
      h('div', { class: 'row' }, h('button', { class: 'btn btn-small', type: 'button', onclick: () => UI.openPanel('pob') }, 'Path of Building, step by step')),
      h('p', { class: 'muted small' }, 'The long version, with what Rook reads from the file and what to do when something does not match the game.'),
      h('p', { class: 'muted small' }, `Following a build guide? Copy its Path of Building code${state.support && state.support.hasContact ? ' or link' : ''}, then open the Gear checker, Guide. Rook compares you with it.`),
      state.build ? null : h('p', { class: 'muted small' }, `No Path of Building at all? You can still hover each item you wear, press ${UI.copyKeys(state)}, and choose “I’m wearing this” on the Compare tab.`),
    ];
  }

  function tradeStep(state) {
    const signedIn = state.trade && state.trade.auth && state.trade.auth.signedIn;
    return [
      h('p', null, 'Rook searches the official trade site for upgrades. Signed in, his searches can weigh every stat your build wants at once, so the best value comes first.'),
      signedIn
        ? h('p', { class: 'box box-ok' }, 'Signed in.')
        : h('p', { class: 'muted small' }, 'You sign in on pathofexile.com, in a window of its own. Rook never sees your password.'),
      signedIn ? null : h('div', { class: 'row' },
        h('button', { class: 'btn btn-small', type: 'button', onclick: () => UI.run('auth.signIn') }, 'Sign in'),
        h('button', { class: 'link', type: 'button', onclick: () => mark(state, 'trade') }, 'Not now'),
      ),
    ];
  }

  // ------------------------------------------------------------------ helpers

  async function loadFiles(panel) {
    try {
      const found = await UI.call('build.files');
      panel.local.files = (found && found.files) || [];
      panel.local.error = null;
    } catch (err) {
      panel.local.files = [];
      panel.local.error = err.message || String(err);
    }
    UI.renderPanels();
  }

  async function follow(panel, path) {
    try {
      if (path) await UI.call('build.follow', path);
      else await UI.call('build.pick');
      panel.local.error = null;
    } catch (err) {
      panel.local.error = err.message || String(err);
    }
    UI.renderPanels();
  }

  // ------------------------------------------------------------------ the page

  UI.definePanel('start', {
    title: 'Getting started',
    width: 440,
    render(body, state, panel) {
      const list = steps(state);
      const needed = list.filter((s) => !s.optional);
      const doneCount = needed.filter((s) => s.done).length;
      const firstOpen = list.find((s) => !s.done);
      const open = panel.local.open || {};

      UI.append(body, [
        h('p', { class: 'lede' }, 'A few steps, a couple of minutes. Each one ticks itself when Rook can see it is done.'),
        // The count is of the steps that must be done; the ones that can be skipped are counted apart, and only while they are open.
        h('p', { class: 'start-count', role: 'status' }, (() => {
          const skippable = list.filter((s) => s.optional && !s.done).length;
          return `${doneCount} of ${needed.length} steps done${skippable ? `, plus ${skippable} you can skip` : ''}`;
        })()),
        h('ol', { class: 'start-steps' }, list.map((step, i) => {
          const shown = step.id in open ? open[step.id] : step === firstOpen;
          return h('li', { class: `start-step${step.done ? ' is-done' : ''}${shown ? ' is-open' : ''}` },
            h('button', {
              class: 'start-head',
              type: 'button',
              'aria-expanded': String(shown),
              onclick: () => { panel.local.open = { ...open, [step.id]: !shown }; UI.renderPanels(); },
            },
              h('span', { class: 'start-mark', 'aria-hidden': 'true' }, step.done ? '✓' : String(i + 1)),
              h('span', { class: 'start-title' }, step.title),
              h('span', { class: 'start-state' }, step.done ? 'Done' : step.optional ? 'Optional' : 'To do'),
            ),
            shown ? h('div', { class: 'start-body' },
              step.body(state, panel),
              step.byHand && !step.done && step.id === 'preset'
                ? h('div', { class: 'row' }, h('button', { class: 'btn btn-primary', type: 'button', onclick: () => mark(state, step.id) }, `Continue with ${((state.presets || []).find((x) => x.id === state.settings.preset) || { name: 'this' }).name}`))
                : null,
            ) : null,
          );
        })),
        h('div', { class: 'start-foot' },
          doneCount === needed.length
            ? h('p', null, 'That is everything. Rook sits on his perch at the edge of the screen: rest the pointer on him for his card. Once you press Finish, this guide moves out of his window list, to Settings, Advanced, Set-up help.')
            : h('p', { class: 'muted small' }, 'Leave it whenever you like. It opens again next time until it is done, and until then it is in Rook’s window list under Getting started. After that it is in Settings, Advanced, Set-up help.'),
          h('div', { class: 'row' },
            doneCount === needed.length
              ? h('button', { class: 'btn btn-primary', type: 'button', onclick: async () => { await UI.run('settings.set', { setupDone: true }); UI.closePanel('start'); } }, 'Finish')
              : [
                  h('button', { class: 'btn', type: 'button', onclick: () => UI.closePanel('start') }, 'Close for now'),
                  state.settings.setupDone
                    ? null
                    : h('button', { class: 'link', type: 'button', onclick: async () => { await UI.run('settings.set', { setupDone: true }); UI.closePanel('start'); } }, 'Don’t open this on start'),
                ],
          ),
        ),
      ]);
    },
  });
})();
