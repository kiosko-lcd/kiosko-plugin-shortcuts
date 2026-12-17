/**
 * Shortcuts: a grid of buttons that act on this computer with a tap. Open an
 * app, a file or a web page; run a command; play, pause and skip the music;
 * change the volume; mute the sound or the microphone; lock the screen. Each
 * action uses what the system already has (xdg-open, playerctl, wpctl or
 * pactl, loginctl on Linux; open, osascript and pmset on macOS; cmd, rundll32
 * and PowerShell on Windows). Taps act only on screens set to Touch →
 * Everything: the screen's owner decides which screens may act on the computer.
 */
import { definePlugin } from '@kiosko/sdk';
import { PROGRAMS } from './actions.ts';
import { buttons } from './buttons.ts';
import { L, LANGUAGES } from './i18n.ts';
import { VERSION } from './version.ts';

export { ACTIONS, runAction, type ActionId, type Outcome, type Runner } from './actions.ts';
export { buttons, makeButtons } from './buttons.ts';

export default definePlugin({
  id: 'shortcuts',
  name: L('Shortcuts', 'Atajos', 'Kurzbefehle', '快捷按钮', '快捷按鈕'),
  version: VERSION,
  description: L(
    'Buttons on the screen that act on this computer: open an app, a file or a web page, run a command, control the music and the volume, mute the microphone, lock the screen. An old phone or tablet becomes a button pad. Nothing on the network.',
    'Botones en la pantalla que actúan en este ordenador: abrir una app, un archivo o una web, ejecutar una orden, controlar la música y el volumen, silenciar el micrófono, bloquear la pantalla. Un móvil o una tableta vieja se convierte en una botonera. Nada por la red.',
    'Tasten auf dem Bildschirm, die auf diesem Computer handeln: eine App, Datei oder Webseite öffnen, einen Befehl ausführen, Musik und Lautstärke steuern, das Mikrofon stummschalten, den Bildschirm sperren. Ein altes Handy oder Tablet wird zum Tastenfeld. Nichts übers Netz.',
    '屏幕上的按钮，可在这台电脑上执行操作：打开应用、文件或网页，运行命令，控制音乐和音量，麦克风静音，锁定屏幕。旧手机或平板就能变成按键面板。不联网。',
    '螢幕上的按鈕，可在這台電腦上執行動作：開啟應用程式、檔案或網頁，執行指令，控制音樂和音量，麥克風靜音，鎖定螢幕。舊手機或平板就能變成按鍵面板。不連網。',
  ),
  author: 'Loksly',
  license: 'MIT',
  homepage: 'https://github.com/kiosko-lcd/kiosko-plugin-shortcuts#readme',
  repository: 'https://github.com/kiosko-lcd/kiosko-plugin-shortcuts',
  icon: 'keyboard',
  sdk: '^0.2.30',
  platforms: ['linux', 'darwin', 'win32'],
  languages: LANGUAGES,
  // Its buttons are tapped (Kiosko 0.2.24 or later); `tapActs` needs 0.2.30.
  requires: ['touch'],
  // The system's own helpers for each action, and the commands and apps the user sets on the buttons.
  permissions: { exec: [...PROGRAMS, 'user'] },
  resources: {
    memoryMb: 30,
    cpu: 'low',
    note: L(
      'Nothing runs until a button is tapped; then a small system program does the action and ends.',
      'Nada corre hasta que se toca un botón; entonces un pequeño programa del sistema hace la acción y termina.',
      'Nichts läuft, bis eine Taste angetippt wird; dann erledigt ein kleines Systemprogramm die Aktion und endet.',
      '在按下按钮之前不运行任何东西；按下后由一个系统小程序完成操作并退出。',
      '在按下按鈕之前不執行任何東西；按下後由一個系統小程式完成動作並結束。',
    ),
  },
  widgets: [buttons],
});
