// Quicklinks. Like Raycast's Quicklinks: typing "<keyword> <input>" in the
// launcher offers a URL built from the input ("pr 1234" opens that pull
// request). The links name work URLs, so they live in ~/dotfiles-private,
// symlinked to QUICKLINKS_FILE; without it there are none. It's re-read on
// every open, so edits apply without a reload.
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

const { notify, readJSON } = require("./common");
const { chromeIcon, chromeProfiles, openInChrome } = require("./chrome");
const { bringHammerspoonToFront } = require("./front");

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

module.exports = {
  loadQuicklinks,
  currentQuicklinkMode,
  nextQuicklinkMode,
  quicklinkModeLabel,
  switchQuicklinkMode,
  quicklinkStartRow,
  quicklinkRows,
  promptQuicklink,
  openURLInProfile,
};
