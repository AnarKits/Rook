'use strict';

/**
 * Reads lines from Path of Exile 2's Client.txt (English client).
 *
 * Line shapes this understands (all checked against a real campaign log):
 *   ... [DEBUG Client 123] Generating level 2 area "G1_2" with seed 3400077193
 *   ... [INFO Client 123] [SCENE] Set Source [Clearfell]
 *   ... [INFO Client 123] : Name (Mercenary) is now level 2
 *   ... [INFO Client 123] : Name has been slain.
 *   ... [INFO Client 123] : Name has received +10% to [Resistances|Cold Resistance].
 *   ... [INFO Client 123] : You have received 2 Weapon Set Passive Skill Points.
 *
 * The game writes this file in the language of its interface, so other
 * languages will not match these patterns.
 */

const { stripMarkup } = require('./text');

const RE_AREA = /Generating level (\d+) area "([^"]+)"(?: with seed (\d+))?/;
const RE_SCENE = /\[SCENE\] Set Source \[(.+)\]\s*$/;
const RE_LEVEL = /\] : (.+?) \(([^)]+)\) is now level (\d+)\s*$/;
const RE_SLAIN = /\] : (.+?) has been slain\.\s*$/;
const RE_BONUS = /\] : (.+?) has received (.+?)\.?\s*$/;
const RE_POINTS = /\] : You have received (\d+|an?) (.+?) Skill Points?\.\s*$/;
const RE_TIME = /^(\d{4})\/(\d{2})\/(\d{2}) (\d{2}):(\d{2}):(\d{2})/;

function parseLine(line) {
  if (!line) return null;
  let m;
  if ((m = line.match(RE_AREA))) {
    return { type: 'area', level: Number(m[1]), code: m[2], seed: m[3] || null };
  }
  if ((m = line.match(RE_SCENE))) {
    const name = m[1].trim();
    if (name.startsWith('(')) return { type: 'scene-clear' }; // "(null)" / "(unknown)"
    return { type: 'scene', name };
  }
  // Chat lines look like "] #Name: text" or "] @From Name: text"; the lines
  // we want all start with "] : " which chat cannot produce.
  if (!line.includes('] : ')) return null;
  if ((m = line.match(RE_LEVEL))) {
    return { type: 'levelup', character: m[1], className: m[2], level: Number(m[3]) };
  }
  if ((m = line.match(RE_SLAIN))) {
    return { type: 'death', character: m[1] };
  }
  if ((m = line.match(RE_POINTS))) {
    const count = /^\d+$/.test(m[1]) ? Number(m[1]) : 1;
    return { type: 'reward', text: `${count} ${m[2]} Skill Points`, points: count, pointType: m[2] };
  }
  if ((m = line.match(RE_BONUS))) {
    return { type: 'reward', character: m[1], text: stripMarkup(m[2]).trim() };
  }
  return null;
}

function lineTime(line) {
  const m = line && line.match(RE_TIME);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6])).getTime();
}

function isTownCode(code) {
  return /_town$/i.test(code || '') || /^hideout/i.test(code || '');
}

function actOfCode(code) {
  const m = /^([GP])(\d+)_/i.exec(code || '');
  if (!m) return /^map/i.test(code || '') ? 'maps' : null;
  return m[1].toUpperCase() === 'G' ? `act${m[2]}` : `interlude${m[2]}`;
}

/**
 * Keeps track of where the character is. Feed it parsed events; it returns
 * higher-level events the rest of the app reacts to.
 */
class LogTracker {
  constructor() {
    this.area = null; // { code, level, name, town, act }
    this.pendingArea = null;
    this.character = null; // { name, className, level }
    this.deaths = 0;
    this.visited = new Set();
  }

  /** @returns {Array<object>} zero or more app events */
  feed(event) {
    if (!event) return [];
    switch (event.type) {
      case 'area':
        this.pendingArea = { code: event.code, level: event.level };
        return [];
      case 'scene-clear':
        return [];
      case 'scene': {
        // A scene name with no freshly generated area is the world map or the
        // atlas ("Act 1", "Interlude", "Atlas"), or the zone name again after
        // closing them. Neither is a zone change.
        if (!this.pendingArea) return [];
        const pending = this.pendingArea;
        this.pendingArea = null;
        const previous = this.area;
        const firstVisit = !this.visited.has(pending.code);
        this.visited.add(pending.code);
        this.area = {
          code: pending.code,
          level: pending.level,
          name: event.name,
          town: isTownCode(pending.code),
          act: actOfCode(pending.code),
        };
        return [{ type: 'zone', area: this.area, previous, firstVisit }];
      }
      case 'levelup':
        this.character = { name: event.character, className: event.className, level: event.level };
        return [{ type: 'levelup', character: this.character, level: event.level }];
      case 'death':
        // Other players dying nearby also show up; only count our own character.
        if (this.character && event.character !== this.character.name) return [];
        this.deaths += 1;
        return [{ type: 'death', deaths: this.deaths, area: this.area }];
      case 'reward':
        return [{ type: 'reward', text: event.text, area: this.area, points: event.points || null, pointType: event.pointType || null }];
      default:
        return [];
    }
  }

  snapshot() {
    return { area: this.area, character: this.character, deaths: this.deaths };
  }
}

module.exports = { parseLine, lineTime, isTownCode, actOfCode, LogTracker };
