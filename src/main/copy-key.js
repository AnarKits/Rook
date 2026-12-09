'use strict';

/**
 * One key that copies the item under the pointer and reads it (the "one key" way of showing Rook an item).
 *
 * This is the one place Rook sends anything to the game, and it keeps to the rules the game's makers set for
 * macros (pathofexile.com/developer/docs, read 28 November 2026):
 *   - it runs only when the player presses Rook's key: never on a timer, a file change or anything seen on screen;
 *   - it does one fixed thing;
 *   - that thing is one action in the game: the game's own "copy with details" key (Ctrl+Alt+C), once.
 * The game's copy key is sent only when the game's window is the one in front.
 *
 * Since 0.39.0 the key is Ctrl+C by default (Ryan, 9 Dec 2026: "ctrl+c should be the copy method"). A key Rook
 * registers is his in every program, so with another window in front he hands the press back: main.js lets go
 * of the key, the helper presses plain Ctrl+C once ("pass"), and main.js takes the key again. That is the
 * player's own copy, delivered where they made it; nothing of Rook's is added to it.
 *
 * Windows only. The keys are sent by a PowerShell helper kept running beside Rook (Windows' own, nothing added to
 * the install); it is started the first time the key is pressed.
 */

const GAME_TITLE = 'Path of Exile 2';

// Reads a line. For "copy" it sends Ctrl+Alt+C once if the game is in front, and answers "sent" or "notgame".
// For "pass" it presses plain Ctrl+C once, for the program in front, and answers "passed".
const SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  'Add-Type -AssemblyName System.Windows.Forms',
  'Add-Type @"',
  'using System; using System.Runtime.InteropServices; using System.Text;',
  'public class RookWin {',
  '  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();',
  '  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);',
  '}',
  '"@',
  "[Console]::Out.WriteLine('ready')",
  'while ($true) {',
  '  $line = [Console]::In.ReadLine()',
  '  if ($line -eq $null) { break }',
  "  if ($line -eq 'pass') { [System.Windows.Forms.SendKeys]::SendWait('^c'); [Console]::Out.WriteLine('passed'); continue }",
  "  if ($line -ne 'copy') { continue }",
  '  $sb = New-Object System.Text.StringBuilder 256',
  '  [void][RookWin]::GetWindowText([RookWin]::GetForegroundWindow(), $sb, 256)',
  `  if ($sb.ToString().Trim() -eq '${GAME_TITLE}') {`,
  "    [System.Windows.Forms.SendKeys]::SendWait('^%c')",
  "    [Console]::Out.WriteLine('sent')",
  "  } else { [Console]::Out.WriteLine('notgame ' + $sb.ToString()) }",
  '}',
].join('\n');

class CopyKey {
  /**
   * @param {object} deps
   * @param {Function} deps.spawn child_process.spawn
   * @param {string} deps.platform process.platform
   * @param {(line: string) => void} [deps.log]
   * @param {() => void} deps.onSent the game was sent its copy key: read the clipboard, once
   * @param {() => void} [deps.onNotGame] the key was pressed with another window in front: nothing was sent
   * @param {(message: string) => void} [deps.onProblem] the helper could not be started or stopped by itself
   */
  constructor(deps) {
    this.deps = deps;
    this.child = null;
    this.buffer = '';
    this.pending = 0; // when the press now being served was made; 0 when none is
    this.deaths = 0; // helpers that stopped without ever answering, in a row
    this.now = deps.now || Date.now;
  }

  /**
   * Whether a key can be Rook's copy key. It is held down while the game's own Ctrl+Alt+C is sent, so it must
   * not add Shift (the game would see Ctrl+Alt+Shift+C) and must not be the key Rook sends (he would hear
   * his own press and send again, with nobody pressing anything). Ctrl+C itself is allowed: what is sent to
   * the game is Ctrl+Alt+C, which is another key, and outside the game the press is handed back (see pass()).
   */
  static safeKey(accelerator) {
    const parts = String(accelerator || '').split('+').map((p) => p.trim().toLowerCase()).filter(Boolean);
    if (parts.length < 2) return false;
    const key = parts[parts.length - 1];
    const mods = parts.slice(0, -1).map((m) => (m === 'control' || m === 'commandorcontrol' || m === 'cmdorctrl' ? 'ctrl' : m));
    if (key === 'c' && !(mods.length === 1 && mods[0] === 'ctrl')) return false;
    return !parts.slice(0, -1).some((m) => m === 'shift' || m === 'super' || m === 'meta' || m === 'cmd' || m === 'command');
  }

  available() {
    return this.deps.platform === 'win32';
  }

  _log(line) {
    if (this.deps.log) this.deps.log(line);
  }

  _start() {
    if (this.child || !this.available()) return Boolean(this.child);
    try {
      const child = this.deps.spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', SCRIPT], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
      this.child = child;
      this.buffer = '';
      child.stdout.on('data', (chunk) => this._read(String(chunk)));
      // A helper that has gone takes its pipe with it: that is a stopped helper, not a crash of Rook's.
      child.stdin.on('error', (err) => this._log(`Copy key helper pipe: ${err && err.message}`));
      const gone = (why) => {
        if (this.child !== child) return;
        this.child = null;
        this.pending = 0;
        this.deaths += 1;
        this._log(`Copy key helper stopped: ${why}`);
        if (this.deaths === 3 && this.deps.onProblem) this.deps.onProblem('The helper that presses the copy key keeps stopping.');
      };
      child.on('error', (err) => { gone(err && err.message); if (this.deps.onProblem) this.deps.onProblem('Rook could not start the helper that presses the copy key.'); });
      child.on('exit', (code) => gone(`exit ${code}`));
      this._log('Copy key helper started');
      return true;
    } catch (err) {
      this.child = null;
      this._log(`Copy key helper failed to start: ${err && err.message}`);
      if (this.deps.onProblem) this.deps.onProblem('Rook could not start the helper that presses the copy key.');
      return false;
    }
  }

  _read(text) {
    this.buffer += text;
    let at;
    while ((at = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, at).trim();
      this.buffer = this.buffer.slice(at + 1);
      if (line === 'ready') { this.deaths = 0; continue; }
      if (line === 'passed') { if (this.deps.onPassed) this.deps.onPassed(); continue; }
      if (line !== 'sent' && !line.startsWith('notgame')) continue;
      this.pending = 0;
      this.deaths = 0;
      if (line === 'sent') this.deps.onSent();
      else if (this.deps.onNotGame) this.deps.onNotGame(line.slice(8).trim());
    }
  }

  /** The player pressed Rook's key: ask for the game's copy key, once. Nothing is queued, repeated or retried. */
  press() {
    if (!this.available()) return false;
    // One press, one action. While a press is being served (the helper's first start takes a second or two)
    // further presses are dropped, not queued; and a held key, which Windows repeats, counts once.
    const now = this.now();
    if (this.pending && now - this.pending < 5000) { this.lastPress = now; return false; }
    if (this.lastPress && now - this.lastPress < 400) { this.lastPress = now; return false; }
    this.lastPress = now;
    if (this.deaths >= 3) return false; // it keeps stopping: the player has been told, and nothing is retried
    if (!this._start()) return false;
    try {
      this.pending = now;
      this.child.stdin.write('copy\n');
      return true;
    } catch (err) {
      this.pending = 0;
      this._log(`Copy key helper would not take the press: ${err && err.message}`);
      return false;
    }
  }

  /** Start the helper before the first press, so a first Ctrl+C in another program is not kept waiting. */
  warm() {
    if (this.available() && this.deaths < 3) this._start();
  }

  /**
   * Hand a press back to the program in front: plain Ctrl+C, once. Only ever called in answer to a press that
   * found another window in front (never for the game, never by itself). False when it could not be asked for.
   */
  pass() {
    if (!this.child) return false;
    try {
      this.child.stdin.write('pass\n');
      return true;
    } catch (err) {
      this._log(`Copy key helper would not hand the press back: ${err && err.message}`);
      return false;
    }
  }

  /** The player changed the setting or the key: a fresh start is allowed again. */
  reset() {
    this.deaths = 0;
    this.pending = 0;
  }

  stop() {
    const child = this.child;
    this.child = null;
    this.pending = 0;
    if (!child) return;
    try { child.stdin.end(); } catch (_) { /* already gone */ }
    try { child.kill(); } catch (_) { /* already gone */ }
  }
}

module.exports = { CopyKey, SCRIPT, GAME_TITLE };
