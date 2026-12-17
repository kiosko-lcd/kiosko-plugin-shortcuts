/**
 * The pictures of the README and the store (docs/*.png), painted by Kiosko's
 * own compositor: the gallery's sample on a touch screen, a phone held
 * upright with buttons of its own, the answer to a tap (done, and a program
 * missing), and a small tile.
 *
 *   node --conditions=source scripts/screenshots.ts [folder]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { Registry, composePage, normalize, type Page } from '@kiosko/core';
import { themeById } from '@kiosko/sdk';
import core from '@kiosko/plugin-core';
import plugin from '../src/index.ts';

const registry = new Registry();
registry.add(core);
registry.add(plugin);
const now = Date.parse('2026-12-17T11:47:00');
const out = new URL(process.argv[2] ? `file://${process.argv[2].replace(/\/?$/, '/')}` : '../docs/', import.meta.url);
mkdirSync(out, { recursive: true });

const phone = {
  columns: 2,
  buttons: [
    { action: 'open', target: 'https://kioskolcd.dev', label: 'Navegador', icon: 'globe' },
    { action: 'open', target: 'thunderbird', label: 'Correo', icon: 'mail' },
    { action: 'run', target: 'code ~/proyectos', label: 'Editor', icon: 'code' },
    { action: 'open', target: '~/Descargas', label: 'Descargas', icon: 'folder' },
    { action: 'previous' },
    { action: 'play-pause' },
    { action: 'volume-down' },
    { action: 'volume-up' },
    { action: 'mic-mute' },
    { action: 'lock' },
  ],
};

type Shot = { file: string; w: number; h: number; locale: string; theme: string; options?: Record<string, unknown>; touch?: boolean; view?: unknown; title?: boolean };
const shots: Shot[] = [
  { file: 'buttons.png', w: 480, h: 280, locale: 'en', theme: 'midnight', touch: true, title: true },
  { file: 'phone.png', w: 412, h: 860, locale: 'es', theme: 'graphite', touch: true, options: phone },
  { file: 'done.png', w: 480, h: 240, locale: 'en', theme: 'midnight', touch: true, view: { i: 5, ok: true } },
  { file: 'missing.png', w: 480, h: 240, locale: 'de', theme: 'paper', touch: true, view: { i: 5, ok: false, why: 'missing', detail: 'playerctl, gdbus' } },
  { file: 'small.png', w: 240, h: 120, locale: 'zh-Hans', theme: 'midnight' },
];
for (const s of shots) {
  const cfg = normalize({ locale: s.locale, theme: s.theme });
  const theme = themeById(s.theme);
  const page: Page = {
    id: 'p',
    name: 'p',
    grid: { cols: 1, rows: 1, gap: 0, padding: 0 },
    gravity: 'none',
    background: { color: theme.colors.bg },
    tiles: [{ id: 't', x: 0, y: 0, w: 1, h: 1, widgets: [{ id: 'w', type: 'shortcuts/buttons', options: s.options ?? {}, ...(s.title ? { title: 'Shortcuts' } : {}) }], rotateMs: 0, chrome: 'auto' }],
  };
  const r = composePage({
    cfg,
    screen: { width: s.w, height: s.h, pixelShift: { enabled: false, amplitude: 0, periodMs: 1 } },
    page,
    theme,
    registry,
    now,
    working: true,
    dataOf: () => undefined,
    sourcesOf: () => ({}),
    preview: true,
    demo: true,
    demoOptions: !s.options,
    noShift: true,
    ...(s.touch ? { touch: true } : {}),
    ...(s.view !== undefined ? { viewOf: () => s.view } : {}),
  });
  writeFileSync(new URL(s.file, out), r.canvas.toBuffer('image/png'));
  console.log(new URL(s.file, out).pathname);
}
