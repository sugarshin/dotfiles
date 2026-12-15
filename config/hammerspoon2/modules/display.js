// External displays: mirroring, and turning the monitor's video off.

const { notify } = require("./common");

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

module.exports = { toggleMirroring, toggleExternalDisplay };
