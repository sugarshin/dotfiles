// Chrome: bookmarks of every profile, opening a URL in a profile, and moving a
// tab to a new window.

const { notify, readJSON } = require("./common");

// --- Bookmarks ----------------------------------------------------------------
// Reading Chrome's profile folder needs Full Disk Access for Hammerspoon 2 on
// macOS 27; without it every read fails with "Operation not permitted".

const CHROME_DIR = "~/Library/Application Support/Google/Chrome";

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

// --- Tabs ---------------------------------------------------------------------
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

module.exports = { chromeIcon, chromeProfiles, loadBookmarks, openInChrome, moveTabToNewWindow };
