'use strict';

/**
 * Keeps requests to the trade site inside the limits the site itself reports.
 *
 * Every trade response carries headers such as
 *   X-Rate-Limit-Rules: Ip,Account
 *   X-Rate-Limit-Ip: 5:10:60,15:60:300        (max hits : window seconds : penalty seconds)
 *   X-Rate-Limit-Ip-State: 1:10:0,1:60:0      (hits so far : window : penalty in force)
 * and a Retry-After header when a limit has been broken.
 *
 * Until the first response arrives the limiter assumes one request every five
 * seconds. It always stays one request under each limit, because being
 * rate-limited locks the player out of the trade site in their browser too.
 */

const DEFAULT_RULES = [{ max: 1, window: 5 }];

function parseRuleList(value) {
  if (!value) return [];
  return String(value)
    .split(',')
    .map((part) => part.trim().split(':').map(Number))
    .filter((p) => p.length >= 2 && p.every(Number.isFinite))
    .map(([a, b, c]) => ({ a, window: b, c: c || 0 }));
}

class RateLimiter {
  /**
   * @param {{now?: () => number, sleep?: (ms: number) => Promise<void>, margin?: number}} [opts]
   */
  constructor(opts = {}) {
    this.now = opts.now || Date.now;
    this.sleep = opts.sleep || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.margin = opts.margin === undefined ? 1 : opts.margin;
    this.policies = new Map();
  }

  _policy(name) {
    let p = this.policies.get(name);
    if (!p) {
      p = { rules: DEFAULT_RULES.map((r) => ({ ...r })), hits: [], blockedUntil: 0 };
      this.policies.set(name, p);
    }
    return p;
  }

  /** Milliseconds to wait before the next request under this policy is safe. */
  waitTime(name) {
    const p = this._policy(name);
    const now = this.now();
    let wait = Math.max(0, p.blockedUntil - now);
    for (const rule of p.rules) {
      const allowed = Math.max(1, rule.max - this.margin);
      const windowMs = rule.window * 1000;
      const recent = p.hits.filter((t) => now - t < windowMs);
      if (recent.length >= allowed) {
        const oldestThatCounts = recent[recent.length - allowed];
        wait = Math.max(wait, oldestThatCounts + windowMs - now);
      }
    }
    return Math.max(0, Math.ceil(wait));
  }

  /** Wait until a request is allowed, then record it. */
  async acquire(name) {
    for (;;) {
      const wait = this.waitTime(name);
      if (wait <= 0) break;
      await this.sleep(wait);
    }
    const p = this._policy(name);
    const now = this.now();
    p.hits.push(now);
    const longest = Math.max(...p.rules.map((r) => r.window)) * 1000;
    p.hits = p.hits.filter((t) => now - t < longest);
  }

  /**
   * Adopt the limits from a response.
   * @param {string} name
   * @param {(header: string) => (string|null|undefined)} getHeader
   */
  update(name, getHeader) {
    const ruleNames = String(getHeader('x-rate-limit-rules') || '')
      .split(',')
      .map((r) => r.trim())
      .filter(Boolean);
    if (!ruleNames.length) return;

    const p = this._policy(name);
    const now = this.now();
    const rules = [];
    let phantom = 0;
    let penalty = 0;
    for (const ruleName of ruleNames) {
      const limits = parseRuleList(getHeader(`x-rate-limit-${ruleName}`));
      const states = parseRuleList(getHeader(`x-rate-limit-${ruleName}-state`));
      limits.forEach((limit, i) => {
        rules.push({ max: limit.a, window: limit.window });
        const state = states[i];
        if (!state) return;
        penalty = Math.max(penalty, state.c);
        const ours = p.hits.filter((t) => now - t < limit.window * 1000).length;
        phantom = Math.max(phantom, state.a - ours);
      });
    }
    if (rules.length) p.rules = rules;
    // The server has seen more requests than we made (another tool, or the
    // player's browser). Count them so we slow down accordingly.
    for (let i = 0; i < phantom; i++) p.hits.push(now);
    if (penalty > 0) p.blockedUntil = Math.max(p.blockedUntil, now + penalty * 1000);
  }

  /** The site said to back off (HTTP 429). */
  penalize(name, seconds) {
    const p = this._policy(name);
    const s = Number.isFinite(seconds) && seconds > 0 ? seconds : 60;
    p.blockedUntil = Math.max(p.blockedUntil, this.now() + s * 1000);
  }

  describe(name) {
    const p = this._policy(name);
    return { rules: p.rules.map((r) => ({ ...r })), waitMs: this.waitTime(name) };
  }
}

module.exports = { RateLimiter, parseRuleList };
