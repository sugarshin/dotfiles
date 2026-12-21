// The launcher: one list searched like Raycast's root search. A choice can't
// carry a function through the chooser, so each one has an id that maps to its
// action here.

const { MOD, MOD_CMD, placeChooser } = require("./common");
const { moveToAdjacentScreen, withWindow, placeUnit, moveToEdge, reasonableSize } = require("./windows");
const { cycleAudioOutput } = require("./audio");
const { toggleMirroring, toggleExternalDisplay } = require("./display");
const { lidawake } = require("./lidawake");
const { startPomodoro, togglePomodoroPause, skipPomodoro, stopPomodoro } = require("./pomodoro");
const { chromeIcon, loadBookmarks, openInChrome, moveTabToNewWindow } = require("./chrome");
const {
  loadQuicklinks,
  currentQuicklinkMode,
  nextQuicklinkMode,
  quicklinkModeLabel,
  switchQuicklinkMode,
  quicklinkStartRow,
  quicklinkRows,
  openURLInProfile,
} = require("./quicklinks");
const { loadApps } = require("./apps");
const { openVault } = require("./onepassword");
const { openClipboard, toggleClipboardPause, ignoreNextCopy } = require("./clipboard");
const { openWinvm } = require("./winvm");

// Commands with a `hotkey` are also bound to it directly (see init.js).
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
    // Shrinks a window bigger than the screen to fit, as Move Up/Down/Left/Right do.
    run: (w) => withWindow(w, (win) => void win.centerOnScreen(null, { ensureInBounds: true })),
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
    id: "move-tab-to-new-window",
    text: "Move Tab to New Window",
    subText: "Chrome で選んでいるタブを新しいウィンドウに切り出す",
    symbol: "macwindow.badge.plus",
    run: (w) => moveTabToNewWindow(w),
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
    id: "toggle-external-display",
    text: "Toggle External Display",
    subText: "Turn video off or on; charging and LAN stay on",
    symbol: "display",
    run: () => toggleExternalDisplay(),
  },
  {
    id: "lidawake-auto",
    text: "Lid Awake: While Claude Works",
    subText: "Claude Code の作業中は、蓋を閉じてもスリープしない",
    symbol: "cup.and.saucer",
    run: () => lidawake(["auto"], "☕️ Claude の作業中は蓋を閉じても動きます"),
  },
  {
    id: "lidawake-3h",
    text: "Lid Awake: 3 Hours",
    subText: "これから 3 時間、蓋を閉じてもスリープしない",
    symbol: "cup.and.saucer.fill",
    run: () => lidawake(["on", "3h"], "☕️ 3 時間は蓋を閉じても動きます"),
  },
  {
    id: "lidawake-off",
    text: "Lid Awake: Off",
    subText: "蓋を閉じたら普通にスリープする",
    symbol: "moon.zzz",
    run: () => lidawake(["off"], "💤 蓋を閉じたらスリープします"),
  },
  {
    id: "pomodoro-start",
    text: "Pomodoro: Start",
    subText: "Focus for 25 min, then take a 5 min break; resumes if paused",
    symbol: "timer",
    run: () => startPomodoro(),
  },
  {
    id: "pomodoro-pause",
    text: "Pomodoro: Pause / Resume",
    subText: "Pause or resume the timer",
    symbol: "pause.circle",
    run: () => togglePomodoroPause(),
  },
  {
    id: "pomodoro-skip",
    text: "Pomodoro: Skip",
    subText: "End the current focus or break and move on",
    symbol: "forward.end",
    run: () => skipPomodoro(),
  },
  {
    id: "pomodoro-stop",
    text: "Pomodoro: Stop",
    subText: "Stop and remove the timer from the menu bar",
    symbol: "stop.circle",
    run: () => stopPomodoro(),
  },
  {
    id: "1password",
    text: "Search 1Password",
    subText: "Copy a password, username or one-time password",
    symbol: "key",
    // Shown once the launcher has finished closing.
    run: (w) => hs.timer.doAfter(0, () => openVault(w?.screen ?? hs.mouse.getCurrentScreen())),
  },
  {
    id: "clipboard-history",
    text: "Clipboard History",
    hotkey: [["cmd", "shift"], "v"],
    symbol: "doc.on.clipboard",
    // Shown once the launcher has finished closing.
    run: (w) => hs.timer.doAfter(0, () => openClipboard(w?.screen ?? hs.mouse.getCurrentScreen())),
  },
  {
    id: "clipboard-pause",
    text: "Clipboard: Pause / Resume Recording",
    subText: "Stop or restart keeping copies in Clipboard History",
    symbol: "pause.circle",
    run: () => toggleClipboardPause(),
  },
  {
    id: "clipboard-ignore-next",
    text: "Clipboard: Ignore Next Copy",
    subText: "Don't keep the next copy in Clipboard History",
    symbol: "eye.slash",
    run: () => ignoreNextCopy(),
  },
  {
    id: "windows-vms",
    text: "Windows VMs",
    subText: "Start, suspend, stop or delete a Windows VM, or make one (bin/winvm)",
    symbol: "pc",
    // Shown once the launcher has finished closing.
    run: (w) => hs.timer.doAfter(0, () => openWinvm(w?.screen ?? hs.mouse.getCurrentScreen())),
  },
  {
    id: "reload",
    text: "Reload Hammerspoon Config",
    hotkey: [MOD_CMD, "r"],
    symbol: "arrow.clockwise",
    run: () => hs.reload(),
  },
];

const MOD_LABELS = { ctrl: "Ctrl", alt: "Option", cmd: "Cmd", shift: "Shift" };
const KEY_LABELS = { left: "←", right: "→", return: "Return" };
const hotkeyLabel = ([mods, key]) =>
  [...mods.map((m) => MOD_LABELS[m]), KEY_LABELS[key] ?? key.toUpperCase()].join("+");

const KIND_ORDER = { command: 0, quicklink: 1, app: 2, bookmark: 3 };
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
    c.hotkey ? hotkeyLabel(c.hotkey) : (c.subText ?? "Window"),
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

let launcherChoices = [];
let launcherModeChoices = []; // the command switching quicklink modes, if there are any
let launcherQuicklinks = { modes: [], links: [] };
let launcherMode = null;
let launcherTarget = null;

const LAUNCHER_PLACEHOLDER = "Search commands, apps and bookmarks";
const launcher = hs.chooser.create();
launcher.placeholder = LAUNCHER_PLACEHOLDER;
// A quicklink keyword as the first word puts its rows on top. Otherwise every
// space-separated word must appear (so "es prod" finds "ES Dashboard Prod");
// commands rank above quicklinks above apps above bookmarks, and within each
// kind a title starting with the first word ranks first.
function filterLauncher(query) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...commandChoices, ...launcherModeChoices, ...appChoices];
  const top = quicklinkRows(query, launcherQuicklinks.links, launcherMode);
  // Leave out the keyword's searchable row too, which a hint such as "3539 or
  // ES-3539" would otherwise match.
  const onTop = new Set(top.length > 0 ? [`quicklink:${words[0]}`, ...top.map((c) => c.id)] : []);
  const rank = (c) => KIND_ORDER[c.kind] * 2 + (c.textLower.startsWith(words[0]) ? 0 : 1);
  const matches = launcherChoices
    .filter((c) => !onTop.has(c.id) && words.every((w) => c.haystack.includes(w)))
    .sort((a, b) => rank(a) - rank(b));
  return [...top, ...matches].slice(0, 50);
}
launcher.setChoices(filterLauncher);
// Esc (item is null) keeps the query for the next open; running something clears it.
launcher.onSelect = (item) => {
  if (!item) return;
  launcher.query = "";
  if (item.kind !== "quicklink") return void actions.get(item.id)?.(launcherTarget);
  if (item.url) return void openURLInProfile(item.url, item.profile);
  // No input and no fallback: reopen once the launcher has finished closing,
  // with the keyword typed in.
  hs.timer.doAfter(0, () => {
    launcher.query = item.prefill;
    openLauncher();
  });
};

// Bookmarks and quicklinks are re-read on every open so changes show up at once.
function openLauncher() {
  launcherTarget = hs.window.focusedWindow();
  // The display being worked on: the focused window's, else the one under the mouse.
  placeChooser(launcher, launcherTarget?.screen ?? hs.mouse.getCurrentScreen());
  const bookmarkChoices = loadBookmarks().map((b, i) =>
    makeChoice("bookmark", `bookmark:${i}`, b.text, b.subText, chromeIcon, b.haystack, () =>
      openInChrome(b.url, b.profile),
    ),
  );
  launcherQuicklinks = loadQuicklinks();
  const { modes, links } = launcherQuicklinks;
  launcherMode = currentQuicklinkMode(modes);
  // The mode leads the placeholder, so it's the first thing seen on opening.
  launcher.placeholder = launcherMode ? `[${launcherMode.name}] ${LAUNCHER_PLACEHOLDER}` : LAUNCHER_PLACEHOLDER;
  const next = nextQuicklinkMode(modes);
  launcherModeChoices =
    modes.length > 1
      ? [
          makeChoice(
            "command",
            "command:quicklink-mode",
            `Switch Quicklinks to ${next.name}`,
            `Now ${quicklinkModeLabel(launcherMode)}; open quicklinks in ${next.profile} instead`,
            HSImage.fromSymbol("arrow.triangle.2.circlepath"),
            `mode profile quicklinks ${modes.map((m) => `${m.name} ${m.profile}`).join(" ")}`,
            () => switchQuicklinkMode(modes),
          ),
        ]
      : [];
  // One searchable row per keyword: the first link's.
  const quicklinkChoices = links
    .filter((l, i) => links.findIndex((x) => x.keyword === l.keyword) === i)
    .map((l) => quicklinkStartRow(l, launcherMode));
  launcherChoices = [...commandChoices, ...launcherModeChoices, ...quicklinkChoices, ...appChoices, ...bookmarkChoices];
  launcher.show();
}

module.exports = { COMMANDS, openLauncher };
