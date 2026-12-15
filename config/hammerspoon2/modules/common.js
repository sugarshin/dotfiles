// Helpers shared by the other modules.

const MOD = ["ctrl", "alt"];
const MOD_CMD = ["ctrl", "alt", "cmd"];

function notify(message, seconds = 1) {
  hs.ui.alert(message).duration(seconds).show();
}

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

module.exports = { MOD, MOD_CMD, notify, readJSON, placeChooser };
