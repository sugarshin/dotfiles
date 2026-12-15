// Bringing Hammerspoon to the front. A dialog such as hs.ui.textPrompt gets the
// keyboard only while Hammerspoon is the active app. macOS often refuses
// activate() on ourselves, but not a relaunch through LaunchServices; that's a
// reopen, though, which shows the Console unless Settings → Advanced → "When
// launched while running" is "Call hs.onRelaunch". So relaunch only with that
// setting, and have hs.onRelaunch ignore our own relaunch while showing the
// Console for any other, as the default setting does.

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

module.exports = { bringHammerspoonToFront };
