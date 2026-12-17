import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import plugin from './index.ts';
import { PROGRAMS } from './actions.ts';
import { VERSION } from './version.ts';

const json = (file: string) => JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));

test('one version everywhere: package.json, the manifest and the plugin', () => {
  const pkg = json('package.json');
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  assert.equal(plugin.version, pkg.version);
  assert.equal(json('kiosko-manifest.json').version, pkg.version);
  assert.equal(VERSION, pkg.version);
  assert.equal(pkg.kiosko.id, plugin.id);
  assert.equal(pkg.kiosko.sdk, plugin.sdk);
  assert.deepEqual(pkg.kiosko.languages, plugin.languages);
  assert.deepEqual(pkg.kiosko.requires, plugin.requires);
});

test('it runs the system’s own helpers and what the user sets; no network; it needs taps', () => {
  assert.deepEqual(plugin.permissions, { exec: [...PROGRAMS, 'user'] });
  assert.deepEqual(plugin.requires, ['touch']);
  assert.deepEqual(plugin.languages, ['en', 'es', 'de', 'zh-Hant', 'zh-Hans']);
});

test('its buttons act on the computer: only where the screen lets taps act (tapActs), and what to run is marked as such', () => {
  for (const w of plugin.widgets ?? []) {
    assert.equal(w.tapActs, true, w.id);
    assert.ok(w.tap, w.id);
  }
  const schema = JSON.stringify(plugin.widgets![0]!.options);
  assert.match(schema, /"risk":"exec"/);
});

test('every text the person sees is in the five languages', () => {
  const langs = ['en', 'es', 'de', 'zh-Hans', 'zh-Hant'];
  const missing: string[] = [];
  const walk = (v: unknown, path: string) => {
    if (!v || typeof v !== 'object') return;
    const o = v as Record<string, unknown>;
    if ('en' in o && typeof o.en === 'string') {
      for (const l of langs) if (typeof o[l] !== 'string' || !(o[l] as string).trim()) missing.push(`${path}.${l}`);
      return;
    }
    for (const [k, x] of Object.entries(o)) if (typeof x !== 'function') walk(x, `${path}.${k}`);
  };
  walk(plugin, 'plugin');
  assert.deepEqual(missing, []);
});
