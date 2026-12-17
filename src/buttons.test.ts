import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderWidget, tapWidget } from '@kiosko/sdk/testing';
import type { Ran, Runner } from './actions.ts';
import { gridOf, makeButtons, said, usable } from './buttons.ts';

function recorder(answer: Partial<Ran> = {}) {
  const calls: string[] = [];
  const runner: Runner = {
    async run(file, args) {
      calls.push([file, ...args].join(' '));
      return { code: 0, stdout: '', stderr: '', ...answer };
    },
    async start(file, args) {
      calls.push([file, ...args].join(' '));
    },
  };
  return { runner, calls };
}

const size = { w: 480, h: 240 };

test('the grid: as square as it gets, or the columns asked for; gaps between', () => {
  const box = { x: 0, y: 0, w: 480, h: 240 };
  const eight = gridOf(box, 8, 0);
  assert.equal(eight.length, 8);
  assert.equal(new Set(eight.map((c) => c.y)).size, 2, 'two rows of four');
  assert.ok(eight[1]!.x > eight[0]!.x + eight[0]!.w, 'a gap');
  const one = gridOf(box, 6, 1);
  assert.equal(new Set(one.map((c) => c.x)).size, 1, 'one column');
  assert.deepEqual(gridOf(box, 0, 0), []);
  for (const c of gridOf(box, 7, 3)) assert.ok(c.x + c.w <= 480.01 && c.y + c.h <= 240.01, 'inside the box');
});

test('a tap runs the button under the finger and says it worked; a gap passes the tap on', async () => {
  const { runner, calls } = recorder();
  const w = makeButtons({ runner, platform: 'linux' });
  // The default eight: previous, play/pause, next, mute / quieter, louder, mic, lock.
  assert.deepEqual(await tapWidget(w, { fx: 0.375, fy: 0.25 }, { size, demo: false }), { view: { i: 1, ok: true } });
  assert.deepEqual(calls, ['playerctl play-pause']);
  assert.deepEqual(await tapWidget(w, { fx: 0.9, fy: 0.75 }, { size, demo: false }), { view: { i: 7, ok: true } });
  assert.equal(calls.at(-1), 'loginctl lock-session');
  assert.deepEqual(await tapWidget(w, { fx: 0.25, fy: 0.5 }, { size, demo: false }), { pass: true }, 'between the rows');
});

test('a button with nothing to open says so, and nothing runs', async () => {
  const { runner, calls } = recorder();
  const w = makeButtons({ runner, platform: 'linux' });
  const options = { buttons: [{ action: 'open', target: '' }] };
  assert.deepEqual(await tapWidget(w, { fx: 0.5, fy: 0.5 }, { size, options, demo: false }), { view: { i: 0, ok: false, why: 'empty' } });
  assert.deepEqual(calls, []);
});

test('what failed is said on the button: the program that is missing, or its first words', async () => {
  const w = makeButtons({ runner: recorder({ code: 1, stderr: 'No players found' }).runner, platform: 'linux' });
  const r = await tapWidget(w, { fx: 0.5, fy: 0.5 }, { size, options: { buttons: [{ action: 'next' }] }, demo: false });
  assert.deepEqual(r, { view: { i: 0, ok: false, why: 'failed', detail: 'No players found' } });
  const t = (l: unknown) => (typeof l === 'string' ? l : (l as { en: string }).en);
  assert.equal(said({ i: 0, ok: false, why: 'missing', detail: 'playerctl, gdbus' }, t), 'Needs playerctl');
  assert.equal(said({ i: 0, ok: true }, t), 'Done');
  assert.equal(said({ i: 0, ok: false, why: 'unavailable' }, t), 'Not on this system');
});

test('it paints each button with its word, and the answer on the tapped one', () => {
  const w = makeButtons({ runner: recorder().runner, platform: 'linux' });
  const plain = renderWidget(w, { size, demo: false });
  assert.equal(plain.error, undefined);
  assert.deepEqual(plain.texts, ['Previous', 'Play', 'Next', 'Mute', 'Quieter', 'Louder', 'Mic', 'Lock']);
  assert.equal(plain.outside, 0);
  const after = renderWidget(w, { size, demo: false, view: { i: 2, ok: true } });
  assert.equal(after.texts[2], 'Done');
  const own = renderWidget(w, { size, demo: false, locale: 'es', options: { buttons: [{ action: 'open', target: 'firefox', label: 'Navegador', icon: 'globe' }, { action: 'lock' }] } });
  assert.deepEqual(own.texts, ['Navegador', 'Bloquear']);
  const bare = renderWidget(w, { size, demo: false, options: { labels: false } });
  assert.deepEqual(bare.texts, [], 'icons only');
});

test('what can’t act here is told apart: no target, or not on this system', () => {
  assert.equal(usable({ label: '', action: 'open', target: '', icon: 'auto' }, 'linux'), false);
  assert.equal(usable({ label: '', action: 'open', target: 'firefox', icon: 'auto' }, 'linux'), true);
  assert.equal(usable({ label: '', action: 'mic-mute', target: '', icon: 'auto' }, 'win32'), false);
  assert.equal(usable({ label: '', action: 'mic-mute', target: '', icon: 'auto' }, 'darwin'), true);
});
