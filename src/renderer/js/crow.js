'use strict';

/**
 * Rook himself: a small pixel-art crow who lives on a perch in a strip at the
 * edge of the screen. He blinks, fidgets and dozes like a pet, and otherwise
 * keeps out of the way:
 *
 *   - what he has to say shows as a short line of text beside him that never
 *     takes a click and is gone in a few seconds, or only as a mark on him;
 *   - he answers the pointer only once it has rested on him, so a stray click
 *     in a fight goes to the game and not to him;
 *   - resting the pointer on him opens his card: what he said lately, with
 *     whatever those notes offer to do, and the list of his windows;
 *   - he stays on his perch unless the player has asked him to fly to items.
 *
 * The drawings are in crow-sprite.js. This file decides which drawing shows
 * when, where he is, and how the line, the mark and the card behave.
 */
(function () {
  const UI = window.RookUI;
  const { h, clamp } = UI;

  const S = UI.sprite;
  const L = UI.layout;
  const MARGIN = 6;
  const SCALES = { small: 2, medium: 3, large: 4 };
  const SLEEP_AFTER = 4 * 60 * 1000; // dozes off after this long with nothing happening
  const REST = 400; // how long the pointer rests on him before he answers it
  const TOWN_REST = 120; // ...in town or a hideout, where nothing is at stake: just enough to ignore a pass-over
  const LEAVE = 700; // how long after the pointer leaves before his card closes
  const PET_REST = 900;
  const KEPT = 8; // notes he keeps for the card

  // His windows, in the order his card and the window's own switcher list them.
  const WINDOWS = [
    { id: 'gear', label: 'Gear checker', hint: 'Find upgrades and compare items' },
    { id: 'coach', label: 'Crafting coach', hint: 'Step by step, one orb at a time' },
    { id: 'settings', label: 'Settings', hint: 'How Rook behaves, and help' },
    { id: 'start', label: 'Getting started', short: 'Start', hint: 'Set Rook up, one step at a time' },
  ];
  /** His windows as they are now: a page the player has switched off is left out, and so is
   *  Getting started once it is finished (it lives under Settings, Advanced, after that). */
  UI.windows = () => {
    const settings = (UI.state && UI.state.settings) || {};
    const show = settings.show || {};
    return WINDOWS.filter((w) => show[w.id] !== false && !(w.id === 'start' && settings.setupDone === true));
  };

  // Little things he does on his own. Each is a list of [frame, milliseconds].
  const FIDGETS = {
    look: [['lookUp', 900]],
    peck: [['peck', 170], ['idle', 150], ['peck', 170], ['idle', 260], ['peck', 170]],
    tail: [['tailUp', 160], ['idle', 140], ['tailUp', 160]],
    flap: [['flap', 150], ['idle', 110], ['flap', 150], ['idle', 110], ['flap', 150]],
    hop: [['idle', 420]],
  };
  const FIDGET_ODDS = [['look', 4], ['tail', 3], ['peck', 3], ['hop', 2], ['flap', 1]];

  const TONE_MOOD = { up: 'pleased', down: 'grim', warn: 'warn', same: 'neutral', info: 'plain' };
  const between = (lo, hi) => lo + Math.random() * (hi - lo);
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  class Crow {
    constructor(stage) {
      this.stage = stage;
      this.perch = { x: 0.9, y: 0.78 };
      this.pos = { x: 0, y: 0 };
      this.scale = SCALES.medium;
      this.petMode = 'calm';
      this.room = { room: 'regular', frame: 'full' }; // his strip's width, and the area of a wide screen kept to
      this.where = 'unknown'; // town | field | unknown
      this.wake = 'auto'; // auto | rest | touch
      this.alerts = 'answers'; // answers | line | mark

      this.flight = 0;
      this.trip = 0; // counts journeys away from the perch, so a newer one cancels an older one
      this.acting = 0;
      this.dragging = false;
      this.flying = false;
      this.pointing = false;
      this.away = false; // off his perch on a journey: never in the way of a click
      this.asleep = false;
      this.muted = false;
      this.awake = false; // answering the pointer
      this.over = false; // the pointer is on him
      this.overCard = false;
      this.pinned = false; // the card was asked for (a click, the hotkey) and stays until dismissed
      this.frame = '';
      this.notes = [];
      this.noteId = 0;
      this.cardEl = null;
      this.lineEl = null;
      this.lineTimer = null;
      this.zones = [];
      this.lastActivity = Date.now();
      this.lastPet = 0;
      this.timers = {};

      this.canvas = h('canvas', { class: 'crow-sprite', width: S.W, height: S.H, 'aria-hidden': 'true' });
      this.ctx = this.canvas.getContext('2d');
      this.pip = h('span', { class: 'crow-pip', 'aria-hidden': 'true' });
      this.body = h('div', { class: 'crow-body' }, this.canvas, this.pip);
      this.el = h('div', {
        class: 'crow',
        role: 'button',
        tabindex: '0',
        'aria-label': 'Rook. Open his card.',
        'aria-expanded': 'false',
        data: { hit: '1' },
      }, this.body);
      stage.appendChild(this.el);
      this._applySize();
      this.show('idle');

      this._bindPointer();
      this.el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.toggleCard({ pinned: true });
        }
      });
      window.addEventListener('resize', () => this.relayout());
      this.relayout();
      this.face(this.homeFacing());
      this._startLife();
    }

    // ------------------------------------------------------------- drawing

    get w() {
      return S.W * this.scale;
    }

    get hgt() {
      return S.H * this.scale;
    }

    _applySize() {
      this.el.style.width = `${this.w}px`;
      this.el.style.height = `${this.hgt}px`;
      this.el.style.setProperty('--px', `${this.scale}px`);
      this.canvas.style.width = `${this.w}px`;
      this.canvas.style.height = `${this.hgt}px`;
    }

    setSize(name) {
      const scale = SCALES[name] || SCALES.medium;
      if (scale === this.scale) return;
      this.scale = scale;
      this._applySize();
      this.relayout();
    }

    /** How much he fidgets: lively, calm or still. */
    setPet(mode) {
      const next = ['lively', 'calm', 'still'].includes(mode) ? mode : 'calm';
      if (next === this.petMode) return;
      this.petMode = next;
      this._startLife();
    }

    /** His plumage. */
    setLook(look, redraw) {
      if (!S.setLook(look) && !redraw) return;
      const frame = this.frame;
      this.frame = '';
      this.show(frame || 'idle');
    }

    /** How he behaves towards the player: where they are, how he wakes, how he shows notes, how much edge he may use. */
    setManner(manner) {
      const m = manner || {};
      if (m.where) this.where = m.where;
      if (m.wake) this.wake = m.wake;
      if (m.alerts && m.alerts !== this.alerts) {
        this.alerts = m.alerts;
        if (this.alerts !== 'line') this._removeLine();
        this._updatePip();
      }
      const room = m.room || this.room.room;
      const frame = m.frame || this.room.frame;
      if (room !== this.room.room || frame !== this.room.frame) {
        this.room = { room, frame };
        this.relayout();
      }
    }

    show(frame) {
      if (frame === this.frame || !this.ctx) return;
      this.frame = frame;
      S.draw(this.ctx, frame);
    }

    /** The drawing he returns to when nothing else is going on. */
    restFrame() {
      if (this.flying) return 'fly2';
      if (this.pointing) return 'point';
      if (this.asleep || this.muted) return 'sleep';
      return 'idle';
    }

    /** Play a list of [frame, ms] steps, then go back to resting. A newer call replaces an older one. */
    async act(steps, opts = {}) {
      const token = ++this.acting;
      if (opts.hop && !UI.reducedMotion()) this._restart('is-hopping');
      for (const [frame, ms] of steps) {
        if (token !== this.acting) return;
        this.show(frame);
        await wait(ms);
      }
      if (token === this.acting) this.show(this.restFrame());
    }

    _restart(cls) {
      this.body.classList.remove(cls);
      void this.body.offsetWidth; // let the animation start over
      this.body.classList.add(cls);
      setTimeout(() => this.body.classList.remove(cls), 700);
    }

    /** A small mark drifting up beside his head: a heart, a z, a "!", a glint. */
    mark(name) {
      const source = S.marks[name];
      if (!source || UI.reducedMotion()) return;
      const canvas = h('canvas', { class: 'crow-mark', width: source.width, height: source.height, 'aria-hidden': 'true' });
      canvas.getContext('2d').drawImage(source, 0, 0);
      canvas.style.width = `${source.width * this.scale}px`;
      canvas.style.height = `${source.height * this.scale}px`;
      this.el.appendChild(canvas);
      setTimeout(() => {
        if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      }, 1500);
    }

    // ------------------------------------------------------------ pet life

    resting() {
      return !this.dragging && !this.flying && !this.pointing && !this.away && !this.cardEl && !this.lineEl;
    }

    _startLife() {
      for (const name of ['blink', 'fidget', 'doze']) clearTimeout(this.timers[name]);
      if (this.petMode === 'still' || UI.reducedMotion()) return;

      const blink = () => {
        this.timers.blink = setTimeout(() => {
          if (this.resting() && this.frame === 'idle' && !document.hidden) this.act([['blink', 130]]);
          blink();
        }, between(2600, 6500));
      };
      const fidget = () => {
        const [lo, hi] = this.petMode === 'lively' ? [5000, 11000] : [16000, 34000];
        this.timers.fidget = setTimeout(() => {
          if (this.resting() && !this.asleep && !this.muted && !document.hidden) this._fidget();
          fidget();
        }, between(lo, hi));
      };
      const doze = () => {
        this.timers.doze = setTimeout(() => {
          if (!this.asleep && this.resting() && Date.now() - this.lastActivity > SLEEP_AFTER) this._sleep();
          else if (this.asleep && this.resting() && !document.hidden) this.mark('zed');
          doze();
        }, 4000);
      };
      blink();
      fidget();
      doze();
    }

    _fidget() {
      const total = FIDGET_ODDS.reduce((sum, [, n]) => sum + n, 0);
      let roll = Math.random() * total;
      let pick = FIDGET_ODDS[0][0];
      for (const [name, n] of FIDGET_ODDS) {
        roll -= n;
        if (roll <= 0) {
          pick = name;
          break;
        }
      }
      this.act(FIDGETS[pick], { hop: pick === 'hop' });
    }

    _sleep() {
      this.asleep = true;
      this.show(this.restFrame());
    }

    /** Something happened: wake up and remember when. */
    stir() {
      this.lastActivity = Date.now();
      if (!this.asleep) return;
      this.asleep = false;
      if (this.resting()) this.act([['blink', 160], ['idle', 120], ['blink', 120]]);
    }

    /** Silent mode: he tucks his head in and stays that way. */
    setAsleep(flag) {
      this.muted = Boolean(flag);
      this.el.classList.toggle('is-asleep', this.muted);
      if (this.resting()) this.show(this.restFrame());
    }

    /** The pointer moved. Near him, he turns to watch it; his line of text gets out of its way. */
    noticeCursor(x, y) {
      if (this.lineEl) {
        const r = this.lineEl.getBoundingClientRect();
        this.lineEl.classList.toggle('is-dodging', x >= r.left - 10 && x <= r.right + 10 && y >= r.top - 10 && y <= r.bottom + 10);
      }
      if (!this.resting() || this.muted) return;
      const cx = this.pos.x + this.w / 2;
      const cy = this.pos.y + this.hgt / 2;
      const distance = Math.hypot(x - cx, y - cy);
      if (distance < 240) {
        this.face(x >= cx ? 'right' : 'left');
        if (distance < 110) this.stir();
      } else {
        this.face(this.homeFacing());
      }
    }

    /** A quick reaction to something in the game. */
    react(mood) {
      this.stir();
      if (!this.resting() || this.muted) return;
      if (mood === 'levelup' || mood === 'reward' || mood === 'pleased') {
        this.act([['happy', 900]], { hop: true });
      } else if (mood === 'death') {
        this.act([['blink', 1600]]);
      } else if (mood === 'notice') {
        this.act([['lookUp', 500]]);
      }
    }

    _petted() {
      const now = Date.now();
      if (now - this.lastPet < 20000 || this.dragging || this.flying || this.away || this.muted) return;
      this.lastPet = now;
      this.stir();
      this.mark('heart');
      this.act([['happy', 1100]], { hop: true });
      UI.call('pet').catch(() => {});
    }

    // ------------------------------------------------------------ position

    screen() {
      return { w: this.stage.clientWidth || window.innerWidth, h: this.stage.clientHeight || window.innerHeight };
    }

    box() {
      return { x: this.pos.x, y: this.pos.y, w: this.w, h: this.hgt };
    }

    clampPoint(p) {
      const b = this.screen();
      return { x: clamp(p.x, MARGIN, b.w - this.w - MARGIN), y: clamp(p.y, MARGIN, b.h - this.hgt - MARGIN) };
    }

    /** His perch in pixels: always inside one of the edge strips. */
    perchPoint() {
      const b = this.screen();
      return L.snapPerch({ x: this.perch.x * b.w - this.w / 2, y: this.perch.y * b.h - this.hgt / 2 }, { w: this.w, h: this.hgt }, b, this.room);
    }

    homeFacing() {
      return this.perch.x >= 0.5 ? 'left' : 'right';
    }

    setPerch(perch) {
      if (!perch || !Number.isFinite(perch.x) || !Number.isFinite(perch.y)) return;
      const moved = Math.abs(perch.x - this.perch.x) > 0.001 || Math.abs(perch.y - this.perch.y) > 0.001;
      this.perch = { x: perch.x, y: perch.y };
      if (moved) this.relayout();
    }

    /** The screen, his size or his room changed: stand where the perch now is. */
    relayout() {
      const b = this.screen();
      this.stage.style.setProperty('--strip', `${L.strips(b, this.room).width}px`);
      if (!this.dragging && !this.flying && !this.away) {
        this.place(this.perchPoint());
        this.face(this.homeFacing());
      }
      this._placeAttached();
    }

    place(p) {
      this.pos = { x: p.x, y: p.y };
      this.el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
      this._placeAttached();
    }

    face(direction) {
      this.el.classList.toggle('face-right', direction === 'right');
    }

    // -------------------------------------------------------------- flight

    flyTo(target) {
      const token = ++this.flight;
      const from = { ...this.pos };
      const to = this.clampPoint(target);
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const distance = Math.hypot(dx, dy);
      if (distance < 4) return Promise.resolve();
      if (UI.reducedMotion()) {
        this.place(to);
        return Promise.resolve();
      }
      const duration = clamp(distance * 0.9, 380, 1100);
      const lift = clamp(distance * 0.35, 40, 220);
      const control = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - lift };
      this.face(dx > 0 ? 'right' : 'left');
      this.flying = true;
      this.acting += 1; // stop any fidget in progress
      const wings = ['fly1', 'fly2', 'fly3', 'fly2'];

      return new Promise((resolve) => {
        const started = performance.now();
        const step = (now) => {
          if (token !== this.flight) {
            resolve();
            return;
          }
          const t = Math.min(1, (now - started) / duration);
          const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
          const inv = 1 - e;
          this.show(wings[Math.floor((now - started) / 95) % wings.length]);
          this.place({
            x: inv * inv * from.x + 2 * inv * e * control.x + e * e * to.x,
            y: inv * inv * from.y + 2 * inv * e * control.y + e * e * to.y,
          });
          if (t < 1) {
            requestAnimationFrame(step);
          } else {
            this.flying = false;
            this.show(this.restFrame());
            resolve();
          }
        };
        requestAnimationFrame(step);
      });
    }

    /** Where to land so he stands beside the cursor without covering it. */
    spotBeside(cursor) {
      const b = this.screen();
      // His wing tip is at the edge of the drawing, a little below the middle:
      // put that just clear of the pointer, on whichever side has room.
      const gap = 44;
      const top = cursor.y - this.hgt * 0.58;
      const right = { x: cursor.x + gap, y: top };
      if (right.x + this.w + MARGIN <= b.w) return { point: right, facing: 'left' };
      return { point: { x: cursor.x - this.w - gap, y: top }, facing: 'right' };
    }

    /** Fly to an item, point at it while the line shows, and go home. Only when the player asked for flying. */
    async _pointAt(cursor, ms) {
      const token = ++this.trip;
      this._settle();
      this.away = true;
      const spot = this.spotBeside(cursor);
      await this.flyTo(spot.point);
      if (token !== this.trip) return;
      this.face(spot.facing);
      this.pointing = true;
      this.show('point');
      await wait(ms);
      if (token !== this.trip) return;
      this.pointing = false;
      this._removeLine();
      await this.flyTo(this.perchPoint());
      if (token !== this.trip) return;
      this.away = false;
      this.face(this.homeFacing());
      this.show(this.restFrame());
    }

    /** Whatever he was off doing, he goes back to his perch. */
    _comeHome() {
      if (!this.away) return;
      this.trip += 1;
      this.pointing = false;
      this.away = false;
      this.flyTo(this.perchPoint()).then(() => {
        if (this.away || this.dragging) return;
        this.face(this.homeFacing());
        this.show(this.restFrame());
      });
    }

    // --------------------------------------------------------------- notes

    /** Notes from the app. The latest shows as a line; all of them wait on his card. */
    say(actions, cursor) {
      // A passing remark is only for players who read his lines of text.
      const incoming = (actions || []).filter((a) => a && a.type === 'say' && a.text && (a.kind !== 'aside' || this.alerts === 'line'));
      if (!incoming.length) return;
      this.stir();
      for (const a of incoming) {
        const notice = a.kind === 'act' || a.kind === 'ask';
        this._keep({ text: a.text, note: a.note || null, extra: a.extra || null, mood: a.mood || 'neutral', buttons: a.buttons || [], category: a.category, kind: a.kind || 'answer', subject: a.subject || null, flag: notice });
      }
      const last = incoming[incoming.length - 1];
      const waiting = incoming.length - 1;
      this._show({
        text: last.text,
        note: last.note || null,
        extra: waiting > 0 ? `And ${waiting} more on Rook’s card.` : last.extra || null,
        mood: last.mood || 'neutral',
        ttl: last.ttl,
        kind: last.kind || 'answer',
        tone: last.category === 'upgrade' || last.category === 'deal' ? 'up' : last.category === 'downgrade' ? 'down' : null,
        cursor: last.fly ? cursor : null,
      });
    }

    /**
     * The plain answer to an item copy: what was read and how it compares.
     * Used whenever he has nothing of his own to say, so a copy never goes unanswered.
     */
    ack(ack, spoken) {
      this.stir();
      if (spoken || !ack) return;
      const mood = TONE_MOOD[ack.tone] || 'plain';
      const compared = ['up', 'down', 'same'].includes(ack.tone);
      this._keep({ title: ack.title, text: ack.text, mood, buttons: compared ? [{ label: 'Compare', action: 'open-compare' }] : Array.isArray(ack.buttons) ? ack.buttons : [], flag: Boolean(ack.buttons && ack.buttons.length) });
      this._show({ title: ack.title, text: ack.text, mood, plain: true, tone: ack.tone === 'up' || ack.tone === 'down' ? ack.tone : null });
    }

    /** Take a note off his card: it has been dealt with. */
    _drop(note) {
      this.notes = this.notes.filter((n) => n !== note);
      this._updatePip();
    }

    _keep(note) {
      this.noteId += 1;
      this.notes.unshift({ id: this.noteId, at: Date.now(), read: false, ...note });
      if (this.notes.length > KEPT) this.notes.length = KEPT;
      if (this.cardEl) {
        // The card is open: the note appears on it, already seen.
        this._renderCard();
        for (const kept of this.notes) kept.read = true;
      }
      this._updatePip();
    }

    /** The mark on him: something is waiting on his card. */
    _updatePip() {
      const unread = this.notes.filter((n) => !n.read && (n.flag || this.alerts === 'mark'));
      const waiting = unread.length > 0;
      // "?" when he needs an answer, "!" when there is something to act on.
      const asking = unread.some((n) => n.kind === 'ask');
      const glyph = asking ? 'ask' : 'note';
      if (waiting) this.pip.textContent = glyph === 'ask' ? '?' : '!';
      this.el.classList.toggle('has-news', waiting);
      this.el.classList.toggle('is-asking', waiting && asking);
      this.el.setAttribute('aria-label', !waiting ? 'Rook. Open his card.' : asking ? 'Rook. He has a question for you. Open his card.' : 'Rook. He has something for you. Open his card.');
    }

    _show(line) {
      this._removeLine();
      if (this.cardEl) return; // his card is open and shows the note itself
      // A notice ("!" or "?") is a mark unless the player reads his lines; with marks only, so is everything else.
      const notice = line.kind === 'act' || line.kind === 'ask';
      if (this.alerts === 'mark' || (this.alerts === 'answers' && notice)) {
        // Only the mark above his head (see _updatePip), and a glance up so the change is noticed; nothing to read until asked.
        if (this.resting()) {
          if (this.petMode !== 'still') this.act([['lookUp', 500]]);
        }
        if (this.away && !line.cursor) this._comeHome();
        return;
      }
      const el = h('div', { class: `rook-line mood-${line.mood}${line.plain ? ' is-plain' : ''}${line.tone ? ` tone-${line.tone}` : ''}`, role: 'status' },
        line.title ? h('p', { class: 'rook-line-title' }, line.title) : null,
        h('p', { class: 'rook-line-text' }, line.text),
        line.note ? h('p', { class: 'rook-line-note' }, line.note) : null,
        line.extra ? h('p', { class: 'rook-line-extra' }, line.extra) : null,
      );
      this.lineEl = el;
      this.stage.appendChild(el);
      // EXPERIMENT: put away, he shows himself for as long as what he says is up, then goes again.
      document.documentElement.classList.add('hud-peek');
      this._placeAttached();

      const ttl = clamp(Number(line.ttl) || 2600 + String(line.text).length * 42, 3000, 7500);
      const flying = Boolean(line.cursor) && !this.dragging;
      if (flying) {
        this._pointAt(line.cursor, Math.min(ttl, 3200));
      } else {
        if (this.away) this._comeHome();
        if (!UI.reducedMotion() && this.petMode !== 'still' && !this.cardEl) {
          // The beak moves while the words are fresh; good news gets a hop.
          const steps = [];
          const talkFor = line.plain ? 0 : Math.min(1300, 400 + String(line.text).length * 16);
          for (let t = 0; t < talkFor; t += 300) steps.push(['talk', 150], ['idle', 150]);
          if (line.plain) steps.push(['lookUp', 500]);
          if (line.mood === 'pleased') steps.push(['happy', 700]);
          this.act(steps, { hop: line.mood === 'pleased' && !line.plain });
        }
      }
      this.lineTimer = setTimeout(() => {
        if (this.lineEl !== el) return;
        el.classList.add('is-leaving');
        setTimeout(() => {
          if (this.lineEl === el) this._removeLine();
        }, 200);
      }, ttl);
    }

    _removeLine() {
      clearTimeout(this.lineTimer);
      document.documentElement.classList.remove('hud-peek');
      if (this.lineEl && this.lineEl.parentNode) this.lineEl.parentNode.removeChild(this.lineEl);
      this.lineEl = null;
    }

    // ---------------------------------------------------------------- card

    toggleCard(opts) {
      if (this.cardEl && (this.pinned || !(opts && opts.pinned))) this._settle();
      else this.openCard(opts);
    }

    /**
     * His card: what he said lately and the list of his windows.
     * @param {{pinned?: boolean}} [opts] pinned: asked for with a click or the hotkey, so it stays until dismissed
     */
    openCard(opts) {
      const o = opts || {};
      if (this.dragging) return;
      // EXPERIMENT: resting the pointer on him while he peeks brings the overlay up, so his card can be used.
      if (UI.hudMode && UI.hudMode() && !UI.hudOpen()) UI.setHud(true);
      if (this.away) this._comeHome();
      this.stir();
      this.awake = true;
      this.el.classList.add('is-awake');
      if (o.pinned) this.pinned = true;
      this._removeLine();
      if (!this.cardEl) {
        this.cardEl = h('div', { class: 'card', role: 'dialog', 'aria-label': 'Rook', data: { hit: '1' } });
        this.cardEl.addEventListener('mouseenter', () => {
          this.overCard = true;
          clearTimeout(this.timers.leave);
        });
        this.cardEl.addEventListener('mouseleave', () => {
          this.overCard = false;
          this._leaving();
        });
        this.stage.appendChild(this.cardEl);
        this.el.setAttribute('aria-expanded', 'true');
      }
      this._renderCard();
      // Seen now: the mark comes off.
      for (const note of this.notes) note.read = true;
      this._updatePip();
      if (UI.pointerChanged) UI.pointerChanged();
    }

    _renderCard() {
      const card = this.cardEl;
      if (!card) return;
      UI.clear(card);
      const state = UI.state || {};
      const pick = (action) => {
        this._settle();
        UI.handleAction(action);
      };

      // The one next thing comes first: what to do now, why, and a way there.
      const now = state.whatNow;
      if (now && now.text) {
        card.appendChild(h('div', { class: `card-now card-now-${now.kind}` },
          h('p', { class: 'card-now-text' }, h('strong', null, 'Next: '), now.text),
          now.why ? h('p', { class: 'card-now-why' }, now.why) : null,
          now.open && now.button ? h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: () => { this._settle(); UI.openPanel(now.open.panel, now.open.local || null); } }, now.button) : null));
      }

      const back = UI.lastPanel ? UI.lastPanel() : null;
      // With a window open its head is the way round; the card then keeps to what Rook has to say.
      if (!(UI.panelOpen && UI.panelOpen())) card.appendChild(
        h('div', { class: 'card-menu', role: 'menu', 'aria-label': 'Rook’s windows' }, UI.windows().map((item) =>
          h('button', { class: `menu-item is-slim${back === item.id ? ' is-back' : ''}`, type: 'button', role: 'menuitem', title: item.hint, onclick: () => { this._settle(); UI.openPanel(item.id); } },
            h('span', { class: 'menu-label' }, item.label),
            back === item.id ? h('span', { class: 'menu-hint' }, 'Back to where you were') : null,
          ),
        )),
      );
      const notes = this.notes.slice(0, 2); // the newest two: the card is something to glance at, not a log
      if (notes.length) {
        card.appendChild(
          h('ul', { class: 'card-notes' }, notes.map((n) =>
            h('li', { class: `card-note mood-${n.mood}${n.read ? '' : ' is-new'}` },
              n.title ? h('p', { class: 'card-note-title' }, n.title) : null,
              h('p', { class: n.title ? 'card-note-plain' : 'card-note-text' }, n.text),
              n.note ? h('p', { class: 'rook-line-note' }, n.note) : null,
              n.extra ? h('p', { class: 'rook-line-extra' }, n.extra) : null,
              h('div', { class: 'card-note-foot' },
                n.buttons.map((b) => h('button', { class: 'btn btn-small', type: 'button', onclick: () => { this._drop(n); pick(b.action); } }, b.label)),
                // A question can be waved away, and is then not asked again.
                n.kind === 'ask' ? h('button', { class: 'link', type: 'button', onclick: () => { if (n.subject) UI.call('notice.dismiss', n.subject).catch(() => {}); this._drop(n); this._renderCard(); this._placeAttached(); } }, 'Not now') : null,
                h('span', { class: 'card-note-when' }, UI.ago(n.at)),
              ),
            ),
          )),
        );
        const loud = state.settings && (state.settings.chattiness === 'normal' || state.settings.chattiness === 'chatty');
        card.appendChild(
          h('div', { class: 'card-tools' },
            loud ? h('button', { class: 'link', type: 'button', onclick: () => { this._settle(); UI.run('hush'); } }, 'Quieter') : null,
            h('button', { class: 'link', type: 'button', onclick: () => { this.notes = []; this._updatePip(); this._renderCard(); this._placeAttached(); } }, 'Clear these'),
          ),
        );
      }

      const support = state.support;
      if (support && support.donateUrl) {
        card.appendChild(h('div', { class: 'card-tools card-support' }, h('button', { class: 'link', type: 'button', title: 'Rook is free. This opens the donation page in your browser.', onclick: () => { this._settle(); UI.run('open.donate'); } }, support.donateLabel)));
      }
      this._placeAttached();
    }

    closeCard() {
      if (!this.cardEl) return;
      if (this.cardEl.parentNode) this.cardEl.parentNode.removeChild(this.cardEl);
      this.cardEl = null;
      this.overCard = false;
      this.pinned = false;
      this.el.setAttribute('aria-expanded', 'false');
    }

    // ---------------------------------------------------------------- wake

    /** How long the pointer must rest on him before he answers it, in milliseconds. */
    restNeeded() {
      if (this.wake === 'touch') return 0;
      if (this.wake === 'auto' && this.where === 'town') return TOWN_REST;
      return REST;
    }

    /** The app tells him, as the pointer moves, whether it is on him. */
    pointer(over) {
      if (over === this.over) return;
      this.over = over;
      clearTimeout(this.timers.wake);
      clearTimeout(this.timers.pet);
      if (!over) {
        this._leaving();
        return;
      }
      clearTimeout(this.timers.leave);
      if (this.away || this.dragging) return;
      if (this.awake) {
        this.timers.pet = setTimeout(() => this._petted(), PET_REST);
        return;
      }
      const rest = this.restNeeded();
      if (rest === 0) this._wake();
      else this.timers.wake = setTimeout(() => this._wake(), rest);
    }

    _wake() {
      if (this.awake || this.away || this.dragging || !this.over) return;
      this.openCard();
      this.timers.pet = setTimeout(() => this._petted(), PET_REST);
    }

    /** The pointer has left him and his card: after a moment he goes back to minding his own business. */
    _leaving() {
      clearTimeout(this.timers.leave);
      if (!this.awake || this.pinned) return;
      this.timers.leave = setTimeout(() => {
        if (this.over || this.overCard || this.pinned || this.dragging) return;
        this._settle();
      }, LEAVE);
    }

    /** Stop answering the pointer and put the card away. */
    _settle() {
      clearTimeout(this.timers.leave);
      clearTimeout(this.timers.wake);
      clearTimeout(this.timers.pet);
      const was = this.awake || Boolean(this.cardEl);
      this.awake = false;
      this.el.classList.remove('is-awake');
      this.closeCard();
      // A pointer still resting on him has to leave and come back to wake him again.
      if (was && UI.pointerChanged) UI.pointerChanged();
    }

    /** Keep the line and the card next to him, inside his strip of the screen. */
    _placeAttached() {
      const b = this.screen();
      for (const el of [this.lineEl, this.cardEl]) {
        if (!el) continue;
        const spot = L.beside(this.box(), { w: el.offsetWidth, h: el.offsetHeight }, b, this.room);
        el.style.transform = `translate(${spot.x}px, ${spot.y}px)`;
        el.classList.toggle('is-below', spot.below);
      }
      this._clearOfWindow();
    }

    /**
     * What he says never lies over his window. At a large size on a small screen the two can meet: the
     * line is then made narrower (and so taller) until it ends short of the window, and placed again.
     */
    _clearOfWindow() {
      const el = this.lineEl;
      const win = document.querySelector('.panel');
      if (!el) return;
      el.style.maxWidth = '';
      if (!win) return;
      const a = el.getBoundingClientRect();
      const w = win.getBoundingClientRect();
      if (a.right <= w.left || a.left >= w.right || a.bottom <= w.top || a.top >= w.bottom) return;
      const ratio = el.offsetWidth ? a.width / el.offsetWidth : 1;
      const room = (a.left < w.left ? w.left - a.left : a.right - w.right) / ratio - 8;
      if (room < 120) return; // no honest room beside the window: better over its edge than a sliver of text
      el.style.maxWidth = `${Math.floor(room)}px`;
      const spot = L.beside(this.box(), { w: el.offsetWidth, h: el.offsetHeight }, this.screen(), this.room);
      const x = a.left < w.left ? spot.x : spot.x + (a.width / ratio - el.offsetWidth);
      el.style.transform = `translate(${Math.round(x)}px, ${spot.y}px)`;
    }

    // ------------------------------------------------------------- pointer

    _showZones(on) {
      for (const zone of this.zones) if (zone.parentNode) zone.parentNode.removeChild(zone);
      this.zones = [];
      if (!on) return;
      const s = L.strips(this.screen(), this.room);
      if (s.narrow) return;
      for (const side of ['left', 'right']) {
        const zone = h('div', { class: `perch-zone perch-zone-${side}`, 'aria-hidden': 'true' }, h('span', null, 'Rook can perch here'));
        zone.style.width = `${s.width}px`;
        // On a wide screen kept to its middle, the zones sit at that area's edges.
        zone.style.left = `${side === 'left' ? s.left.x0 : s.right.x0}px`;
        zone.style.right = 'auto';
        this.stage.appendChild(zone);
        this.zones.push(zone);
      }
    }

    _bindPointer() {
      let start = null;
      this.el.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        // A finger has no way to rest on him first: a touch wakes him at once.
        if (!this.awake && e.pointerType && e.pointerType !== 'mouse' && !this.away) {
          this.over = true;
          this.awake = true;
          this.el.classList.add('is-awake');
        }
        if (!this.awake) return; // not answering yet: in the app this click has gone to the game
        clearTimeout(this.timers.pet);
        start = { x: e.clientX, y: e.clientY, ox: this.pos.x, oy: this.pos.y, moved: false };
        this.el.setPointerCapture(e.pointerId);
      });
      this.el.addEventListener('pointermove', (e) => {
        if (!start) return;
        const dx = e.clientX - start.x;
        const dy = e.clientY - start.y;
        if (!start.moved && Math.hypot(dx, dy) < 6) return;
        if (!start.moved) {
          start.moved = true;
          this.dragging = true;
          this.flight += 1; // cancel any flight in progress
          this.trip += 1;
          this.flying = false;
          this.pointing = false;
          this.away = false;
          this.acting += 1;
          this.closeCard();
          this._removeLine();
          this._showZones(true);
          this.el.classList.add('is-dragging');
          this.show('flap');
        }
        this.place(this.clampPoint({ x: start.ox + dx, y: start.oy + dy }));
      });
      const end = (e) => {
        if (!start) return;
        const wasDrag = start.moved;
        start = null;
        try {
          this.el.releasePointerCapture(e.pointerId);
        } catch (_) {
          /* already released */
        }
        if (wasDrag) {
          this.dragging = false;
          this._showZones(false);
          this.el.classList.remove('is-dragging');
          // He may only perch in an edge strip: dropped over the middle, he flies to the nearest spot in one.
          const b = this.screen();
          const spot = L.snapPerch(this.pos, { w: this.w, h: this.hgt }, b, this.room);
          this.perch = { x: (spot.x + this.w / 2) / b.w, y: (spot.y + this.hgt / 2) / b.h };
          this.stir();
          this.flyTo(spot).then(() => {
            if (this.dragging) return;
            this.face(this.homeFacing());
            this.show(this.restFrame());
          });
          UI.run('settings.set', { perch: this.perch });
          this._leaving();
        } else if (e.type === 'pointerup') {
          // A click keeps the card open until it is dismissed; a second click puts it away.
          this.toggleCard({ pinned: true });
        }
      };
      this.el.addEventListener('pointerup', end);
      this.el.addEventListener('pointercancel', end);
    }
  }

  UI.Crow = Crow;
})();
