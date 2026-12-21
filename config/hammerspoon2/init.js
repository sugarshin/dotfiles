// Hammerspoon 2 config (replaces Raycast): a launcher that searches commands,
// apps and Chrome bookmarks in one list and opens quicklinks, plus direct
// hotkeys for the most used commands.
//
// Each feature lives in its own file under modules/; this file only binds the
// hotkeys. setup/dotfiles.sh symlinks this file and modules/ into
// ~/.config/Hammerspoon2, because require() resolves "./" against that
// directory, not against where the symlink points.
// API reference: https://www.hammerspoon.org/2 (or run hs.docs.show() in the console).
//
// macOS 15+ refuses global hotkeys whose only modifiers are Option or
// Option+Shift, so every binding here includes Ctrl or Cmd, and Option+Space
// reaches the launcher only because Karabiner rewrites it to F19.

const { MOD_CMD } = require("./modules/common");
const { COMMANDS, openLauncher } = require("./modules/launcher");

hs.hotkey.bind([], "f19", openLauncher); // Option+Space, via Karabiner
hs.hotkey.bind(MOD_CMD, "space", openLauncher); // fallback when Karabiner isn't running

// --- Direct hotkeys -----------------------------------------------------------

for (const c of COMMANDS.filter((c) => c.hotkey)) {
  hs.hotkey.bind(c.hotkey[0], c.hotkey[1], () => c.run(hs.window.focusedWindow()));
}
