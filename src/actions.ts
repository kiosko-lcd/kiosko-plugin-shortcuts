/**
 * What each button does, on Linux, macOS and Windows: the program it runs
 * and, where there is more than one way, the next one to try when the
 * first isn't installed. Nothing here runs anything by itself: `runAction`
 * takes a `Runner`, the real one from child_process or a fake in tests.
 */
import { execFile, spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const ACTIONS = ['open', 'run', 'play-pause', 'previous', 'next', 'volume-down', 'volume-up', 'mute', 'mic-mute', 'lock'] as const;
export type ActionId = (typeof ACTIONS)[number];
export type Platform = 'linux' | 'darwin' | 'win32';

/** The actions that need a target: what to open, the command to run. */
export const NEEDS_TARGET: ReadonlySet<ActionId> = new Set(['open', 'run']);

export type Outcome =
  | { ok: true }
  /**
   * `missing`: none of the programs it needs is installed (`detail` names them);
   * `failed`: the program said no (`detail`: the first line it wrote);
   * `unavailable`: not on this system; `empty`: no target set.
   */
  | { ok: false; why: 'missing' | 'failed' | 'unavailable' | 'empty'; detail?: string };

export interface Ran {
  code: number;
  stdout: string;
  stderr: string;
}

/** How programs are run: the real one below, or a fake in tests. */
export interface Runner {
  /** Runs a program to its end. Rejects with `code: 'ENOENT'` when it isn't installed. */
  run(file: string, args: string[], o?: { verbatim?: boolean }): Promise<Ran>;
  /** Starts a program and leaves it running (an app, a command): resolves once it started. */
  start(file: string, args: string[], o?: { verbatim?: boolean }): Promise<void>;
}

/** Whether an action can work on a platform at all. */
export function available(action: ActionId, platform: string): boolean {
  if (platform !== 'linux' && platform !== 'darwin' && platform !== 'win32') return false;
  // No built-in way to mute the microphone on Windows without another program.
  return !(action === 'mic-mute' && platform === 'win32');
}

const isMissing = (e: unknown) => (e as NodeJS.ErrnoException)?.code === 'ENOENT';
const firstLine = (s: string) => s.trim().split('\n')[0]?.slice(0, 120) ?? '';

/** Runs the first of `tries` that is installed; the next one only when one isn't. */
async function firstOf(r: Runner, tries: [string, string[]][]): Promise<Outcome> {
  for (const [file, args] of tries) {
    try {
      const out = await r.run(file, args);
      return out.code === 0 ? { ok: true } : { ok: false, why: 'failed', detail: firstLine(out.stderr || out.stdout) || `${file}: ${out.code}` };
    } catch (e) {
      if (!isMissing(e)) return { ok: false, why: 'failed', detail: firstLine(String((e as Error).message ?? e)) };
    }
  }
  return { ok: false, why: 'missing', detail: tries.map(([f]) => f).join(', ') };
}

async function started(r: Runner, file: string, args: string[], o?: { verbatim?: boolean }): Promise<Outcome> {
  try {
    await r.start(file, args, o);
    return { ok: true };
  } catch (e) {
    return isMissing(e) ? { ok: false, why: 'missing', detail: file } : { ok: false, why: 'failed', detail: firstLine(String((e as Error).message ?? e)) };
  }
}

/** A bare name (`firefox`, `Calculator`), not a path, a web address or a file: an app. */
export const isAppName = (t: string) => !/[\\/:~]/.test(t) && !/\.[a-z0-9]{1,5}$/i.test(t);

/* ---------- Linux ---------- */

const MPRIS: Record<'play-pause' | 'previous' | 'next', [playerctl: string, method: string]> = {
  'play-pause': ['play-pause', 'PlayPause'],
  previous: ['previous', 'Previous'],
  next: ['next', 'Next'],
};

/** The media player over D-Bus (MPRIS), for when playerctl isn't installed: the first player found. */
async function mprisCall(r: Runner, method: string): Promise<Outcome> {
  let names: Ran;
  try {
    names = await r.run('gdbus', ['call', '--session', '--dest', 'org.freedesktop.DBus', '--object-path', '/org/freedesktop/DBus', '--method', 'org.freedesktop.DBus.ListNames']);
  } catch (e) {
    return isMissing(e) ? { ok: false, why: 'missing', detail: 'playerctl, gdbus' } : { ok: false, why: 'failed', detail: firstLine(String(e)) };
  }
  const players = [...names.stdout.matchAll(/'(org\.mpris\.MediaPlayer2\.[^']+)'/g)].map((m) => m[1]!);
  if (!players.length) return { ok: false, why: 'failed', detail: 'no media player' };
  // The one playing, else a paused one (what play/pause would resume), else the first: as playerctl chooses.
  const status = async (p: string) => {
    try {
      const out = await r.run('gdbus', ['call', '--session', '--dest', p, '--object-path', '/org/mpris/MediaPlayer2', '--method', 'org.freedesktop.DBus.Properties.Get', 'org.mpris.MediaPlayer2.Player', 'PlaybackStatus']);
      return /Playing/.test(out.stdout) ? 0 : /Paused/.test(out.stdout) ? 1 : 2;
    } catch {
      return 2;
    }
  };
  const ranks = players.length > 1 ? await Promise.all(players.map(status)) : [0];
  const player = players[ranks.indexOf(Math.min(...ranks))]!;
  return firstOf(r, [['gdbus', ['call', '--session', '--dest', player, '--object-path', '/org/mpris/MediaPlayer2', '--method', `org.mpris.MediaPlayer2.Player.${method}`]]]);
}

async function linux(r: Runner, action: ActionId, target: string): Promise<Outcome> {
  switch (action) {
    case 'open':
      if (isAppName(target)) {
        // Its desktop entry (`org.gnome.Calculator`, `firefox`), else the program of that name.
        const o = await firstOf(r, [['gtk-launch', [target]]]);
        if (o.ok) return o;
        if (!/\s/.test(target)) {
          const p = await started(r, target, []);
          if (p.ok || p.why !== 'missing') return p;
        }
        return { ok: false, why: 'failed', detail: `no app "${target}"` };
      }
      for (const [file, args] of [['xdg-open', [target]], ['gio', ['open', target]]] as [string, string[]][]) {
        const o = await started(r, file, args);
        if (o.ok || o.why !== 'missing') return o;
      }
      return { ok: false, why: 'missing', detail: 'xdg-open, gio' };
    case 'run':
      return started(r, '/bin/sh', ['-c', target]);
    case 'play-pause':
    case 'previous':
    case 'next': {
      const [cmd, method] = MPRIS[action];
      const o = await firstOf(r, [['playerctl', [cmd]]]);
      return !o.ok && o.why === 'missing' ? mprisCall(r, method) : o;
    }
    case 'volume-down':
    case 'volume-up': {
      const sign = action === 'volume-up' ? '+' : '-';
      return firstOf(r, [
        ['wpctl', ['set-volume', '-l', '1.0', '@DEFAULT_AUDIO_SINK@', `5%${sign}`]],
        ['pactl', ['set-sink-volume', '@DEFAULT_SINK@', `${sign}5%`]],
      ]);
    }
    case 'mute':
      return firstOf(r, [
        ['wpctl', ['set-mute', '@DEFAULT_AUDIO_SINK@', 'toggle']],
        ['pactl', ['set-sink-mute', '@DEFAULT_SINK@', 'toggle']],
      ]);
    case 'mic-mute':
      return firstOf(r, [
        ['wpctl', ['set-mute', '@DEFAULT_AUDIO_SOURCE@', 'toggle']],
        ['pactl', ['set-source-mute', '@DEFAULT_SOURCE@', 'toggle']],
      ]);
    case 'lock':
      return firstOf(r, [
        ['loginctl', ['lock-session']],
        ['xdg-screensaver', ['lock']],
      ]);
  }
}

/* ---------- macOS ---------- */

/** AppleScript for the player that is running: Spotify, else Music. */
const playerScript = (command: string) =>
  `if application "Spotify" is running then
  tell application "Spotify" to ${command}
else if application "Music" is running then
  tell application "Music" to ${command}
else
  error "no media player"
end if`;

const osa = (r: Runner, script: string) => firstOf(r, [['osascript', ['-e', script]]]);

/** Where the microphone's volume is kept while it is muted, to give it back. */
const MIC_FILE = 'mic-volume.json';

async function macMic(r: Runner, dataDir: string | undefined): Promise<Outcome> {
  let now: Ran;
  try {
    now = await r.run('osascript', ['-e', 'input volume of (get volume settings)']);
  } catch (e) {
    return isMissing(e) ? { ok: false, why: 'missing', detail: 'osascript' } : { ok: false, why: 'failed', detail: firstLine(String(e)) };
  }
  const level = Number(now.stdout.trim());
  const file = dataDir ? join(dataDir, MIC_FILE) : undefined;
  if (level > 0) {
    if (file) writeFileSync(file, JSON.stringify({ level }));
    return osa(r, 'set volume input volume 0');
  }
  let back = 75;
  try {
    if (file) back = Math.max(1, Math.min(100, Number((JSON.parse(readFileSync(file, 'utf8')) as { level?: number }).level) || 75));
  } catch {
    // Never muted from here: a sensible level.
  }
  return osa(r, `set volume input volume ${back}`);
}

async function mac(r: Runner, action: ActionId, target: string, dataDir: string | undefined): Promise<Outcome> {
  switch (action) {
    case 'open':
      return started(r, 'open', isAppName(target) ? ['-a', target] : [target]);
    case 'run':
      return started(r, '/bin/sh', ['-c', target]);
    case 'play-pause':
      return osa(r, playerScript('playpause'));
    case 'previous':
      return osa(r, playerScript('previous track'));
    case 'next':
      return osa(r, playerScript('next track'));
    case 'volume-down':
    case 'volume-up':
      return osa(r, `set volume output volume ((output volume of (get volume settings)) ${action === 'volume-up' ? '+' : '-'} 6)`);
    case 'mute':
      return osa(r, 'set volume output muted (not (output muted of (get volume settings)))');
    case 'mic-mute':
      return macMic(r, dataDir);
    case 'lock':
      // Locks when the Mac asks for the password as the display sleeps (System Settings → Lock Screen).
      return firstOf(r, [['pmset', ['displaysleepnow']]]);
  }
}

/* ---------- Windows ---------- */

/** Virtual-key codes of the media keys (WinUser.h). */
const VK: Partial<Record<ActionId, number>> = {
  'play-pause': 0xb3,
  next: 0xb0,
  previous: 0xb1,
  mute: 0xad,
  'volume-down': 0xae,
  'volume-up': 0xaf,
};

/** PowerShell that presses and releases one key, as the keyboard's media keys do. */
export const keyScript = (vk: number) =>
  `$s='[DllImport("user32.dll")] public static extern void keybd_event(byte v, byte s, uint f, System.UIntPtr e);';` +
  `Add-Type -MemberDefinition $s -Name K -Namespace KioskoShortcuts;` +
  `[KioskoShortcuts.K]::keybd_event(${vk},0,0,[UIntPtr]::Zero);[KioskoShortcuts.K]::keybd_event(${vk},0,2,[UIntPtr]::Zero)`;

async function windows(r: Runner, action: ActionId, target: string): Promise<Outcome> {
  switch (action) {
    case 'open':
      // `start` finds apps on the PATH and in App Paths, files by their type, URLs in the browser.
      if (target.includes('"')) return { ok: false, why: 'failed', detail: 'no " in the target' };
      return started(r, 'cmd.exe', ['/d', '/s', '/c', `"start "" "${target}""`], { verbatim: true });
    case 'run':
      return started(r, 'cmd.exe', ['/d', '/s', '/c', `"${target}"`], { verbatim: true });
    case 'lock':
      return firstOf(r, [['rundll32.exe', ['user32.dll,LockWorkStation']]]);
    case 'mic-mute':
      return { ok: false, why: 'unavailable' };
    default:
      return firstOf(r, [['powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', keyScript(VK[action]!)]]]);
  }
}

/** Does `action` (with `target` for open and run) on `platform`. */
export async function runAction(action: ActionId, target: string, o: { platform: string; runner: Runner; dataDir?: string }): Promise<Outcome> {
  if (!available(action, o.platform)) return { ok: false, why: 'unavailable' };
  const t = target.trim();
  if (NEEDS_TARGET.has(action) && !t) return { ok: false, why: 'empty' };
  if (o.platform === 'linux') return linux(o.runner, action, t);
  if (o.platform === 'darwin') return mac(o.runner, action, t, o.dataDir);
  return windows(o.runner, action, t);
}

/** The programs the plugin may run, for its permissions and README. */
export const PROGRAMS = ['xdg-open', 'gio', 'gtk-launch', 'sh', 'playerctl', 'gdbus', 'wpctl', 'pactl', 'loginctl', 'xdg-screensaver', 'open', 'osascript', 'pmset', 'cmd.exe', 'rundll32.exe', 'powershell.exe'];

/** Kills a program still running after this long: the helpers answer at once. */
const HELPER_TIMEOUT_MS = 4000;

/** The real runner. */
export const systemRunner: Runner = {
  run: (file, args, o) =>
    new Promise((resolve, reject) => {
      execFile(file, args, { timeout: HELPER_TIMEOUT_MS, windowsHide: true, windowsVerbatimArguments: o?.verbatim, encoding: 'utf8' }, (err, stdout, stderr) => {
        if (err && (err as NodeJS.ErrnoException).code === 'ENOENT') return reject(err);
        const code = err ? (typeof (err as { code?: unknown }).code === 'number' ? ((err as { code: number }).code) : 1) : 0;
        resolve({ code, stdout: String(stdout ?? ''), stderr: String(stderr ?? '') || (err && code ? err.message : '') });
      });
    }),
  start: (file, args, o) =>
    new Promise((resolve, reject) => {
      const child = spawn(file, args, { detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: o?.verbatim });
      child.once('error', reject);
      child.once('spawn', () => {
        child.unref();
        resolve();
      });
    }),
};
