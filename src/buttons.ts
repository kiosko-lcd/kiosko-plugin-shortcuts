/**
 * The buttons: a grid of them, each an action on this computer (open an
 * app, a file or a web page; run a command; the media keys; the volume;
 * mute the microphone; lock the screen). A tap runs it, on screens whose
 * taps may act (Screens → Touch → Everything); the button then says, for a
 * moment, whether it worked.
 */
import { defineWidget, t, type Box, type Graphics, type Localized, type RenderContext } from '@kiosko/sdk';
import { ACTIONS, available, NEEDS_TARGET, runAction, systemRunner, type ActionId, type Outcome, type Runner } from './actions.ts';
import { ICON_PATHS, type IconName } from './icon-paths.ts';
import { drawIcon } from './icons.ts';
import { fill, L } from './i18n.ts';

/** Each action's name and the icon it gets when the button doesn't choose one. */
export const ACTION_INFO: Record<ActionId, { label: Localized; icon: IconName }> = {
  open: { label: L('Open an app, file or web page', 'Abrir una app, un archivo o una web', 'App, Datei oder Webseite öffnen', '打开应用、文件或网页', '開啟應用程式、檔案或網頁'), icon: 'external-link' },
  run: { label: L('Run a command', 'Ejecutar una orden', 'Befehl ausführen', '运行命令', '執行指令'), icon: 'square-terminal' },
  'play-pause': { label: L('Play / pause', 'Reproducir / pausa', 'Wiedergabe / Pause', '播放 / 暂停', '播放 / 暫停'), icon: 'play' },
  previous: { label: L('Previous track', 'Pista anterior', 'Vorheriger Titel', '上一首', '上一首'), icon: 'skip-back' },
  next: { label: L('Next track', 'Pista siguiente', 'Nächster Titel', '下一首', '下一首'), icon: 'skip-forward' },
  'volume-down': { label: L('Volume down', 'Bajar el volumen', 'Leiser', '降低音量', '降低音量'), icon: 'volume-1' },
  'volume-up': { label: L('Volume up', 'Subir el volumen', 'Lauter', '提高音量', '提高音量'), icon: 'volume-2' },
  mute: { label: L('Mute the sound', 'Silenciar el sonido', 'Ton stumm', '静音', '靜音'), icon: 'volume-x' },
  'mic-mute': { label: L('Mute the microphone', 'Silenciar el micrófono', 'Mikrofon stumm', '麦克风静音', '麥克風靜音'), icon: 'mic-off' },
  lock: { label: L('Lock the computer', 'Bloquear el ordenador', 'Computer sperren', '锁定电脑', '鎖定電腦'), icon: 'lock' },
};

/** The short word on the button when it has no label of its own. */
const SHORT: Record<ActionId, Localized> = {
  open: L('Open', 'Abrir', 'Öffnen', '打开', '開啟'),
  run: L('Run', 'Ejecutar', 'Ausführen', '运行', '執行'),
  'play-pause': L('Play', 'Reproducir', 'Wiedergabe', '播放', '播放'),
  previous: L('Previous', 'Anterior', 'Zurück', '上一首', '上一首'),
  next: L('Next', 'Siguiente', 'Weiter', '下一首', '下一首'),
  'volume-down': L('Quieter', 'Más bajo', 'Leiser', '小声', '小聲'),
  'volume-up': L('Louder', 'Más alto', 'Lauter', '大声', '大聲'),
  mute: L('Mute', 'Silencio', 'Stumm', '静音', '靜音'),
  'mic-mute': L('Mic', 'Micro', 'Mikro', '麦克风', '麥克風'),
  lock: L('Lock', 'Bloquear', 'Sperren', '锁定', '鎖定'),
};

/** What the button says for a moment after a tap. */
const SAID = {
  done: L('Done', 'Hecho', 'Erledigt', '完成', '完成'),
  needs: L('Needs {what}', 'Necesita {what}', 'Braucht {what}', '需要 {what}', '需要 {what}'),
  unavailable: L('Not on this system', 'No en este sistema', 'Nicht auf diesem System', '此系统不支持', '此系統不支援'),
  empty: L('Nothing set to do', 'Nada que hacer', 'Nichts eingestellt', '未设置操作', '未設定動作'),
  failed: L('Didn’t work', 'No ha funcionado', 'Hat nicht geklappt', '没有成功', '沒有成功'),
};

export interface Button {
  label: string;
  action: ActionId;
  target: string;
  icon: 'auto' | IconName;
}

export interface Options {
  buttons: Button[];
  columns: number;
  labels: boolean;
}

/** What the tile shows for a moment after a tap: which button, and how it went. */
export interface View {
  i: number;
  ok: boolean;
  why?: Exclude<Outcome, { ok: true }>['why'];
  detail?: string;
}

const DEFAULT_BUTTONS: Button[] = (['previous', 'play-pause', 'next', 'mute', 'volume-down', 'volume-up', 'mic-mute', 'lock'] as const).map((action) => ({ label: '', action, target: '', icon: 'auto' }));

const DEMO_BUTTONS: Button[] = [
  { label: 'Browser', action: 'open', target: 'https://kioskolcd.dev', icon: 'globe' },
  { label: 'Terminal', action: 'run', target: 'x-terminal-emulator', icon: 'terminal' },
  { label: 'Mail', action: 'open', target: 'thunderbird', icon: 'mail' },
  { label: '', action: 'mic-mute', target: '', icon: 'auto' },
  { label: '', action: 'previous', target: '', icon: 'auto' },
  { label: '', action: 'play-pause', target: '', icon: 'auto' },
  { label: '', action: 'next', target: '', icon: 'auto' },
  { label: '', action: 'lock', target: '', icon: 'auto' },
];

const ICONS = ['auto', ...(Object.keys(ICON_PATHS) as IconName[])] as const;

export const options = t.object({
  buttons: t.list(
    t.object({
      action: t.enum(ACTIONS, {
        default: 'open',
        label: L('Does', 'Hace', 'Macht', '操作', '動作'),
        labels: Object.fromEntries(ACTIONS.map((a) => [a, ACTION_INFO[a].label])) as Record<ActionId, Localized>,
      }),
      target: t.string({
        risk: 'exec',
        label: L('What to open or run', 'Qué abrir o ejecutar', 'Was öffnen oder ausführen', '要打开或运行的内容', '要開啟或執行的內容'),
        help: L(
          'For "Open": an app (firefox, Calculator), a file or folder, or a web address. For "Run": a command line, run on this computer as you. Other actions don’t use it.',
          'Para «Abrir»: una app (firefox, Calculadora), un archivo o carpeta, o una dirección web. Para «Ejecutar»: una línea de órdenes, que se ejecuta en este ordenador como tú. Las demás acciones no lo usan.',
          'Für „Öffnen“: eine App (firefox, Rechner), eine Datei oder ein Ordner oder eine Webadresse. Für „Ausführen“: eine Befehlszeile, auf diesem Computer als du ausgeführt. Andere Aktionen nutzen es nicht.',
          '“打开”：应用（firefox、计算器）、文件或文件夹，或网址。“运行”：一行命令，以你的身份在这台电脑上运行。其他操作不使用此项。',
          '「開啟」：應用程式（firefox、小算盤）、檔案或資料夾，或網址。「執行」：一行指令，以你的身分在這台電腦上執行。其他動作不使用此項。',
        ),
        maxLength: 500,
      }),
      label: t.string({
        label: L('Label', 'Etiqueta', 'Beschriftung', '标签', '標籤'),
        help: L('Empty: a short word for the action.', 'Vacía: una palabra corta para la acción.', 'Leer: ein kurzes Wort für die Aktion.', '留空：使用操作的简短名称。', '留空：使用動作的簡短名稱。'),
        maxLength: 30,
      }),
      icon: t.enum(ICONS, { default: 'auto', label: L('Icon', 'Icono', 'Symbol', '图标', '圖示') }),
    }),
    {
      default: DEFAULT_BUTTONS,
      max: 24,
      label: L('Buttons', 'Botones', 'Tasten', '按钮', '按鈕'),
    },
  ),
  columns: t.integer({
    default: 0,
    min: 0,
    max: 8,
    label: L('Columns', 'Columnas', 'Spalten', '列数', '欄數'),
    help: L('0: as many as make the buttons squarest.', '0: las que dejen los botones más cuadrados.', '0: so viele, dass die Tasten am quadratischsten werden.', '0：让按钮最接近正方形的列数。', '0：讓按鈕最接近正方形的欄數。'),
  }),
  labels: t.boolean({ default: true, label: L('Words under the icons', 'Palabras bajo los iconos', 'Wörter unter den Symbolen', '图标下显示文字', '圖示下顯示文字') }),
});

/** The buttons in a grid inside `box`: as many columns as asked, or those that make them squarest. */
export function gridOf(box: Box, n: number, columns: number): Box[] {
  if (n <= 0) return [];
  const gap = Math.max(4, Math.round(Math.min(box.w, box.h) * 0.03));
  const cellFor = (cols: number) => {
    const rows = Math.ceil(n / cols);
    return { cols, rows, w: Math.floor((box.w - gap * (cols - 1)) / cols), h: Math.floor((box.h - gap * (rows - 1)) / rows) };
  };
  let best = cellFor(Math.max(1, Math.min(n, columns || 1)));
  if (!columns) {
    for (let cols = 1; cols <= n; cols++) {
      const c = cellFor(cols);
      // The biggest square that fits a cell; ties go to fewer rows.
      if (Math.min(c.w, c.h) > Math.min(best.w, best.h) + 0.5) best = c;
    }
  }
  const out: Box[] = [];
  for (let i = 0; i < n; i++) {
    const col = i % best.cols;
    const row = Math.floor(i / best.cols);
    // Whole pixels, so no edge is smeared over two.
    out.push({ x: Math.round(box.x) + col * (best.w + gap), y: Math.round(box.y) + row * (best.h + gap), w: best.w, h: best.h });
  }
  return out;
}

const inside = (b: Box, x: number, y: number) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;

/** Whether a button can do anything here: its action exists on this system and has what it needs. */
export const usable = (b: Button, platform: string) => available(b.action, platform) && (!NEEDS_TARGET.has(b.action) || b.target.trim() !== '');

/** The buttons of the options, each with a known action (an unknown one is left out). */
export const buttonsOf = (o: Partial<Options>): Button[] =>
  (Array.isArray(o.buttons) ? o.buttons : DEFAULT_BUTTONS).filter((b): b is Button => !!b && (ACTIONS as readonly string[]).includes(b.action)).map((b) => ({ label: b.label ?? '', action: b.action, target: b.target ?? '', icon: b.icon ?? 'auto' }));

/** What a button says for a moment after it was tapped. */
export function said(v: View, t: (l: Localized) => string): string {
  if (v.ok) return t(SAID.done);
  if (v.why === 'missing') return fill(t(SAID.needs), { what: v.detail?.split(',')[0]?.trim() ?? '' });
  if (v.why === 'unavailable') return t(SAID.unavailable);
  if (v.why === 'empty') return t(SAID.empty);
  return v.detail || t(SAID.failed);
}

function drawButton(g: Graphics, ctx: RenderContext<Options, unknown>, b: Button, cell: Box, platform: string, v: View | undefined): void {
  const { kit, theme } = ctx;
  const c = theme.colors;
  const can = usable(b, platform);
  const r = Math.min(theme.radius ?? 8, cell.w / 4, cell.h / 4);
  g.save();
  g.beginPath();
  // Inset by the border, so it stays inside the box.
  g.roundRect(cell.x + 1, cell.y + 1, cell.w - 2, cell.h - 2, r);
  g.fillStyle = c.surface;
  g.fill();
  if (v) {
    g.globalAlpha = 0.22;
    g.fillStyle = v.ok ? c.ok : c.alert;
    g.fill();
    g.globalAlpha = 1;
  }
  g.lineWidth = v ? 2 : 1;
  g.strokeStyle = v ? (v.ok ? c.ok : c.alert) : c.surfaceEdge;
  g.stroke();
  g.restore();

  const ink = !can ? c.inkFaint : v ? (v.ok ? c.ok : c.alert) : c.ink;
  const text = v ? said(v, ctx.t) : b.label.trim() || ctx.t(SHORT[b.action]);
  const withText = ctx.options.labels !== false || !!v;
  const textSize = Math.round(Math.max(9, Math.min(28, cell.h * 0.15, cell.w * 0.16)));
  const room = cell.w - 8;
  const base = { size: textSize, family: theme.fonts.sans, color: v ? ink : can ? c.inkDim : c.inkFaint };
  // A label shrinks a little before it is cut; an answer takes two lines if it must.
  const font = withText ? { ...base, size: kit.fitSize(g, text, room, base, Math.max(8, Math.round(textSize * 0.75))) } : base;
  const lines = !withText ? [] : v && kit.measureTracked(g, text, font) > room ? kit.wrapLines(g, text, room, 2, font) : [kit.truncate(g, text, room, font)];
  const textH = lines.length ? font.size * (0.5 + 1.2 * lines.length) : 0;
  const iconSize = Math.round(Math.max(10, Math.min(cell.w * 0.5, (cell.h - textH - 6) * 0.72)));
  const block = iconSize + textH;
  const top = cell.y + (cell.h - block) / 2;
  const icon = b.icon === 'auto' || !(b.icon in ICON_PATHS) ? ACTION_INFO[b.action].icon : b.icon;
  drawIcon(g, v ? (v.ok ? 'circle-check' : 'circle-x') : icon, cell.x + (cell.w - iconSize) / 2, top, iconSize, ink);
  lines.forEach((line, k) => {
    kit.drawTracked(g, line, cell.x + (cell.w - kit.measureTracked(g, line, font)) / 2, top + iconSize + font.size * (1.25 + 1.2 * k), font);
  });
}

/** Builds the widget with a runner and platform of its own (tests); Kiosko uses the system's. */
export function makeButtons(env: { runner: Runner; platform: string } = { runner: systemRunner, platform: process.platform }) {
  return defineWidget({
    id: 'buttons',
    name: L('Shortcuts', 'Atajos', 'Kurzbefehle', '快捷按钮', '快捷按鈕'),
    description: L(
      'Buttons that act on this computer with a tap: open an app, a file or a web page, run a command, play and pause the music, change the volume, mute the microphone, lock the screen. Taps act only on screens set to Screens → Touch → Everything.',
      'Botones que actúan en este ordenador con un toque: abrir una app, un archivo o una web, ejecutar una orden, reproducir y pausar la música, cambiar el volumen, silenciar el micrófono, bloquear la pantalla. Los toques solo actúan en pantallas con Pantallas → Tacto → Todo.',
      'Tasten, die mit einem Tippen auf diesem Computer handeln: eine App, Datei oder Webseite öffnen, einen Befehl ausführen, Musik abspielen und pausieren, die Lautstärke ändern, das Mikrofon stummschalten, den Bildschirm sperren. Tippen wirkt nur auf Bildschirmen mit Bildschirme → Touch → Alles.',
      '轻触即可在这台电脑上执行操作的按钮：打开应用、文件或网页，运行命令，播放和暂停音乐，调节音量，麦克风静音，锁定屏幕。只有设为“屏幕 → 触控 → 全部”的屏幕上，轻触才会执行操作。',
      '輕觸即可在這台電腦上執行動作的按鈕：開啟應用程式、檔案或網頁，執行指令，播放和暫停音樂，調整音量，麥克風靜音，鎖定螢幕。只有設為「螢幕 → 觸控 → 全部」的螢幕上，輕觸才會執行動作。',
    ),
    icon: 'keyboard',
    category: 'productivity',
    tags: ['shortcuts', 'buttons', 'launcher', 'media', 'volume', 'microphone', 'lock', 'touch', 'macro'],
    size: { min: { w: 120, h: 80 }, preferred: { w: 480, h: 240 } },
    options,
    redraw: 'never',
    // The gallery's sample: a desk's worth, the apps on top and the media keys under them.
    demo: () => ({ options: { buttons: DEMO_BUTTONS } }),
    viewMs: 2_500,
    // Acts on the computer: only where the screen's owner lets taps act (Touch → Everything, `touch.mode: "all"`).
    tapActs: true,
    async tap(ctx) {
      const buttons = buttonsOf(ctx.options);
      const cells = gridOf(ctx.box, buttons.length, ctx.options.columns ?? 0);
      const i = cells.findIndex((c) => inside(c, ctx.event.x, ctx.event.y));
      if (i < 0) return { pass: true };
      const b = buttons[i]!;
      const out = await runAction(b.action, b.target, { platform: env.platform, runner: env.runner, dataDir: ctx.dataDir });
      const view: View = out.ok ? { i, ok: true } : { i, ok: false, why: out.why, ...(out.detail ? { detail: out.detail.slice(0, 80) } : {}) };
      if (!out.ok) ctx.log(`${b.action}: ${out.why}${out.detail ? ` (${out.detail})` : ''}`);
      return { view };
    },
    render(g, ctx) {
      const buttons = buttonsOf(ctx.options);
      const cells = gridOf(ctx.box, buttons.length, ctx.options.columns ?? 0);
      const v = ctx.view && typeof ctx.view === 'object' ? (ctx.view as View) : undefined;
      buttons.forEach((b, i) => drawButton(g, ctx, b, cells[i]!, env.platform, v?.i === i ? v : undefined));
    },
  });
}

export const buttons = makeButtons();
