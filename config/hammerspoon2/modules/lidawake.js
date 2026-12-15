// Awake with the lid closed. bin/lidawake does the work (see the comment
// there). This offers it in the launcher, and shows a menu bar icon while
// closing the lid won't put the Mac to sleep, so it doesn't go into a bag like
// that by mistake.

const { notify } = require("./common");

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

module.exports = { lidawake };
