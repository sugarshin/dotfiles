// Installed applications, for the launcher.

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

module.exports = { loadApps };
