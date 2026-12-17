# kiosko-plugin-shortcuts

Buttons on the screen that act on this computer with a tap: **open** an app, a file or a web page, **run** a command, **play, pause and skip** the music, change the **volume**, **mute** the sound or the **microphone**, **lock** the screen. An old phone or tablet becomes a button pad on your desk. Nothing on the network.

A plugin for [Kiosko](https://github.com/kiosko-lcd/kiosko), the widget mosaic for small USB LCD panels.

![The gallery's sample: apps on top, media keys under them](docs/buttons.png)

## Install

In Kiosko, **Plugins → Install from npm** → `kiosko-plugin-shortcuts`, then restart Kiosko. Or from a terminal:

```sh
npm install --prefix ~/.config/kiosko/plugins kiosko-plugin-shortcuts
```

(macOS: `~/Library/Application Support/Kiosko/plugins`, Windows: `%APPDATA%\Kiosko\plugins`.)

Needs Kiosko 0.2.30 or later.

## Setting it up

1. **A screen you can tap.** A phone or tablet as a browser screen is the easy one (see Kiosko's README, *No panel? Start with an old phone*), or a panel with touch.
2. **Let that screen's taps act**: **Screens → *your screen* → Touch → Everything** (in the config file, `"touch": { "mode": "all" }`). Only there do the buttons do anything: with the default (**Navigate**) a tap on them shows the next widget or page, as on any tile. Anyone in front of that screen can press them, so choose the screen.
3. **Drop the Shortcuts widget** on a page of that screen and set its buttons in the editor: for each one, what it **does**, **what to open or run** (only for *Open* and *Run*), a **label** (empty: a short word for the action) and an **icon** (*auto*: the action's own).

![A phone held upright, with buttons of its own](docs/phone.png)

A tap answers on the button for a couple of seconds: **Done**, or what went wrong (*Needs playerctl*, *Not on this system*, *Nothing set to do*, or the first words of the program's error). A button that can't act here (nothing to open, or not on this system) is drawn faint.

![Done](docs/done.png) ![A program missing, in German, in the paper theme](docs/missing.png)

## What each action uses

| Action | Linux | macOS | Windows |
|---|---|---|---|
| **Open** an app, file, folder or web address | a bare name (`firefox`, `org.gnome.Calculator`) is an app: `gtk-launch`, else the program of that name; anything else `xdg-open` (or `gio open`) | `open` (a bare name: `open -a`, an app) | `start`, through `cmd` |
| **Run** a command | `/bin/sh -c` | `/bin/sh -c` | `cmd /c` |
| **Play / pause**, **previous**, **next** | `playerctl`; without it, the player over D-Bus (MPRIS) with `gdbus`, the one playing first | Spotify, else Music, through `osascript` | the media keys, pressed with Windows PowerShell |
| **Volume** down / up (5 %, never over 100 %) | `wpctl` (PipeWire), else `pactl` (PulseAudio) | `osascript` | the volume keys, as above |
| **Mute** the sound | `wpctl` or `pactl` | `osascript` | the mute key, as above |
| **Mute the microphone** | `wpctl` or `pactl` | `osascript`: its input volume to 0, and back to what it was | not yet |
| **Lock** the screen | `loginctl lock-session`, else `xdg-screensaver lock` | `pmset displaysleepnow` (locks if the Mac asks for the password when the display sleeps: System Settings → Lock Screen) | `rundll32 user32.dll,LockWorkStation` |

What you open or run starts on its own and is left running; Kiosko doesn't wait for it. The rest end at once (each is stopped after 4 s).

## What it does on your machine

- **Runs** only when a button is tapped: the system's own programs in the table above, and what you set on *Open* and *Run* buttons, as you, on this computer. Kiosko lists those options for review when a config is imported, like any value that runs a program.
- No network, no files of yours (on macOS, one small file in its data folder: the microphone's volume while it is muted).

## Options of `shortcuts/buttons`

| Option | Type | Default | |
|---|---|---|---|
| `buttons` | list (up to 24) | previous, play/pause, next, mute, volume down, volume up, microphone, lock | Each: `action` (`open`, `run`, `play-pause`, `previous`, `next`, `volume-down`, `volume-up`, `mute`, `mic-mute`, `lock`), `target` (what to open or run), `label`, `icon` (`auto` or one of 40) |
| `columns` | number | `0` | 0: as many as make the buttons squarest |
| `labels` | boolean | `true` | Words under the icons |

![Small, in Chinese](docs/small.png)

## Tested against

- **Unit tests**: every action on the three systems with a fake runner (which program, which arguments, what is tried next when one is missing, what a refusal says), Windows quoting (a `"` in what to open is refused), the microphone's volume kept and given back on macOS, the grid, which button a tap falls on and the gaps between them, what each answer says, and the widget painting inside its box.
- **This computer (Linux, PipeWire)**: volume up and down, mute and the microphone toggled for real and left as they were; an app that doesn't exist answered *no app "…"*.
- **A Kiosko 0.2.34 sandbox**, the plugin in its own process: taps through `POST /api/screens/<screen>/tap`; a *Run* button wrote its file, *Open* without a target said *Nothing set to do*, a volume button with no sound server answered with PipeWire's own words, and the same button on a screen left in **Navigate** ran nothing.
- **Windows 10** (a virtual machine, Kiosko 0.2.34 from its installer, the plugin from npm), tapped through the API on a screen set to Everything: *Run* wrote its file, *Open* `notepad` opened Notepad, the volume, mute and play/pause keys were pressed without an error (the machine had no sound card to hear them), the microphone answered *Not on this system*, and *Lock* locked the session.
- macOS: by the unit tests and CI only so far.

## Development

```sh
npm test                                          # the tests
npm run check                                     # types
node --conditions=source scripts/screenshots.ts   # docs/*.png
```

## License

MIT (see LICENSE and NOTICE). Icons from [Lucide](https://lucide.dev) (ISC).
