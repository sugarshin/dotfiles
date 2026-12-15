// Pomodoro. 25 minutes of focus, then a 5-minute break, or 15 after every
// fourth focus. A break starts by itself when a focus ends; the next focus
// waits to be started from the launcher or the menu bar, so it doesn't run down
// while nobody is at the desk. The menu bar shows the time left while a session
// is on.
//
// A running phase is kept as the time it ends rather than a countdown, so it
// holds across sleep (one that ran out during sleep ends on waking), and in
// hs.userdefaults, so reloading the config doesn't lose it.

const { notify } = require("./common");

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

module.exports = { startPomodoro, togglePomodoroPause, skipPomodoro, stopPomodoro };
