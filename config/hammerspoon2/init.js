// Hammerspoon 2 config (replaces Raycast): a launcher that searches commands,
// apps and Chrome bookmarks in one list, plus direct hotkeys for the most used
// commands.
//
// Symlinked to ~/.config/Hammerspoon2/init.js by setup/dotfiles.sh.
// API reference: https://www.hammerspoon.org/2 (or run hs.docs.show() in the console).
//
// macOS 15+ refuses global hotkeys whose only modifiers are Option or
// Option+Shift, so every binding here includes Ctrl, and Option+Space reaches
// the launcher only because Karabiner rewrites it to F19.

const MOD = ["ctrl", "alt"];
const MOD_CMD = ["ctrl", "alt", "cmd"];

function notify(message) {
  hs.ui.alert(message).duration(1).show();
}

// --- Windows ------------------------------------------------------------------
// Actions take the target window explicitly: once the launcher has been shown,
// the focused window is no longer reliably the one the user was looking at.

// Keeps the window's position and size proportional to the screen, so a left
// half stays a left half on a display with a different resolution.
function moveToAdjacentScreen(direction, win) {
  win = win || hs.window.focusedWindow();
  const from = win && win.screen;
  const frame = win && win.frame;
  if (!from || !frame) return;
  const to = direction === "next" ? from.next() : from.previous();
  if (to.uuid === from.uuid) return;
  win.frame = frame.toUnitRect(from.frame).fromUnitRect(to.frame);
}

// Runs fn(win, frame, screenFrame) on the given (or focused) window; whatever
// rect fn returns becomes the window's new frame.
function withWindow(win, fn) {
  win = win || hs.window.focusedWindow();
  const screen = win && win.screen;
  const frame = win && win.frame;
  if (!screen || !frame) return;
  const next = fn(win, frame, screen.frame);
  if (next) win.frame = next;
}

// Places the window at a fraction of its screen, e.g. (0, 0, 1/3, 1) is the left third.
function placeUnit(win, x, y, w, h) {
  withWindow(win, (_, __, s) => new HSRect(x, y, w, h).fromUnitRect(s));
}

// Keeps the window's size (shrunk to fit if needed) and moves it to a screen edge.
function moveToEdge(win, edge) {
  withWindow(win, (_, f, s) => {
    const w = Math.min(f.w, s.w);
    const h = Math.min(f.h, s.h);
    const x = edge === "left" ? s.x : edge === "right" ? s.x + s.w - w : Math.min(Math.max(f.x, s.x), s.x + s.w - w);
    const y = edge === "up" ? s.y : edge === "down" ? s.y + s.h - h : Math.min(Math.max(f.y, s.y), s.y + s.h - h);
    return new HSRect(x, y, w, h);
  });
}

// Same as Raycast's Reasonable Size: 60% of the screen, at most 1025x900, centered.
function reasonableSize(win) {
  withWindow(win, (_, __, s) => {
    const w = Math.min(s.w * 0.6, 1025);
    const h = Math.min(s.h * 0.6, 900);
    return new HSRect(s.x + (s.w - w) / 2, s.y + (s.h - h) / 2, w, h);
  });
}

// --- Audio output -------------------------------------------------------------

// Cycles through the MacBook speakers, the external display's audio and
// Bluetooth headphones, in that order, skipping whichever isn't connected.
// Matches on transport type, not device name, so it works with any monitor or
// headphones and any system language. Virtual devices (e.g. Zoom's) are left out.
const OUTPUT_ORDER = [["built-in"], ["display-port", "hdmi"], ["bluetooth", "bluetooth-le"]];

function cycleAudioOutput() {
  const rank = (d) => OUTPUT_ORDER.findIndex((types) => types.includes(d.transportType));
  const outputs = hs.audiodevice
    .allOutputDevices()
    .filter((d) => rank(d) >= 0)
    .sort((a, b) => rank(a) - rank(b));
  const current = hs.audiodevice.defaultOutputDevice();
  // An output outside the cycle (or none) counts as index -1, so the next one is the first.
  const index = outputs.findIndex((d) => current && d.uid === current.uid);
  const target = outputs[(index + 1) % outputs.length];
  if (!target || target.uid === current?.uid) {
    notify("切り替え先の出力デバイスがありません");
    return;
  }
  if (target.setDefaultOutputDevice()) notify(`🔊 ${target.name}`);
}

// --- Display mirroring ----------------------------------------------------------

// While mirroring, macOS reports each mirror set as a single screen, so the
// displays to split back apart can't be found through hs.screen.all(); they are
// remembered here instead. A config reload forgets them.
let mirroringScreens = [];

// Every other display mirrors the one with the menu bar, as System Settings does.
function toggleMirroring() {
  if (mirroringScreens.length > 0) {
    const stopped = mirroringScreens.every((s) => s.mirrorStop());
    mirroringScreens = [];
    notify(stopped ? "🖥️ 拡張表示" : "ミラーリングを解除できませんでした");
    return;
  }
  const primary = hs.screen.primary();
  const others = hs.screen.all().filter((s) => s.id !== primary?.id);
  if (!primary || others.length === 0) {
    notify("ミラーリングできるディスプレイがありません");
    return;
  }
  mirroringScreens = others.filter((s) => s.mirrorOf(primary));
  notify(mirroringScreens.length > 0 ? "🪞 ミラーリング" : "ミラーリングできませんでした");
}

// --- Chrome bookmarks ---------------------------------------------------------
// Reading Chrome's profile folder needs Full Disk Access for Hammerspoon 2 on
// macOS 27; without it every read fails with "Operation not permitted".

const CHROME_DIR = "~/Library/Application Support/Google/Chrome";

function readJSON(path) {
  if (!hs.fs.exists(path)) return null;
  const raw = hs.fs.read(path);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (e) {
    console.error(`Failed to parse ${path}: ${e.message}`);
    return null;
  }
}

// Every profile's bookmarks. Chrome keeps local bookmarks in Bookmarks and the
// ones saved to the Google account in AccountBookmarks, so read both. Profiles
// come from Local State, so a new profile shows up without editing this file.
function loadBookmarks() {
  const profiles = readJSON(`${CHROME_DIR}/Local State`)?.profile?.info_cache ?? {};
  const items = [];
  const seen = new Set();
  for (const [dir, info] of Object.entries(profiles)) {
    const walk = (node) => {
      if (!node || typeof node !== "object") return;
      // The same URL often sits in several folders of one profile; list it once.
      if (node.type === "url" && !seen.has(`${dir}\n${node.url}`)) {
        seen.add(`${dir}\n${node.url}`);
        items.push({
          text: node.name || node.url,
          subText: `${info.name} · ${node.url}`,
          url: node.url,
          profile: dir,
          haystack: `${node.name} ${node.url} ${info.name}`.toLowerCase(),
        });
      }
      (node.children || []).forEach(walk);
    };
    for (const file of ["Bookmarks", "AccountBookmarks"]) {
      Object.values(readJSON(`${CHROME_DIR}/${dir}/${file}`)?.roots ?? {}).forEach(walk);
    }
  }
  return items;
}

// `open -a` drops --args when Chrome is already running; -n hands them to the
// running instance, which opens the URL as a tab in that profile.
function openInChrome(url, profile) {
  hs.task
    .create(
      "/usr/bin/open",
      ["-na", "Google Chrome", "--args", `--profile-directory=${profile}`, url],
      null,
      null,
      null,
    )
    .start();
}

// --- Applications -------------------------------------------------------------

const APP_DIRS = [
  "/Applications",
  "/Applications/Utilities",
  "/System/Applications",
  "/System/Applications/Utilities",
  `${hs.fs.homeDirectory()}/Applications`,
];

// Names come from the bundle's file name ("System Settings"), not Spotlight's
// localized name ("システム設定"), so every app can be found in English.
function loadApps() {
  const paths = ["/System/Library/CoreServices/Finder.app"];
  for (const dir of APP_DIRS) {
    for (const name of hs.fs.list(dir) ?? []) {
      // Dot-prefixed bundles are helpers (e.g. Karabiner's driver manager), not apps to launch.
      if (name.endsWith(".app") && !name.startsWith(".")) paths.push(`${dir}/${name}`);
    }
  }
  const seen = new Set();
  const apps = [];
  for (const path of paths) {
    const bundleID = hs.application.infoForBundlePath(path)?.CFBundleIdentifier;
    if (!bundleID || seen.has(bundleID)) continue;
    seen.add(bundleID);
    apps.push({ name: path.split("/").pop().replace(/\.app$/, ""), path, bundleID });
  }
  return apps;
}

// --- Launcher -----------------------------------------------------------------
// One list searched like Raycast's root search. A choice can't carry a function
// through the chooser, so each one has an id that maps to its action here.

// Commands with a `hotkey` are also bound to it directly (see the end of this file).
const COMMANDS = [
  {
    id: "left-half",
    text: "Left Half",
    hotkey: [MOD, "left"],
    symbol: "rectangle.lefthalf.filled",
    run: (w) => hs.window.moveToLeftHalf(w),
  },
  {
    id: "right-half",
    text: "Right Half",
    hotkey: [MOD, "right"],
    symbol: "rectangle.righthalf.filled",
    run: (w) => hs.window.moveToRightHalf(w),
  },
  {
    id: "maximize",
    text: "Maximize",
    hotkey: [MOD, "return"],
    symbol: "rectangle.inset.filled",
    run: (w) => hs.window.maximize(w),
  },
  ...[
    ["first-third", "First Third", "rectangle.leadingthird.inset.filled", [0, 0, 1 / 3, 1]],
    // SF Symbols has no centre-third or two-thirds glyphs; these are the closest.
    ["center-third", "Center Third", "rectangle.split.3x1", [1 / 3, 0, 1 / 3, 1]],
    ["last-third", "Last Third", "rectangle.trailingthird.inset.filled", [2 / 3, 0, 1 / 3, 1]],
    ["first-two-thirds", "First Two Thirds", "rectangle.leadinghalf.inset.filled", [0, 0, 2 / 3, 1]],
    ["last-two-thirds", "Last Two Thirds", "rectangle.trailinghalf.inset.filled", [1 / 3, 0, 2 / 3, 1]],
    // First Two Thirds followed by Center, in one step.
    ["center-two-thirds", "Center Two Thirds", "rectangle.split.3x1.fill", [1 / 6, 0, 2 / 3, 1]],
    ["top-left-quarter", "Top Left Quarter", "rectangle.inset.topleft.filled", [0, 0, 0.5, 0.5]],
    ["top-right-quarter", "Top Right Quarter", "rectangle.inset.topright.filled", [0.5, 0, 0.5, 0.5]],
    ["bottom-left-quarter", "Bottom Left Quarter", "rectangle.inset.bottomleft.filled", [0, 0.5, 0.5, 0.5]],
    ["bottom-right-quarter", "Bottom Right Quarter", "rectangle.inset.bottomright.filled", [0.5, 0.5, 0.5, 0.5]],
  ].map(([id, text, symbol, unit]) => ({ id, text, symbol, run: (w) => placeUnit(w, ...unit) })),
  {
    id: "maximize-height",
    text: "Maximize Height",
    symbol: "arrow.up.and.down",
    run: (w) => withWindow(w, (_, f, s) => new HSRect(f.x, s.y, f.w, s.h)),
  },
  {
    id: "maximize-width",
    text: "Maximize Width",
    symbol: "arrow.left.and.right",
    run: (w) => withWindow(w, (_, f, s) => new HSRect(s.x, f.y, s.w, f.h)),
  },
  {
    id: "center",
    text: "Center",
    symbol: "rectangle.center.inset.filled",
    run: (w) => withWindow(w, (win) => void win.centerOnScreen()),
  },
  {
    id: "reasonable-size",
    text: "Reasonable Size",
    symbol: "macwindow",
    run: (w) => reasonableSize(w),
  },
  ...[
    ["move-up", "Move Up", "arrow.up.to.line", "up"],
    ["move-down", "Move Down", "arrow.down.to.line", "down"],
    ["move-left", "Move Left", "arrow.left.to.line", "left"],
    ["move-right", "Move Right", "arrow.right.to.line", "right"],
  ].map(([id, text, symbol, edge]) => ({ id, text, symbol, run: (w) => moveToEdge(w, edge) })),
  {
    id: "toggle-fullscreen",
    text: "Toggle Fullscreen",
    symbol: "arrow.up.left.and.arrow.down.right",
    run: (w) => withWindow(w, (win) => void win.toggleFullscreen()),
  },
  {
    id: "next-display",
    text: "Next Display",
    hotkey: [MOD_CMD, "right"],
    symbol: "arrow.right.square",
    run: (w) => moveToAdjacentScreen("next", w),
  },
  {
    id: "previous-display",
    text: "Previous Display",
    hotkey: [MOD_CMD, "left"],
    symbol: "arrow.left.square",
    run: (w) => moveToAdjacentScreen("previous", w),
  },
  {
    id: "toggle-audio",
    text: "Toggle Audio Output",
    hotkey: [MOD, "a"],
    symbol: "speaker.wave.2",
    run: () => cycleAudioOutput(),
  },
  {
    id: "toggle-mirroring",
    text: "Toggle Display Mirroring",
    hotkey: [MOD, "m"],
    symbol: "display.2",
    run: () => toggleMirroring(),
  },
  {
    id: "reload",
    text: "Reload Hammerspoon Config",
    hotkey: [MOD_CMD, "r"],
    symbol: "arrow.clockwise",
    run: () => hs.reload(),
  },
];

const MOD_LABELS = { ctrl: "Ctrl", alt: "Option", cmd: "Cmd" };
const KEY_LABELS = { left: "←", right: "→", return: "Return" };
const hotkeyLabel = ([mods, key]) =>
  [...mods.map((m) => MOD_LABELS[m]), KEY_LABELS[key] ?? key.toUpperCase()].join("+");

const KIND_ORDER = { command: 0, app: 1, bookmark: 2 };
const actions = new Map();

function makeChoice(kind, id, text, subText, image, searchText, run) {
  actions.set(id, run);
  return {
    id,
    kind,
    text,
    subText,
    image,
    textLower: text.toLowerCase(),
    haystack: `${text} ${searchText}`.toLowerCase(),
  };
}

const commandChoices = COMMANDS.map((c) =>
  makeChoice(
    "command",
    `command:${c.id}`,
    c.text,
    c.hotkey ? hotkeyLabel(c.hotkey) : "Window",
    HSImage.fromSymbol(c.symbol),
    "",
    c.run,
  ),
);

// Apps are scanned once per config load; "Reload Hammerspoon Config" picks up
// newly installed ones.
const appChoices = loadApps().map((a) =>
  makeChoice("app", `app:${a.bundleID}`, a.name, a.path, HSImage.iconForFile(a.path), a.bundleID, () =>
    hs.application.launchOrFocus(a.bundleID),
  ),
);

const chromeIcon = HSImage.fromAppBundle("com.google.Chrome", "bookmark");

let launcherChoices = [];
let launcherTarget = null;

const launcher = hs.chooser.create();
launcher.placeholder = "Search commands, apps and bookmarks";
// Every space-separated word must appear (so "es prod" finds "ES Dashboard
// Prod"); commands rank above apps above bookmarks, and within each kind a title
// starting with the first word ranks first.
function filterLauncher(query) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...commandChoices, ...appChoices];
  const rank = (c) => KIND_ORDER[c.kind] * 2 + (c.textLower.startsWith(words[0]) ? 0 : 1);
  return launcherChoices
    .filter((c) => words.every((w) => c.haystack.includes(w)))
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, 50);
}
launcher.setChoices(filterLauncher);
launcher.onSelect = (item) => {
  if (item) actions.get(item.id)?.(launcherTarget);
};

const LAUNCHER_WIDTH = 750;

// Left alone, the chooser stays on whichever screen it was first created on and
// sizes itself as a fraction of the main screen's width, so place it explicitly
// in the upper part of the given screen. Its height follows the rows.
function placeLauncher(screen) {
  if (!screen) return;
  const f = screen.frame;
  const w = Math.min(LAUNCHER_WIDTH, f.w - 40);
  launcher.frame = new HSRect(f.x + (f.w - w) / 2, f.y + f.h * 0.22, w, 1);
}

// Bookmarks are re-read on every open so ones added in Chrome show up at once.
function openLauncher() {
  launcherTarget = hs.window.focusedWindow();
  // The display being worked on: the focused window's, else the one under the mouse.
  placeLauncher(launcherTarget?.screen ?? hs.mouse.getCurrentScreen());
  const bookmarkChoices = loadBookmarks().map((b, i) =>
    makeChoice("bookmark", `bookmark:${i}`, b.text, b.subText, chromeIcon, b.haystack, () =>
      openInChrome(b.url, b.profile),
    ),
  );
  launcherChoices = [...commandChoices, ...appChoices, ...bookmarkChoices];
  launcher.show();
}

hs.hotkey.bind([], "f19", openLauncher); // Option+Space, via Karabiner
hs.hotkey.bind(MOD_CMD, "space", openLauncher); // fallback when Karabiner isn't running

// --- Direct hotkeys -----------------------------------------------------------

for (const c of COMMANDS.filter((c) => c.hotkey)) {
  hs.hotkey.bind(c.hotkey[0], c.hotkey[1], () => c.run(hs.window.focusedWindow()));
}
