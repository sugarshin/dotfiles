// 1Password. Copies an item's password, username or one-time password with the
// 1Password CLI, like Raycast's 1Password extension. `op` unlocks with Touch ID
// only while 1Password's Settings → Developer → "Integrate with 1Password CLI"
// is on.
//
// Listing every item takes 5–15 seconds per account, so the list (titles,
// usernames and URLs, no secrets) is kept in memory and refreshed in the
// background. It's first read when the search is opened, not at config load, so
// a reload doesn't ask for Touch ID. A secret is fetched only for the item
// chosen, and goes straight to the clipboard.

const { notify, placeChooser } = require("./common");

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
// 1.0.0-beta.10) drops any chunk of output that ends partway through a multi-byte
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

module.exports = { openVault };
