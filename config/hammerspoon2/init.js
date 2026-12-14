// Hammerspoon 2 config (replaces Raycast): a launcher that searches commands,
// apps and Chrome bookmarks in one list and opens quicklinks, plus direct
// hotkeys for the most used commands.
//
// Symlinked to ~/.config/Hammerspoon2/init.js by setup/dotfiles.sh.
// API reference: https://www.hammerspoon.org/2 (or run hs.docs.show() in the console).
//
// macOS 15+ refuses global hotkeys whose only modifiers are Option or
// Option+Shift, so every binding here includes Ctrl, and Option+Space reaches
// the launcher only because Karabiner rewrites it to F19.

const MOD = ["ctrl", "alt"];
const MOD_CMD = ["ctrl", "alt", "cmd"];

function notify(message, seconds = 1) {
  hs.ui.alert(message).duration(seconds).show();
}

// --- Windows ------------------------------------------------------------------
// Actions take the target window explicitly: once the launcher has been shown,
// the focused window is no longer reliably the one the user was looking at.

// moveToScreen() keeps the window's position and size proportional to the
// screen, so a left half stays a left half on a display with a different
// resolution.
function moveToAdjacentScreen(direction, win) {
  win = win || hs.window.focusedWindow();
  const from = win && win.screen;
  if (!from) return;
  const to = direction === "next" ? from.next() : from.previous();
  if (to.uuid === from.uuid) return;
  win.moveToScreen(to);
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

// --- External display video -----------------------------------------------------
// bin/extdisplay does the work (see the comment there): it turns the monitor's
// video off while the same cable keeps charging the Mac and carrying its wired
// LAN and USB devices.

const EXTDISPLAY = `${hs.fs.homeDirectory()}/dotfiles/bin/extdisplay`;

function toggleExternalDisplay() {
  hs.task
    .runAsync(EXTDISPLAY, ["toggle"], { timeout: 30 })
    .then((r) => notify(r.stdout.trim() === "off" ? "🌑 外部ディスプレイの映像をオフ" : "🖥️ 外部ディスプレイの映像をオン"))
    .catch((e) => notify(`extdisplay: ${(e.stderr || e.message).trim()}`));
}

// --- Awake with the lid closed ------------------------------------------------
// bin/lidawake does the work (see the comment there). This offers it in the
// launcher, and shows a menu bar icon while closing the lid won't put the Mac
// to sleep, so it doesn't go into a bag like that by mistake.

const LIDAWAKE = `${hs.fs.homeDirectory()}/dotfiles/bin/lidawake`;

function lidawake(args, message) {
  hs.task
    .runAsync(LIDAWAKE, args, { timeout: 30 })
    .then(() => notify(message))
    .catch((e) => notify(`lidawake: ${(e.stderr || e.message).trim()}`))
    .finally(updateLidawakeIcon);
}

const lidawakeIcon = hs.menubar.create(true);
lidawakeIcon.setIcon(HSImage.fromSymbol("cup.and.saucer.fill"));
lidawakeIcon.setTooltip("蓋を閉じてもスリープしません");
lidawakeIcon.setMenu([{ title: "蓋を閉じたらスリープさせる", fn: () => lidawake(["off"], "💤 蓋を閉じたらスリープします") }]);

// Reads the setting itself rather than lidawake's state, so the icon also
// shows a disablesleep that something else turned on.
function updateLidawakeIcon() {
  hs.task
    .runAsync("/usr/sbin/ioreg", ["-r", "-k", "SleepDisabled", "-d", "1"])
    .then((r) => (r.stdout.includes('"SleepDisabled" = Yes') ? lidawakeIcon.show() : lidawakeIcon.hide()))
    .catch(() => {});
}
updateLidawakeIcon();
const lidawakeIconTimer = hs.timer.doEvery(30, updateLidawakeIcon);

// --- Pomodoro -----------------------------------------------------------------
// 25 minutes of focus, then a 5-minute break, or 15 after every fourth focus. A
// break starts by itself when a focus ends; the next focus waits to be started
// from the launcher or the menu bar, so it doesn't run down while nobody is at
// the desk. The menu bar shows the time left while a session is on.
//
// A running phase is kept as the time it ends rather than a countdown, so it
// holds across sleep (one that ran out during sleep ends on waking), and in
// hs.userdefaults, so reloading the config doesn't lose it.

const POMODORO_KEY = "pomodoro.state";
const POMODORO_LONG_BREAK_EVERY = 4;
const POMODORO_PHASES = {
  focus: { label: "Focus", minutes: 25, symbol: "timer" },
  short: { label: "Break", minutes: 5, symbol: "figure.walk" },
  long: { label: "Long break", minutes: 15, symbol: "figure.walk" },
};

// null while no session is on. Otherwise { phase, done } plus endsAt (epoch ms)
// while running or left (seconds) while paused; phase "ready" is a finished
// break waiting for the next focus, and done counts the focuses finished so far.
// Fields are left out rather than null, which hs.userdefaults can't store.
let pomodoro = loadPomodoro();

function loadPomodoro() {
  const s = hs.userdefaults.get(POMODORO_KEY);
  if (!s || !(POMODORO_PHASES[s.phase] || s.phase === "ready")) return null;
  // Ran out while Hammerspoon wasn't running (e.g. overnight): too stale to announce.
  if (s.endsAt && s.endsAt <= Date.now()) return null;
  return s;
}

const pomodoroLeft = () =>
  pomodoro.endsAt ? Math.max(0, Math.ceil((pomodoro.endsAt - Date.now()) / 1000)) : (pomodoro.left ?? 0);
const formatCountdown = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
const formatClock = (ms) => {
  const d = new Date(ms);
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
};

function setPomodoro(next) {
  pomodoro = next;
  if (next) hs.userdefaults.set(POMODORO_KEY, next);
  else hs.userdefaults.clear(POMODORO_KEY);
  renderPomodoro();
}

function startPomodoroPhase(phase, done) {
  setPomodoro({ phase, done, endsAt: Date.now() + POMODORO_PHASES[phase].minutes * 60 * 1000 });
}

function startFocus(done) {
  startPomodoroPhase("focus", done);
  notify(`🍅 Focus for ${POMODORO_PHASES.focus.minutes} min`);
}

// skipped: ended early by the user, who doesn't need a chime.
function finishFocus(skipped) {
  const done = pomodoro.done + 1;
  const next = done % POMODORO_LONG_BREAK_EVERY === 0 ? "long" : "short";
  startPomodoroPhase(next, done);
  const message = `☕️ ${POMODORO_PHASES[next].minutes} min ${POMODORO_PHASES[next].label.toLowerCase()}`;
  if (skipped) return void notify(message);
  hs.sound.named("Glass")?.play();
  notify(`🍅 Focus #${done} done · ${message}`, 5);
}

function finishBreak() {
  setPomodoro({ phase: "ready", done: pomodoro.done });
  hs.sound.named("Hero")?.play();
  notify("☕️ Break over · Start the next focus when ready", 5);
}

function tickPomodoro() {
  if (!pomodoro?.endsAt) return;
  if (pomodoroLeft() > 0) return void renderPomodoro();
  if (pomodoro.phase === "focus") finishFocus(false);
  else finishBreak();
}

// Starts a focus, or resumes a paused phase.
function startPomodoro() {
  if (!pomodoro) return void startFocus(0);
  if (pomodoro.phase === "ready") return void startFocus(pomodoro.done);
  if (!pomodoro.endsAt) return void togglePomodoroPause();
  notify(`🍅 ${POMODORO_PHASES[pomodoro.phase].label} · ${formatCountdown(pomodoroLeft())} left`);
}

function togglePomodoroPause() {
  if (!pomodoro || pomodoro.phase === "ready") return void notify("Pomodoro isn't running");
  const { phase, done, endsAt } = pomodoro;
  if (endsAt) {
    setPomodoro({ phase, done, left: pomodoroLeft() });
    notify("⏸ Paused");
  } else {
    setPomodoro({ phase, done, endsAt: Date.now() + pomodoro.left * 1000 });
    notify("▶️ Resumed");
  }
}

// A focus moves on to its break; a break, or waiting after one, to the next focus.
function skipPomodoro() {
  if (!pomodoro) return void notify("Pomodoro isn't running");
  if (pomodoro.phase === "focus") finishFocus(true);
  else startFocus(pomodoro.done);
}

function stopPomodoro() {
  if (!pomodoro) return void notify("Pomodoro isn't running");
  const { done } = pomodoro;
  setPomodoro(null);
  notify(`⏹ Pomodoro stopped (🍅 ${done})`);
}

const pomodoroIcon = hs.menubar.create(true);
const pomodoroTimer = hs.timer.create(1, tickPomodoro, true);
let pomodoroSymbol = null;

pomodoroIcon.setMenu(() => {
  if (!pomodoro) return [];
  const { phase, done, endsAt } = pomodoro;
  if (phase === "ready") {
    return [
      { title: `Break over · 🍅 ${done}`, disabled: true },
      { title: "Start Next Focus", fn: startPomodoro },
      { title: "-" },
      { title: "Stop Pomodoro", fn: stopPomodoro },
    ];
  }
  const { label } = POMODORO_PHASES[phase];
  const status = endsAt ? `${label} until ${formatClock(endsAt)}` : `${label} · Paused`;
  return [
    { title: `${status} · 🍅 ${done}`, disabled: true },
    { title: endsAt ? "Pause" : "Resume", fn: togglePomodoroPause },
    { title: phase === "focus" ? "Start Break" : "Skip Break", fn: skipPomodoro },
    { title: "-" },
    { title: "Stop Pomodoro", fn: stopPomodoro },
  ];
});

function renderPomodoro() {
  if (!pomodoro?.endsAt) pomodoroTimer.stop();
  else if (!pomodoroTimer.running()) pomodoroTimer.start();
  if (!pomodoro) return void pomodoroIcon.hide();
  const { phase, endsAt } = pomodoro;
  const symbol = phase === "ready" ? "play.circle" : endsAt ? POMODORO_PHASES[phase].symbol : "pause.circle";
  if (symbol !== pomodoroSymbol) {
    pomodoroIcon.setIcon(HSImage.fromSymbol(symbol));
    pomodoroSymbol = symbol;
  }
  // An empty string, not null: the menu bar shows null as the text "null".
  pomodoroIcon.title = phase === "ready" ? "" : formatCountdown(pomodoroLeft());
  if (!pomodoroIcon.isVisible()) pomodoroIcon.show();
}
renderPomodoro();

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

const chromeIcon = HSImage.fromAppBundle("com.google.Chrome", "bookmark");

// Profile directory ("Default", "Profile 1") → its info, including the name
// shown in Chrome ("dinii.jp").
const chromeProfiles = () => readJSON(`${CHROME_DIR}/Local State`)?.profile?.info_cache ?? {};

// Every profile's bookmarks. Chrome keeps local bookmarks in Bookmarks and the
// ones saved to the Google account in AccountBookmarks, so read both. Profiles
// come from Local State, so a new profile shows up without editing this file.
function loadBookmarks() {
  const profiles = chromeProfiles();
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

// --- Bringing Hammerspoon to the front ----------------------------------------
// A dialog such as hs.ui.textPrompt gets the keyboard only while Hammerspoon is
// the active app. macOS often refuses activate() on ourselves, but not a
// relaunch through LaunchServices; that's a reopen, though, which shows the
// Console unless Settings → Advanced → "When launched while running" is "Call
// hs.onRelaunch". So relaunch only with that setting, and have hs.onRelaunch
// ignore our own relaunch while showing the Console for any other, as the
// default setting does.

let relaunchingSelf = false;
hs.onRelaunch = () => {
  if (relaunchingSelf) return void (relaunchingSelf = false);
  hs.openConsole();
};

// Resolves once Hammerspoon is the frontmost app, or has given up trying.
async function bringHammerspoonToFront() {
  const bundleID = hs.appinfo.bundleIdentifier;
  const isFront = () => hs.application.frontmost()?.bundleID === bundleID;
  if (isFront()) return;
  const setting = await hs.task
    .runAsync("/usr/bin/defaults", ["read", bundleID, "reopenAction"], { timeout: 5 })
    .then((r) => r.stdout.trim(), () => null);
  if (setting === "callback") {
    relaunchingSelf = true;
    // Don't swallow a later relaunch if this one never arrives.
    hs.timer.doAfter(2, () => (relaunchingSelf = false));
    await hs.application.launchOrFocus(bundleID);
  } else {
    console.error(`To type in Hammerspoon's dialogs straight away, set Settings → Advanced → "When launched while running" to "Call hs.onRelaunch"`);
    // Only granted when Hammerspoon itself was the last app the user worked in
    // (e.g. clicked one of its dialogs); using the launcher, a non-activating
    // panel, doesn't count.
    hs.application.matchingBundleID(bundleID)?.activate();
  }
  for (let i = 0; i < 20 && !isFront(); i++) await new Promise((r) => hs.timer.doAfter(0.05, r));
}

// --- Quicklinks ---------------------------------------------------------------
// Like Raycast's Quicklinks: typing "<keyword> <input>" in the launcher offers a
// URL built from the input ("pr 1234" opens that pull request). The links name
// work URLs, so they live in ~/dotfiles-private, symlinked to QUICKLINKS_FILE;
// without it there are none. It's re-read on every open, so edits apply without
// a reload.
//
// The file is { "modes": [...], "links": [...] }. Every link opens in the Chrome
// profile of the current mode, so the same "pr 1234" opens in the work profile
// at work and in the personal one otherwise. A launcher command cycles through
// the modes, and the launcher shows which one is on.
//
// Each mode:
//   name      what the launcher shows, e.g. "Work"
//   profile   the Chrome profile name as Chrome shows it
// Without modes, links open in the default browser.
//
// Each link:
//   keyword   the first word to type (case-insensitive). Links may share one,
//             e.g. "pr 1234" and "pr <repo> 1234"
//   name      the row shown before any input, also found by searching
//   url       the URL; {query} is the whole input, {1}, {2}… are match's
//             capture groups, all URL-encoded
//   title     the row shown with input, with the same placeholders (not encoded)
//   match     optional regex (case-insensitive) the input must match
//   hint      optional description of the input, shown before any is typed
//   fallback  optional URL opened when the row is chosen with no input; without
//             one, the launcher reopens with the keyword typed in
//   prompt    optional; true asks for the input in a dialog instead, when the
//             row is chosen with no input. The launcher can't take text from an
//             input method such as Japanese (Hammerspoon/Hammerspoon2#616), but
//             the dialog's ordinary text field can

const QUICKLINKS_FILE = "~/.config/Hammerspoon2/quicklinks.json";
const QUICKLINK_MODE_KEY = "quicklinks.mode"; // in hs.userdefaults, so it survives reloads

function loadQuicklinks() {
  const file = readJSON(QUICKLINKS_FILE) ?? {};
  const modes = (Array.isArray(file.modes) ? file.modes : []).filter((m) => {
    if (m?.name && m?.profile) return true;
    console.error(`Skipping quicklink mode ${JSON.stringify(m)}: needs a name and a profile`);
    return false;
  });
  const links = [];
  for (const e of Array.isArray(file.links) ? file.links : []) {
    try {
      if (!/^\S+$/.test(e.keyword ?? "") || !e.name || !/^https?:\/\//.test(e.url ?? "")) {
        throw new Error("needs a one-word keyword, a name and an http(s) url");
      }
      links.push({ ...e, keyword: e.keyword.toLowerCase(), match: e.match ? new RegExp(e.match, "i") : null });
    } catch (err) {
      console.error(`Skipping quicklink ${JSON.stringify(e)}: ${err.message}`);
    }
  }
  return { modes, links };
}

// The chosen mode, else the first (also when the chosen one has been removed).
const currentQuicklinkMode = (modes) =>
  modes.find((m) => m.name === hs.userdefaults.get(QUICKLINK_MODE_KEY)) ?? modes[0] ?? null;

const nextQuicklinkMode = (modes) => modes[(modes.indexOf(currentQuicklinkMode(modes)) + 1) % modes.length] ?? null;

const quicklinkModeLabel = (mode) => (mode ? `${mode.name} (${mode.profile})` : "Default browser");

function switchQuicklinkMode(modes) {
  const next = nextQuicklinkMode(modes);
  if (!next) return void notify("quicklinks.json に modes がありません");
  hs.userdefaults.set(QUICKLINK_MODE_KEY, next.name);
  notify(`🔗 Quicklinks: ${quicklinkModeLabel(next)}`);
}

const fillPlaceholders = (template, input, groups, encode) =>
  template.replace(/\{(query|\d+)\}/g, (_, key) => encode((key === "query" ? input : groups[Number(key)]) ?? ""));

const quicklinkSubText = (url, mode) => `${quicklinkModeLabel(mode)} · ${url}`;

// The row for a keyword before any input: asks for the input in a dialog, opens
// the fallback, or else types the keyword into the launcher. Its id is per
// keyword, so the row found by searching and the one offered for the typed
// keyword are the same row.
function quicklinkStartRow(link, mode) {
  const usesFallback = link.fallback && !link.prompt;
  return {
    id: `quicklink:${link.keyword}`,
    kind: "quicklink",
    text: link.name,
    subText: usesFallback
      ? quicklinkSubText(link.fallback, mode)
      : `${quicklinkModeLabel(mode)} · ${link.keyword} <${link.hint ?? "input"}>`,
    image: chromeIcon,
    url: usesFallback ? link.fallback : null,
    profile: mode?.profile ?? null,
    keyword: link.keyword,
    hint: link.hint ?? "",
    prompt: Boolean(link.prompt),
    prefill: `${link.keyword} `,
    textLower: link.name.toLowerCase(),
    haystack: `${link.name} ${link.keyword} ${link.hint ?? ""}`.toLowerCase(),
  };
}

// Rows for a query whose first word is a keyword. When nothing matches the
// input, one disabled row lists what each link expects.
function quicklinkRows(query, links, mode) {
  const [, first, input = ""] = query.trim().match(/^(\S+)\s*(.*)$/) ?? [];
  const candidates = links.filter((l) => l.keyword === first?.toLowerCase());
  if (candidates.length === 0) return [];
  if (!input) return [quicklinkStartRow(candidates[0], mode)];
  const rows = [];
  candidates.forEach((link, i) => {
    const groups = link.match ? input.match(link.match) : [input];
    if (!groups) return;
    const url = fillPlaceholders(link.url, input, groups, encodeURIComponent);
    rows.push({
      id: `quicklink:${link.keyword}:${i}`,
      kind: "quicklink",
      text: fillPlaceholders(link.title ?? `${link.name}: {query}`, input, groups, String),
      subText: quicklinkSubText(url, mode),
      image: chromeIcon,
      url,
      profile: mode?.profile ?? null,
    });
  });
  if (rows.length > 0) return rows;
  return [
    {
      id: `quicklink:${candidates[0].keyword}:invalid`,
      kind: "quicklink",
      text: candidates[0].name,
      subText: candidates.map((l) => l.hint).filter(Boolean).join(" / ") || "入力の形が違います",
      image: chromeIcon,
      valid: false,
      contextMenu: false,
    },
  ];
}

// Asks for the input of a start row's keyword and opens the URL it makes, as if
// "<keyword> <input>" had been typed in the launcher. onCancel runs when the
// dialog is cancelled or left empty.
async function promptQuicklink(row, links, mode, onCancel) {
  await bringHammerspoonToFront();
  hs.ui
    .textPrompt(row.text)
    .informativeText([row.hint, `Opens in ${quicklinkModeLabel(mode)}`].filter(Boolean).join("\n"))
    .buttons(["Open", "Cancel"])
    .onButton((button, text) => {
      const input = text.trim();
      if (button !== 0 || !input) return void onCancel?.();
      const target = quicklinkRows(`${row.keyword} ${input}`, links, mode).find((r) => r.url);
      if (target) openURLInProfile(target.url, target.profile);
      else notify(`${row.text}: ${row.hint || "入力の形が違います"}`);
    })
    .show();
}

// Opens the URL in the Chrome profile with the given name, or in the default
// browser when there's no profile or it can't be found.
function openURLInProfile(url, profileName) {
  if (!profileName) return void hs.urlevent.openURL(url);
  const dir = Object.entries(chromeProfiles()).find(([, info]) => info.name === profileName)?.[0];
  if (dir) return void openInChrome(url, dir);
  notify(`Chrome のプロファイル「${profileName}」がないので既定のブラウザで開きます`);
  hs.urlevent.openURL(url);
}

// --- Chrome tabs --------------------------------------------------------------
// Chrome's own menu item moves the tab itself, so it keeps its history and page
// state. AppleScript's `move` is no substitute: Chrome implements it by closing
// the tab and opening a blank New Tab page in the destination.

const MOVE_TAB_TO_NEW_WINDOW = "タブを新しいウィンドウに移動";

// Moves the tab(s) selected in the given window into a new window. Works in any
// app with that menu item, which in practice means Chrome.
function moveTabToNewWindow(win) {
  const app = win?.application;
  if (!app) return;
  // The menu acts on Chrome's frontmost window, and Chrome only finishes coming
  // to the front after focus() returns.
  win.focus();
  hs.timer.doAfter(0.2, () => {
    // Chrome's string tables don't settle the Japanese title of the Tab menu, so
    // if the path misses, search every menu (slower: it walks Bookmarks too).
    if (!app.selectMenuItemByPath(["タブ", MOVE_TAB_TO_NEW_WINDOW]) && !app.selectMenuItemByName(MOVE_TAB_TO_NEW_WINDOW)) {
      notify(`${app.name} のメニューに「${MOVE_TAB_TO_NEW_WINDOW}」がありません`);
    }
  });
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

// --- 1Password ----------------------------------------------------------------
// Copies an item's password, username or one-time password with the 1Password
// CLI, like Raycast's 1Password extension. `op` unlocks with Touch ID only while
// 1Password's Settings → Developer → "Integrate with 1Password CLI" is on.
//
// Listing every item takes 5–15 seconds per account, so the list (titles,
// usernames and URLs, no secrets) is kept in memory and refreshed in the
// background. It's first read when the search is opened, not at config load, so
// a reload doesn't ask for Touch ID. A secret is fetched only for the item
// chosen, and goes straight to the clipboard.

const OP = "/opt/homebrew/bin/op";
// Categories whose main secret is a password; notes, cards, keys and documents are left out.
const OP_CATEGORIES = new Set([
  "LOGIN",
  "PASSWORD",
  "API_CREDENTIAL",
  "DATABASE",
  "SERVER",
  "WIRELESS_ROUTER",
  "EMAIL_ACCOUNT",
]);
// Each refresh asks for Touch ID once per account (op authorizes per terminal,
// and every call from here is a new one), so refresh rarely. Reloading the
// config refreshes at the next open.
const OP_REFRESH_AFTER_MS = 12 * 60 * 60 * 1000;
// Sooner when an account couldn't be listed, e.g. because Touch ID was cancelled.
const OP_RETRY_AFTER_MS = 5 * 60 * 1000;
const CLIPBOARD_CLEAR_AFTER = 90; // seconds, as 1Password itself does
const opIcon = HSImage.fromAppBundle("com.1password.1password", "key");

const opItemsByAccount = new Map();
let opRefreshAt = 0;
let opLoading = null;
let opError = null;
let opRecent = []; // items copied from this config load, newest first

const JQ = "/opt/homebrew/bin/jq";
const shellQuote = (s) => `'${String(s).replaceAll("'", `'\\''`)}'`;

// Runs op and returns its JSON output after the jq filter. hs.task (as of
// 1.0.0-beta.9) drops any chunk of output that ends partway through a multi-byte
// UTF-8 character, which garbles a list with Japanese titles, so jq escapes
// everything to ASCII (and keeps only the fields used here).
function runOp(args, filter = ".") {
  const op = [OP, ...args].map(shellQuote).join(" ");
  const script = `set -o pipefail; ${op} | ${JQ} -c --ascii-output ${shellQuote(filter)}`;
  return hs.task.runAsync("/bin/bash", ["-c", script], { timeout: 60 }).then((r) => JSON.parse(r.stdout));
}

// The last line of op's stderr, without its "[ERROR] date time" prefix.
function opErrorMessage(e) {
  const lines = (e.stderr || e.message || String(e)).trim().split("\n");
  return lines[lines.length - 1].replace(/^\[ERROR\] \S+ \S+ /, "");
}

function toOpChoice(account, item) {
  const username = item.additional_information ?? "";
  const host = (item.urls?.find((u) => u.primary) ?? item.urls?.[0])?.href?.replace(/^\w+:\/\/([^/]+).*/, "$1") ?? "";
  return {
    id: `${account.account_uuid}:${item.id}`,
    account: account.account_uuid,
    itemId: item.id,
    text: item.title,
    subText: [item.vault.name, username, host].filter(Boolean).join(" · "),
    image: opIcon,
    textLower: item.title.toLowerCase(),
    haystack: `${item.title} ${username} ${host} ${item.vault.name} ${account.url}`.toLowerCase(),
  };
}

// Each account's items appear as soon as that account has been listed.
function refreshOpItems() {
  if (opLoading) return;
  let failed = false;
  opLoading = runOp(["account", "list", "--format", "json"])
    .then((accounts) =>
      Promise.all(
        accounts.map((account) =>
          runOp(
            ["item", "list", "--format", "json", "--account", account.account_uuid],
            "map({id, title, category, vault: {name: .vault.name}, additional_information, urls})",
          )
            .then((items) => {
              opItemsByAccount.set(
                account.account_uuid,
                items.filter((i) => OP_CATEGORIES.has(i.category)).map((i) => toOpChoice(account, i)),
              );
              vault.refreshChoices();
            })
            .catch((e) => {
              failed = true;
              console.error(`1Password: listing ${account.url} failed: ${opErrorMessage(e)}`);
            }),
        ),
      ),
    )
    .then(() => {
      opRefreshAt = Date.now() + (failed ? OP_RETRY_AFTER_MS : OP_REFRESH_AFTER_MS);
      opError = null;
    })
    .catch((e) => {
      opError = opErrorMessage(e);
    })
    .finally(() => {
      opLoading = null;
      vault.refreshChoices();
    });
}

let clipboardClearTimer = null;

// Marked concealed so clipboard managers hide it, and cleared after a while
// unless something else has been copied since.
function copySecret(value) {
  hs.pasteboard.writeObjects({ "public.utf8-plain-text": value, "org.nspasteboard.ConcealedType": "" });
  const written = hs.pasteboard.changeCount;
  clipboardClearTimer?.stop();
  clipboardClearTimer = hs.timer.doAfter(CLIPBOARD_CLEAR_AFTER, () => {
    if (hs.pasteboard.changeCount === written) hs.pasteboard.clear();
  });
}

const OP_FIELDS = {
  password: {
    label: "パスワード",
    pick: (fields) => (fields.find((f) => f.purpose === "PASSWORD") ?? fields.find((f) => f.type === "CONCEALED"))?.value,
  },
  username: {
    label: "ユーザー名",
    pick: (fields) => (fields.find((f) => f.purpose === "USERNAME") ?? fields.find((f) => f.id === "username"))?.value,
  },
  otp: {
    label: "ワンタイムパスワード",
    pick: (fields) => fields.find((f) => f.type === "OTP")?.totp,
  },
};

function copyOpField(item, kind) {
  const field = OP_FIELDS[kind];
  runOp(
    ["item", "get", item.itemId, "--account", item.account, "--format", "json", "--reveal"],
    "[.fields[]? | {type, purpose, id, value, totp}]",
  )
    .then((fields) => {
      const value = field.pick(fields);
      if (!value) {
        notify(`${item.text} に${field.label}がありません`);
        return;
      }
      copySecret(value);
      opRecent = [item, ...opRecent.filter((r) => r.id !== item.id)].slice(0, 10);
      notify(`🔑 ${field.label}をコピーしました`);
    })
    .catch((e) => notify(`1Password: ${opErrorMessage(e)}`));
}

const vault = hs.chooser.create();
vault.placeholder = "1Password — ⏎ password · ⇧⏎ username · ⌘⏎ one-time password";
// Same matching and ranking as the launcher. An empty query lists recent copies.
vault.setChoices((query) => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const all = [...opItemsByAccount.values()].flat();
  const status =
    opLoading || opError
      ? [
          {
            text: opError ? `1Password: ${opError}` : "Loading 1Password items…",
            subText: opError ? "Open 1Password and check that CLI integration is on" : "",
            image: opIcon,
            valid: false,
            contextMenu: false,
          },
        ]
      : [];
  if (words.length === 0) return [...status, ...opRecent];
  const rank = (c) => (c.textLower.startsWith(words[0]) ? 0 : 1);
  const matches = all
    .filter((c) => words.every((w) => c.haystack.includes(w)))
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, 50);
  return [...matches, ...status];
});
// Like the launcher: Esc keeps the query, copying something clears it.
vault.onSelect = (item) => {
  if (!item) return;
  vault.query = "";
  const mods = hs.eventtap.currentModifiers();
  copyOpField(item, mods.includes("cmd") ? "otp" : mods.includes("shift") ? "username" : "password");
};
vault.contextMenu = [
  { title: "Copy Password", kind: "password" },
  { title: "Copy Username", kind: "username" },
  { title: "Copy One-Time Password", kind: "otp" },
];
vault.onContextMenuSelect = (item, menuItem) => {
  vault.hide();
  vault.query = "";
  copyOpField(item, menuItem.kind);
};

function openVault(screen) {
  if (Date.now() >= opRefreshAt) refreshOpItems();
  placeChooser(vault, screen);
  vault.show();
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
  if (item.prompt) {
    // Once the launcher has finished closing; cancelling goes back to the window
    // the launcher was opened over.
    const [target, links, mode] = [launcherTarget, launcherQuicklinks.links, launcherMode];
    return void hs.timer.doAfter(0, () => promptQuicklink(item, links, mode, () => target?.focus()));
  }
  if (item.url) return void openURLInProfile(item.url, item.profile);
  // No input and no fallback: reopen once the launcher has finished closing,
  // with the keyword typed in.
  hs.timer.doAfter(0, () => {
    launcher.query = item.prefill;
    openLauncher();
  });
};

const LAUNCHER_WIDTH = 750;

// Left alone, a chooser stays on whichever screen it was first created on and
// sizes itself as a fraction of the main screen's width, so place it explicitly
// in the upper part of the given screen. Its height follows the rows.
function placeChooser(chooser, screen) {
  if (!screen) return;
  const f = screen.frame;
  const w = Math.min(LAUNCHER_WIDTH, f.w - 40);
  chooser.frame = new HSRect(f.x + (f.w - w) / 2, f.y + f.h * 0.22, w, 1);
}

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

hs.hotkey.bind([], "f19", openLauncher); // Option+Space, via Karabiner
hs.hotkey.bind(MOD_CMD, "space", openLauncher); // fallback when Karabiner isn't running

// --- Direct hotkeys -----------------------------------------------------------

for (const c of COMMANDS.filter((c) => c.hotkey)) {
  hs.hotkey.bind(c.hotkey[0], c.hotkey[1], () => c.run(hs.window.focusedWindow()));
}
