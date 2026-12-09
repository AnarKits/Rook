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
      h('p', null, 'Rook reads Client.txt, the game’s log, for your area and level. He never touches the game itself.'),
      found
        ? h('p', { class: 'box box-ok' }, `Found: ${state.log.path}`)
        : [
            h('p', null, 'Not found yet. It is in the game’s folder, under logs:'),
            h('ul', { class: 'start-paths' },
              h('li', null, 'Steam: …\\steamapps\\common\\Path of Exile 2\\logs\\Client.txt'),
              h('li', null, 'Standalone: …\\Grinding Gear Games\\Path of Exile 2\\logs\\Client.txt'),
            ),
            h('div', { class: 'row' },
              h('button', { class: 'btn btn-primary', type: 'button', onclick: () => UI.run('log.pick') }, 'Find Client.txt'),
              h('button', { class: 'link', type: 'button', onclick: () => UI.run('log.auto') }, 'Look again'),
            ),
            h('p', { class: 'muted small' }, 'Just installed? Start the game once: that writes the log.'),
          ],
    ];
  }

  function presetStep(state) {
    const current = state.settings.preset;
    return [
      h('p', null, 'Change it any time in Settings.'),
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
      h('p', null, `In game, hover any item, in your bags or on the ground, and press ${keys}. Rook says if it beats what you wear.`),
      h('p', { class: 'muted small' }, 'Rook only reads what you copy. The only thing Rook ever presses in the game is its own copy key, once, when you press his.'),
      state.clip && state.clip.count > 0
        ? h('p', { class: 'box box-ok' }, `Read: ${state.clip.name || 'an item'}.`)
        : null, // the lede says each step ticks itself
    ];
  }

  /** A minute with the character sheet first; Path of Building, which reads everything, for those who want it. */
  function characterStep(state) {
    const typed = state.build && state.build.typed;
    const following = state.build && state.build.source && state.build.source.kind === 'file';
    return [
      state.build && !typed
        ? h('p', { class: 'box box-ok' }, 'Rook has your build from Path of Building.')
        : [
            typed ? h('p', { class: 'box box-ok' }, 'Rook has your numbers. Next: show him your weapon. Hover it in game, copy it, and say you are wearing it.') : h('p', null, 'Five numbers, one minute: Rook says what to fix first.'),
            UI.typedForm(state, () => UI.refreshPanel('start')),
          ],
      // Path of Building has a page of its own (panel-pob.js): here, one line and the way there.
      h('div', { class: 'row' },
        h('span', { class: 'small' }, following ? `Following ${state.build.source.name}.` : 'Or use Path of Building: gear and skills too, about ten minutes.'),
        h('button', { class: 'btn btn-small', type: 'button', onclick: () => UI.openPanel('pob') }, 'Path of Building, step by step'),
        UI.help(`Path of Building is a free community planner. Rook reads the build you save there: your gear, skills and Resistances. Following a build guide? Copy its Path of Building code${state.support && state.support.hasContact ? ' or link' : ''}, then open the Gear checker, Guide: Rook compares you with it.`, 'Path of Building'),
      ),
      // Following a guide: the build file the game's own Build Planner shows says which skills and passives it uses.
      state.build && !typed ? null : UI.planPicker(state, () => UI.refreshPanel('start')),
    ];
  }

  function tradeStep(state) {
    const signedIn = state.trade && state.trade.auth && state.trade.auth.signedIn;
    return [
      h('p', null, 'Rook searches the official trade site for upgrades. Signed in, the best value for your build comes first.'),
      signedIn
        ? h('p', { class: 'box box-ok' }, 'Signed in.')
        : h('p', { class: 'muted small' }, 'You sign in on pathofexile.com, in a window of its own. Rook never sees your password.'),
      signedIn ? null : h('div', { class: 'row' },
        h('button', { class: 'btn btn-small', type: 'button', onclick: () => UI.run('auth.signIn') }, 'Sign in'),
        h('button', { class: 'link', type: 'button', onclick: () => mark(state, 'trade') }, 'Not now'),
      ),
    ];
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
        h('p', { class: 'lede' }, 'A few steps, a couple of minutes. Each ticks itself when done.'),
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
            ? h('p', null, 'That is everything. Rest the pointer on Rook, at the edge of the screen, for his card. After Finish, this guide is in Settings, Advanced, Set-up help.')
            : h('p', { class: 'muted small' }, 'Until done, this opens on start and is in Rook’s window list. After that: Settings, Advanced, Set-up help.'),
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
