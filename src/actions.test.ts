import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ACTIONS, available, runAction, type Ran, type Runner } from './actions.ts';

/** A runner that records what would run; `installed` says which programs exist, `answer` what they answer. */
function fake(installed: string[] | 'all' = 'all', answer: (file: string, args: string[]) => Partial<Ran> = () => ({})) {
  const calls: { how: 'run' | 'start'; file: string; args: string[]; verbatim?: boolean }[] = [];
  const has = (f: string) => installed === 'all' || installed.includes(f);
  const missing = (f: string) => Object.assign(new Error(`spawn ${f} ENOENT`), { code: 'ENOENT' });
  const runner: Runner = {
    async run(file, args, o) {
      calls.push({ how: 'run', file, args, ...(o?.verbatim ? { verbatim: true } : {}) });
      if (!has(file)) throw missing(file);
      return { code: 0, stdout: '', stderr: '', ...answer(file, args) };
    },
    async start(file, args, o) {
      calls.push({ how: 'start', file, args, ...(o?.verbatim ? { verbatim: true } : {}) });
      if (!has(file)) throw missing(file);
    },
  };
  return { runner, calls };
}

test('every action exists on the three systems, except muting the microphone on Windows', () => {
  for (const a of ACTIONS) {
    assert.ok(available(a, 'linux'), a);
    assert.ok(available(a, 'darwin'), a);
    assert.equal(available(a, 'win32'), a !== 'mic-mute', a);
    assert.equal(available(a, 'freebsd'), false, a);
  }
});

test('open and run need something to open or run; nothing runs without it', async () => {
  for (const platform of ['linux', 'darwin', 'win32']) {
    const { runner, calls } = fake();
    assert.deepEqual(await runAction('open', '  ', { platform, runner }), { ok: false, why: 'empty' });
    assert.deepEqual(await runAction('run', '', { platform, runner }), { ok: false, why: 'empty' });
    assert.deepEqual(calls, []);
  }
});

test('Linux: open with xdg-open (else gio), run with sh, detached', async () => {
  let f = fake();
  assert.deepEqual(await runAction('open', 'https://example.org', { platform: 'linux', runner: f.runner }), { ok: true });
  assert.deepEqual(f.calls, [{ how: 'start', file: 'xdg-open', args: ['https://example.org'] }]);
  f = fake(['gio']);
  assert.deepEqual(await runAction('open', '/home/me/notes.txt', { platform: 'linux', runner: f.runner }), { ok: true });
  assert.deepEqual(f.calls.map((c) => [c.file, c.args]), [['xdg-open', ['/home/me/notes.txt']], ['gio', ['open', '/home/me/notes.txt']]]);
  f = fake();
  assert.deepEqual(await runAction('run', 'notify-send hi', { platform: 'linux', runner: f.runner }), { ok: true });
  assert.deepEqual(f.calls, [{ how: 'start', file: '/bin/sh', args: ['-c', 'notify-send hi'] }]);
});

test('Linux: a bare name is an app: its desktop entry, else the program of that name', async () => {
  let f = fake();
  assert.deepEqual(await runAction('open', 'org.gnome.Calculator', { platform: 'linux', runner: f.runner }), { ok: true });
  assert.deepEqual(f.calls, [{ how: 'run', file: 'gtk-launch', args: ['org.gnome.Calculator'] }]);
  f = fake('all', (file) => (file === 'gtk-launch' ? { code: 2, stderr: 'no such desktop file' } : {}));
  assert.deepEqual(await runAction('open', 'firefox', { platform: 'linux', runner: f.runner }), { ok: true });
  assert.deepEqual(f.calls.at(-1), { how: 'start', file: 'firefox', args: [] });
  f = fake(['gtk-launch'], () => ({ code: 2 }));
  assert.deepEqual(await runAction('open', 'nonesuch', { platform: 'linux', runner: f.runner }), { ok: false, why: 'failed', detail: 'no app "nonesuch"' });
});

test('Linux: the music with playerctl, or straight over D-Bus (MPRIS) without it', async () => {
  let f = fake();
  assert.deepEqual(await runAction('play-pause', '', { platform: 'linux', runner: f.runner }), { ok: true });
  assert.deepEqual(f.calls.map((c) => [c.file, ...c.args]), [['playerctl', 'play-pause']]);
  const list = "(['org.freedesktop.DBus', ':1.4', 'org.mpris.MediaPlayer2.spotify', 'org.mpris.MediaPlayer2.firefox.instance_1_23'],)";
  f = fake(['gdbus'], (_file, args) => (args.some((a) => a.endsWith('.ListNames')) ? { stdout: list } : {}));
  assert.deepEqual(await runAction('next', '', { platform: 'linux', runner: f.runner }), { ok: true });
  const last = f.calls.at(-1)!;
  assert.equal(last.file, 'gdbus');
  assert.ok(last.args.includes('org.mpris.MediaPlayer2.spotify'), last.args.join(' '));
  assert.ok(last.args.includes('org.mpris.MediaPlayer2.Player.Next'), last.args.join(' '));
  // Two players: the one playing gets it, not the first.
  f = fake(['gdbus'], (_file, args) =>
    args.some((a) => a.endsWith('.ListNames')) ? { stdout: list } : args.includes('PlaybackStatus') ? { stdout: args.includes('org.mpris.MediaPlayer2.spotify') ? "(<'Stopped'>,)" : "(<'Playing'>,)" } : {},
  );
  assert.deepEqual(await runAction('play-pause', '', { platform: 'linux', runner: f.runner }), { ok: true });
  assert.ok(f.calls.at(-1)!.args.includes('org.mpris.MediaPlayer2.firefox.instance_1_23'), f.calls.at(-1)!.args.join(' '));
});

test('Linux: no player and nothing to talk to it: says what it needs', async () => {
  const f = fake([]);
  const out = await runAction('previous', '', { platform: 'linux', runner: f.runner });
  assert.equal(out.ok, false);
  assert.equal(!out.ok && out.why, 'missing');
  assert.match(!out.ok ? out.detail ?? '' : '', /playerctl/);
});

test('Linux: volume and mute with wpctl, else pactl; capped at 100 %', async () => {
  let f = fake();
  await runAction('volume-up', '', { platform: 'linux', runner: f.runner });
  assert.deepEqual(f.calls.map((c) => [c.file, ...c.args]), [['wpctl', 'set-volume', '-l', '1.0', '@DEFAULT_AUDIO_SINK@', '5%+']]);
  f = fake(['pactl']);
  assert.deepEqual(await runAction('mic-mute', '', { platform: 'linux', runner: f.runner }), { ok: true });
  assert.deepEqual(f.calls.at(-1)!.args, ['set-source-mute', '@DEFAULT_SOURCE@', 'toggle']);
});

test('Linux: a program that says no: the first line it wrote', async () => {
  const f = fake('all', () => ({ code: 1, stderr: 'Could not lock\nmore' }));
  assert.deepEqual(await runAction('lock', '', { platform: 'linux', runner: f.runner }), { ok: false, why: 'failed', detail: 'Could not lock' });
});

test('macOS: open, osascript for the music and the volume, pmset to lock', async () => {
  const f = fake();
  await runAction('open', 'Calculator', { platform: 'darwin', runner: f.runner });
  await runAction('lock', '', { platform: 'darwin', runner: f.runner });
  await runAction('volume-down', '', { platform: 'darwin', runner: f.runner });
  await runAction('play-pause', '', { platform: 'darwin', runner: f.runner });
  assert.deepEqual(f.calls.map((c) => c.file), ['open', 'pmset', 'osascript', 'osascript']);
  assert.deepEqual(f.calls[0]!.args, ['-a', 'Calculator'], 'a bare name is an app');
  assert.deepEqual(f.calls[1]!.args, ['displaysleepnow']);
});

test('macOS: muting the microphone keeps its volume and gives it back', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'shortcuts-test-'));
  try {
    let level = 60;
    const f = fake('all', (_file, args) => {
      const script = args.join(' ');
      if (/input volume of \(get volume settings\)/.test(script)) return { stdout: `${level}\n` };
      const m = /set volume input volume (\d+)/.exec(script);
      if (m) level = Number(m[1]);
      return {};
    });
    assert.deepEqual(await runAction('mic-mute', '', { platform: 'darwin', runner: f.runner, dataDir: dir }), { ok: true });
    assert.equal(level, 0);
    assert.match(readFileSync(join(dir, 'mic-volume.json'), 'utf8'), /60/);
    assert.deepEqual(await runAction('mic-mute', '', { platform: 'darwin', runner: f.runner, dataDir: dir }), { ok: true });
    assert.equal(level, 60);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Windows: start through cmd, verbatim and quoted; a quote in the target is refused', async () => {
  const f = fake();
  assert.deepEqual(await runAction('open', 'C:\\Users\\me\\My notes.txt', { platform: 'win32', runner: f.runner }), { ok: true });
  assert.deepEqual(f.calls[0], { how: 'start', file: 'cmd.exe', args: ['/d', '/s', '/c', '"start "" "C:\\Users\\me\\My notes.txt""'], verbatim: true });
  const out = await runAction('open', 'a" & calc & "', { platform: 'win32', runner: f.runner });
  assert.equal(out.ok, false);
  assert.equal(f.calls.length, 1, 'nothing more ran');
  await runAction('lock', '', { platform: 'win32', runner: f.runner });
  assert.deepEqual([f.calls[1]!.file, ...f.calls[1]!.args], ['rundll32.exe', 'user32.dll,LockWorkStation']);
});

test('Windows: the media and volume keys through PowerShell; the microphone is not on this system', async () => {
  const f = fake();
  assert.deepEqual(await runAction('mute', '', { platform: 'win32', runner: f.runner }), { ok: true });
  assert.equal(f.calls[0]!.file, 'powershell.exe');
  assert.match(f.calls[0]!.args.at(-1)!, /0xAD|173/);
  assert.deepEqual(await runAction('mic-mute', '', { platform: 'win32', runner: f.runner }), { ok: false, why: 'unavailable' });
  assert.equal(f.calls.length, 1);
});
