'use strict';

/**
 * Path of Building, step by step: the long version of the biggest step in Getting started.
 * How to install it, get the character in, make sure the file says what the character wears,
 * save it where Rook looks, and keep it current; then what Rook reads from the file and what
 * to do when something does not match the game.
 *
 * Not in the window list: opened from Getting started, from the Gear checker's build list,
 * and from Settings (Path of Building, and Advanced, Set-up help).
 */
(function () {
  const UI = window.RookUI;
  const { h } = UI;

  const p = (text) => h('p', { class: 'small' }, text);
  const tip = (text) => h('p', { class: 'muted small' }, text);
  const list = (items) => h('ul', { class: 'start-paths' }, items.map((t) => h('li', null, t)));

  // The steps, in the order they are done. Each says what to press, and what it is for.
  const STEPS = [
    {
      id: 'install',
      title: 'Install Path of Building for PoE2',
      body: () => [
        p('Path of Building is a free build planner made by the community. There are two versions: take the one for Path of Exile 2. Its makers publish it on their GitHub page; take the Setup file from the newest release and run it.'),
        h('div', { class: 'row' }, h('button', { class: 'btn btn-small', type: 'button', onclick: () => UI.run('open.pob') }, 'Open the download page')),
        tip('It updates itself when it starts, so you only do this once.'),
      ],
    },
    {
      id: 'privacy',
      title: 'Let your characters be seen',
      body: () => [
        p('Path of Building fetches your character from pathofexile.com, and the site only hands over characters that are not hidden. Sign in on pathofexile.com, open My Account, then Privacy, and make sure your characters are not hidden.'),
        tip('If Path of Building offers to sign in with your Path of Exile account instead, that works too.'),
      ],
    },
    {
      id: 'import',
      title: 'Import your character',
      body: () => [
        p('Start Path of Building and make a new build. Press Import/Export Build at the top left.'),
        p('Under Character Import, type your account name exactly as pathofexile.com shows it: the same capital letters, and the # with its numbers at the end if your name has them. Press Start.'),
        p('Pick your league, then your character. Press Passive Tree and Jewels, then Items and Skills. Path of Building now holds your character as it is.'),
        tip('Following a build guide instead? Under Build Sharing on the same screen, paste the guide’s code and press Import. You can also give the code straight to Rook: Gear checker, Guide.'),
      ],
    },
    {
      id: 'check',
      title: 'Check it is the character you play',
      body: () => [
        p('Rook takes what is selected in the file as what you wear now, so a quick look saves confusing advice:'),
        list([
          'Top left: your class, Ascendancy and level match the game.',
          'Items tab: if there is more than one item set, the one selected is the one you wear now.',
          'Weapon swap: if the second weapon set is selected, Rook checks those weapons, and says so.',
        ]),
      ],
    },
    {
      id: 'config',
      title: 'Set the Configuration tab',
      body: () => [
        p('Each act you finish takes some of your Fire, Cold and Lightning Resistance away. Path of Building assumes you have finished the campaign unless told otherwise, so early on its Resistances look lower than your character sheet.'),
        p('On the Configuration tab, set the resistance penalty to the act you have reached. If there is more than one configuration set, use the selected one.'),
        tip('Rook works out where you are from the game’s log and puts the numbers right himself, but with this set the two agree, and Path of Building’s own numbers are right too.'),
      ],
    },
    {
      id: 'save',
      title: 'Save it where Rook looks',
      body: () => [
        p('Press Ctrl+S and give the build a name, for example your character’s name. Path of Building saves it in Documents, Path of Building (PoE2), Builds. Rook looks there.'),
        tip('If Windows keeps your Documents in OneDrive, that is fine: Rook looks there too.'),
      ],
    },
    {
      id: 'follow',
      title: 'Point Rook at it',
      body: (state) => {
        const src = state.build && state.build.source;
        return [
          src && src.kind === 'file'
            ? h('p', { class: 'box box-ok' }, `Rook is following ${src.name}.`)
            : p('Open the Gear checker and choose your build under Follow a saved build. From then on Rook reads it again by himself each time you save.'),
          h('div', { class: 'row' },
            h('button', { class: 'btn btn-small', type: 'button', onclick: () => UI.openPanel('gear', { tab: 'find', view: 'slot', open: { build: true } }) }, src && src.kind === 'file' ? 'Change the build' : 'Choose my build'),
          ),
        ];
      },
    },
    {
      id: 'current',
      title: 'Keep it up to date',
      body: () => [
        p('Path of Building does not follow the game by itself. When you change gear or gain a few levels: Import/Export Build, Start, pick the character, Items and Skills (and Passive Tree and Jewels if you spent points), then Ctrl+S.'),
        p('Rook notices the save and reads the file again. Nothing to copy across.'),
        tip('A good habit: do it each time you reach a new act, and set the resistance penalty while you are there.'),
      ],
    },
  ];

  function readsSection() {
    return [
      p('From the file you save, Rook reads:'),
      list([
        'Your level, class and Ascendancy.',
        'The items in the selected item set, which he treats as what you wear.',
        'The totals Path of Building worked out, such as Life, Energy Shield and Resistances.',
        'The resistance penalty from the Configuration tab.',
      ]),
      p('He does not read your passive tree or your skill gems. He judges whether you use attacks, spells or minions from your Main Hand weapon; if he guesses wrong, switch on “The Stat weights tab” in Settings, Advanced, What is shown, and change it there.'),
      p('No Path of Building? A build file from the game’s own Build Planner (Gear checker, Build, “Use the build I follow in game”) tells him the skills and passives of the build you follow.'),
      tip('He only ever reads the file. He never changes it.'),
    ];
  }

  function fixesSection() {
    const row = (problem, fix) => h('li', null, h('strong', null, problem), ' ', fix);
    return h('ul', { class: 'pob-fixes' },
      row('The import cannot find your account or characters.', 'Check the capital letters and the # with its numbers, and that your characters are not hidden (step 2).'),
      row('Rook shows gear you no longer wear.', 'Import Items and Skills again and press Ctrl+S (step 8). Check Rook follows the file you saved (step 7).'),
      row('Rook shows the wrong set of items.', 'Another item set is selected on the Items tab. Select the one you wear and save.'),
      row('Resistances do not match your character sheet.', 'Set the resistance penalty to the act you have reached (step 5), and save.'),
      row('Level or Life look out of date.', 'Path of Building writes its totals when it saves. Import again and press Ctrl+S.'),
      row('Rook says the build is from before 1.0.', 'The passive tree was rebuilt in 1.0. Import your character again after the update, and save.'),
    );
  }

  UI.definePanel('pob', {
    title: 'Path of Building, step by step',
    width: 400,
    render(body, state, panel) {
      const open = (panel.local.open = panel.local.open || { install: true });
      const toggle = (id) => { open[id] = !open[id]; UI.renderPanels(); };
      const section = (id, mark, title, content, state2) =>
        h('li', { class: `start-step${open[id] ? ' is-open' : ''}${state2 ? ' is-done' : ''}` },
          h('button', { class: 'start-head', type: 'button', 'aria-expanded': String(Boolean(open[id])), onclick: () => toggle(id) },
            h('span', { class: 'start-mark', 'aria-hidden': 'true' }, state2 ? '✓' : mark),
            h('span', { class: 'start-title' }, title),
            state2 ? h('span', { class: 'start-state' }, state2) : null,
          ),
          open[id] ? h('div', { class: 'start-body' }, content()) : null,
        );
      const following = state.build && state.build.source && state.build.source.kind === 'file';

      UI.append(body, [
        h('p', { class: 'lede' }, 'Get your character into Path of Building, saved where Rook reads it. Eight steps, about ten minutes the first time, a minute after that.'),
        h('ol', { class: 'start-steps' },
          STEPS.map((step, i) => section(step.id, String(i + 1), step.title, () => step.body(state), step.id === 'follow' && following ? 'Done' : null)),
        ),
        h('h3', { class: 'section-title' }, 'More'),
        h('ul', { class: 'start-steps' },
          section('reads', '?', 'What Rook reads from the file', readsSection),
          section('fixes', '!', 'When something does not match the game', fixesSection),
        ),
        h('div', { class: 'row start-foot' },
          state.settings.setupDone
            ? null
            : h('button', { class: 'btn btn-small', type: 'button', onclick: () => UI.openPanel('start') }, 'Back to Getting started'),
        ),
      ]);
    },
  });
})();
