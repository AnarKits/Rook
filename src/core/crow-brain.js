'use strict';

/**
 * Decides when Rook has something to say, what it is, and how it reaches the player.
 *
 * Everything he says has a kind, and the kind decides how it is shown:
 *
 *   answer  a reply to something the player just did (copied an item, ran a
 *           search). Said at once.
 *   area    the one line about the area the player is in: a permanent reward
 *           that is easy to walk past. Said at once, even in the field.
 *   aside   a passing remark (a death, an area too hard). Only shown to
 *           players who chose to see Rook's lines of text.
 *   act     a notice, shown as a "!" on him: something to act on.
 *   ask     a notice, shown as a "?" on him: he needs an answer to advise well.
 *
 * Notices are what could become a nuisance, so they are rationed:
 *   - one at a time: the weightiest waits at the front, the rest behind it;
 *   - only in town or a hideout: anything noticed in the field waits;
 *   - one new notice each time the player comes back to town;
 *   - each subject is raised once, and comes back only if something about it
 *     changes (the subject's key says what would have to change);
 *   - a question the player waves away is not asked again.
 * A question that answers the player's own copy (a build code, a build link)
 * is put at once: they are looking at it.
 *
 * Besides that: every kind of remark has a cooldown, there are four loudness
 * settings from silent to chatty, and he stays on his perch unless the player
 * has asked him to fly to items.
 */

const LEVELS = { silent: 0, quiet: 1, normal: 2, chatty: 3 };
const MINUTE = 60 * 1000;
const MAX_WAITING = 6;
const QUIET_GAP = 10 * MINUTE; // a player who stays in town is told the next thing after this long

/** How long a line stays up: long enough to read, no longer. */
function readingTime(text, extra) {
  const length = String(text || '').length + String(extra || '').length;
  return Math.max(3200, Math.min(7500, 2600 + length * 42));
}

class CrowBrain {
  /**
   * @param {object} deps
   * @param {object} deps.lines contents of data/crow-lines.json
   * @param {{chattiness?: string, tone?: string}} [deps.settings]
   * @param {() => number} [deps.now]
   * @param {() => number} [deps.random]
   * @param {string[]} [deps.dismissed] subjects of questions the player has waved away
   */
  constructor({ lines, settings, now, random, dismissed }) {
    this.lines = lines || {};
    this.settings = { chattiness: 'normal', tone: 'grim', pointAt: 'perch', ...(settings || {}) };
    this.now = now || Date.now;
    this.random = random || Math.random;
    this.lastSaid = new Map(); // category -> time
    this.lastIndex = new Map(); // category -> index of the last line used
    this.once = new Set();
    this.queue = []; // notices waiting their turn
    this.raised = new Set(); // subjects already put to the player
    this.dismissed = new Set(Array.isArray(dismissed) ? dismissed : []);
    this.inTown = true;
    this.allowance = 1; // new notices still allowed on this visit to town
    this.lastRelease = 0;
  }

  setSettings(settings) {
    this.settings = { ...this.settings, ...(settings || {}) };
  }

  get level() {
    return LEVELS[this.settings.chattiness] === undefined ? LEVELS.normal : LEVELS[this.settings.chattiness];
  }

  _line(category, vars = {}) {
    const tone = this.lines[this.settings.tone] ? this.settings.tone : 'grim';
    const pool = (this.lines[tone] && this.lines[tone][category]) || (this.lines.grim && this.lines.grim[category]) || [];
    if (!pool.length) return '';
    let index = Math.floor(this.random() * pool.length);
    if (pool.length > 1 && index === this.lastIndex.get(category)) index = (index + 1) % pool.length;
    this.lastIndex.set(category, index);
    return pool[index].replace(/\{(\w+)\}/g, (whole, name) => (vars[name] === undefined || vars[name] === null ? '' : String(vars[name])));
  }

  _cooled(category, ms) {
    const last = this.lastSaid.get(category);
    const now = this.now();
    if (last !== undefined && now - last < ms) return false;
    this.lastSaid.set(category, now);
    return true;
  }

  /** The keys that get an item to Rook: the game's own copy, and his key after it when he reads only on a press. */
  _copyKeys() {
    const key = this.settings.hotkeys && this.settings.hotkeys.readClipboard;
    // The one-key way: his key does both.
    if (this.settings.clipboardMode === 'one') return (this.settings.hotkeys && this.settings.hotkeys.copyRead) || 'Ctrl+C';
    return this.settings.clipboardMode === 'key' && key ? `Ctrl+Alt+C, then ${key}` : 'Ctrl+Alt+C';
  }

  _say(category, vars, opts = {}) {
    const text = opts.text || this._line(category, vars);
    if (!text) return null;
    // Flying over to an item is something the player opts into; by default he points from his perch.
    const fly = Boolean(opts.fly) && this.settings.pointAt === 'fly';
    return {
      type: 'say',
      kind: opts.kind || 'answer',
      category,
      text,
      note: opts.note || null, // a warning that goes with it
      extra: opts.extra || null, // a plain second line
      mood: opts.mood || 'neutral',
      where: fly ? 'cursor' : 'perch',
      fly,
      buttons: opts.buttons || [],
      ttl: readingTime(text, opts.note || opts.extra),
    };
  }

  /**
   * Put a notice in the queue, and hand back whatever may be shown now.
   * @param {object|null} action from _say
   * @param {{subject: string, weight?: number, prompted?: boolean, again?: boolean}} o
   *   prompted: it answers the player's own action, so it is shown at once; again: the player asked to be asked again
   */
  _notice(action, o) {
    if (!action) return [];
    const subject = String(o.subject);
    if (this.dismissed.has(subject) && !o.again) return [];
    if (this.raised.has(subject) && !o.again) return [];
    action.subject = subject;
    action.weight = o.weight || 1;
    if (o.prompted) {
      this.raised.add(subject);
      this.queue = this.queue.filter((a) => a.subject !== subject);
      return [action];
    }
    if (this.queue.some((a) => a.subject === subject)) return [];
    this.queue.push(action);
    this.queue.sort((a, b) => b.weight - a.weight); // stable: of equal weight, the older goes first
    if (this.queue.length > MAX_WAITING) this.queue.length = MAX_WAITING;
    return this._release();
  }

  /** The next notice, if the player is in town and has not just been given one. */
  _release() {
    if (!this.inTown || !this.queue.length) return [];
    // Told to be silent, he holds what is waiting; it is still there if he is let speak again.
    if (this.level === LEVELS.silent) return [];
    const now = this.now();
    if (this.allowance <= 0 && now - this.lastRelease < QUIET_GAP) return [];
    const next = this.queue.shift();
    this.allowance = 0;
    this.lastRelease = now;
    this.raised.add(next.subject);
    return [next];
  }

  /** The player waved a question away: it is not put again. */
  dismiss(subject) {
    const key = String(subject || '');
    if (!key) return;
    this.dismissed.add(key);
    this.queue = this.queue.filter((a) => a.subject !== key);
    // Only the latest are remembered; a build offered long ago may be offered again.
    if (this.dismissed.size > 60) this.dismissed = new Set([...this.dismissed].slice(-40));
  }

  /**
   * @param {object} event
   * @returns {Array<object>} actions for the overlay to perform
   */
  handle(event) {
    if (!event) return [];
    const level = this.level;
    const out = [];
    const push = (a) => {
      if (a) out.push(a);
    };

    switch (event.type) {
      case 'startup': {
        if (level >= LEVELS.quiet && !event.greeted) push(this._say('greeting', { copy: this._copyKeys() }));
        break;
      }

      case 'item': {
        if (level === LEVELS.silent) break;
        const vars = { gain: event.gainText, slot: event.slotLabel, level: event.needsLevel };
        if (event.verdict === 'gated') {
          // Better by the numbers but it would switch something off: said, so it is not put on by mistake.
          push(this._say('gated', vars, { mood: 'grim', note: event.gate || null, buttons: [{ label: 'Compare', action: 'open-compare' }] }));
        } else if (event.verdict === 'later') {
          push(this._say('later', vars, { mood: 'pleased', note: event.warning || null, buttons: [{ label: 'Compare', action: 'open-compare' }] }));
        } else if (event.verdict === 'upgrade') {
          push(this._say('upgrade', vars, {
            mood: 'pleased',
            fly: true,
            note: event.warning || null,
            buttons: [{ label: 'Compare', action: 'open-compare' }],
          }));
        } else if (event.verdict === 'sidegrade') {
          if (level >= LEVELS.chatty && this._cooled('sidegrade', 10 * 1000)) push(this._say('sidegrade', vars));
        } else if (event.verdict === 'downgrade') {
          if (level >= LEVELS.chatty && this._cooled('downgrade', 15 * 1000)) push(this._say('downgrade', vars, { mood: 'grim' }));
        } else if (event.verdict === 'unseen') {
          // Typed numbers, and a slot he has not been shown: he asks, once in a while, rather than judge against nothing.
          if (level >= LEVELS.normal && this._cooled('unseen', 20 * 1000)) push(this._say('unseen', vars, { buttons: [{ label: 'Compare', action: 'open-compare' }] }));
        } else if (event.verdict === 'nobuild') {
          if (level >= LEVELS.normal && !this.once.has('nobuild')) {
            this.once.add('nobuild');
            push(this._say('nobuild', vars, { buttons: [{ label: 'Open Gear checker', action: 'open-gear' }] }));
          }
        }
        break;
      }

      case 'craft': {
        if (level === LEVELS.silent || !event.advice) break;
        const a = event.advice;
        const mood = a.status === 'done' ? 'pleased' : a.status === 'stop' || a.status === 'restart' ? 'grim' : 'neutral';
        push(this._say('craft', {}, { text: a.say, mood, fly: true, buttons: [{ label: 'Crafting coach', action: 'open-coach' }] }));
        if (a.status === 'done' && level >= LEVELS.normal) push(this._say('craftDone', {}, { mood: 'pleased' }));
        break;
      }

      case 'zone': {
        const area = event.area || {};
        this.inTown = Boolean(area.town);
        if (this.inTown) {
          // Back in town: one notice, the weightiest that is waiting.
          if (!event.previous || !event.previous.town) this.allowance = 1;
          out.push(...this._release());
          break;
        }
        if (level === LEVELS.silent) break;
        // The Leveling buddy's remarks (rewards here, the area's level) are off: that page was taken out in 0.19.0.
        if (this.settings.levelingNotices !== true) break;
        const gap = event.gap || { state: 'unknown' };
        const key = area.code || area.name;
        if (gap.state === 'under' && !this.once.has(`under:${key}`)) {
          this.once.add(`under:${key}`);
          push(this._say('underLevel', { diff: Math.abs(gap.diff) }, { mood: 'warn', kind: 'aside' }));
        } else if (gap.state === 'over' && level >= LEVELS.chatty && !this.once.has(`over:${key}`)) {
          this.once.add(`over:${key}`);
          push(this._say('overLevel', { diff: gap.diff }, { kind: 'aside' }));
        }
        const pending = event.pending || [];
        // The one line about this area: what not to walk past. Said once for each reward, whatever the loudness short of silent.
        if (pending.length && !this.once.has(`reward:${pending[0].id}`)) {
          this.once.add(`reward:${pending[0].id}`);
          push(this._say('zoneReward', { zone: area.name, what: lowerFirst(pending[0].what), reward: pending[0].reward }, {
            kind: 'area',
            extra: pending.length > 1 ? `And ${pending.length - 1} more here.` : null,
            buttons: [{ label: 'Leveling buddy', action: 'open-leveling' }],
          }));
        }
        break;
      }

      case 'levelup': {
        if (level < LEVELS.quiet) break;
        if (this.settings.levelingNotices !== true) break;
        const unlocks = event.unlocks || [];
        if (unlocks.length) {
          const tier = unlocks[unlocks.length - 1];
          out.push(...this._notice(this._say('flask', { tier: tier.name, level: tier.level }, { kind: 'act' }), { subject: `flask:${tier.level}`, weight: 2 }));
        }
        break;
      }

      case 'death': {
        if (level < LEVELS.normal) break;
        const cooldown = level >= LEVELS.chatty ? 2 * MINUTE : 10 * MINUTE;
        if (this._cooled('death', cooldown)) push(this._say('death', { n: event.deaths }, { mood: 'grim', kind: 'aside' }));
        break;
      }

      case 'stageOffer': {
        // An offer of the next stage, made once; the player decides. Short of silent, whatever the loudness.
        // (Two questions: one stage shows more, the other has him say less.)
        if (level === LEVELS.silent) break;
        out.push(...this._notice(this._say('stageOffer', { name: event.name }, { text: event.line === 'more' ? this._line('stageOfferMore', { name: event.name }) : null, kind: 'ask', buttons: [{ label: `Switch to ${event.name}`, action: `preset-${event.to}` }] }), { subject: `stage:${event.to}`, weight: 3, prompted: true }));
        break;
      }

      case 'killerAsk': {
        // Quest-style, once for the place: a question with a way to answer it.
        if (level < LEVELS.quiet) break;
        push(this._say('killerAsk', { n: event.deaths }, { kind: 'act', buttons: [{ label: 'Tell Rook', action: 'open-killer' }] }));
        break;
      }

      case 'reward': {
        // Confirming a reward just taken is chatter: the game said so already.
        if (level < LEVELS.chatty || !event.reward || this.settings.levelingNotices !== true) break;
        out.push(...this._notice(this._say('rewardDone', { reward: event.reward.reward }, { mood: 'pleased', kind: 'act' }), { subject: `reward:${event.reward.id}`, weight: 1 }));
        break;
      }

      case 'build': {
        // The player copied a build code: answer it, whatever the loudness (short of silent).
        if (level === LEVELS.silent) break;
        // With a build already in hand, a second one is most likely someone else's to compare against.
        out.push(...this._notice(this._say(event.have ? 'buildOfferGuide' : 'buildOffer', { who: event.who }, {
          kind: 'ask',
          buttons: event.have
            ? [{ label: 'Compare it with mine', action: 'guide-pending' }, { label: 'It is my build', action: 'import-build' }]
            : [{ label: 'Import it', action: 'import-build' }],
        }), { subject: `build:${event.key || event.who}`, weight: 4, prompted: true, again: Boolean(event.again) }));
        break;
      }

      case 'guideLink': {
        // The player copied a link to a shared build: offer to fetch it as their guide. Nothing is fetched until they say yes.
        if (level === LEVELS.silent) break;
        out.push(...this._notice(this._say('guideLinkOffer', {}, {
          kind: 'ask',
          buttons: [{ label: 'Take it as my guide', action: 'take-guide' }],
        }), { subject: `link:${event.link}`, weight: 4, prompted: true }));
        break;
      }

      case 'switchDue': {
        // The character has reached the level the next build was planned for. A suggestion; the switch is the player's.
        if (level < LEVELS.quiet) break;
        out.push(...this._notice(this._say('switchDue', { level: event.level, from: event.from }, {
          mood: 'pleased',
          kind: 'act',
          buttons: [{ label: 'Open the guide', action: 'open-guide' }],
        }), { subject: `switch:${event.from}`, weight: 4 }));
        break;
      }

      case 'guideClosed': {
        // A link to a site that does not let other tools fetch its builds: say so, and how to bring the build over.
        if (level === LEVELS.silent) break;
        push(this._say(event.why === 'contact' ? 'guideNoContact' : 'guideClosed', { site: event.site }));
        break;
      }

      case 'check': {
        // A line of the floor checklist fails: the one next step, told once for each part of the campaign.
        if (level === LEVELS.silent || !event.text) break;
        out.push(...this._notice(this._say('checklist', {}, {
          text: `${event.label}: ${event.text}`,
          kind: 'act',
          mood: 'warn',
          buttons: [{ label: 'Show me the fix', action: 'open-check' }],
        }), { subject: `check:${event.id}:${event.stage}`, weight: 4 }));
        break;
      }

      case 'passed': {
        // Rewards left behind in an act the player has moved on from.
        if (level === LEVELS.silent || !event.count || this.settings.levelingNotices !== true) break;
        out.push(...this._notice(this._say('passedRewards', { count: event.count === 1 ? '1 reward' : `${event.count} rewards`, act: event.act }, {
          kind: 'act',
          extra: (event.names || []).slice(0, 3).join('; ') || null,
          buttons: [{ label: 'Leveling buddy', action: 'open-leveling' }],
        }), { subject: `passed:${event.act}:${event.count}`, weight: 3 }));
        break;
      }

      case 'deal': {
        if (level === LEVELS.silent) break;
        if (event.deal) {
          // An empty slot has nothing to be better than: the price is the news.
          push(this._say(event.empty ? 'dealEmpty' : 'deal', { slot: event.slotLabel, gain: event.gainText, price: event.priceText }, {
            mood: 'pleased',
            buttons: [{ label: 'Show listings', action: 'open-gear' }],
          }));
        } else {
          push(this._say(event.empty ? 'noDealsEmpty' : 'noDeals', { slot: event.slotLabel }));
        }
        break;
      }

      case 'hush': {
        this.settings.chattiness = 'quiet';
        this.queue.length = 0;
        push(this._say('hush', {}));
        break;
      }

      case 'guide': {
        // A level gained makes one of the guide's pieces wearable. A key piece is named first.
        if (level < LEVELS.quiet) break;
        const pieces = event.pieces || [];
        const piece = pieces.find((p) => p.key) || pieces[0];
        if (!piece) break;
        out.push(...this._notice(this._say(piece.key ? 'guideKey' : 'guidePiece', { level: event.level, name: piece.name, slot: lowerFirst(piece.label) }, {
          mood: 'pleased',
          kind: 'act',
          extra: pieces.length > 1 ? `And ${pieces.length - 1} more of the guide's pieces.` : null,
          buttons: [{ label: 'Open the guide', action: 'open-guide' }],
        }), { subject: `guide:${piece.slot}:${piece.name}`, weight: piece.key ? 5 : 3 }));
        break;
      }

      default:
        break;
    }
    return out;
  }
}

function lowerFirst(text) {
  const s = String(text || '');
  return s ? s[0].toLowerCase() + s.slice(1) : s;
}

module.exports = { CrowBrain, LEVELS, readingTime };
