// Windows VMs from the launcher: start, suspend, stop or delete one of the VMs
// bin/winvm makes, or make a new one. bin/winvm does the work and refuses what
// it can't do (a third running VM, a golden past its lifetime); its message
// shows in an alert. Some actions take minutes, a new VM about two, so each
// one reports when it has finished, and the list shows the VM as busy until
// then.

const { notify, placeChooser } = require("./common");
const { bringHammerspoonToFront } = require("./front");

const WINVM = `${hs.fs.homeDirectory()}/dotfiles/bin/winvm`;
const FUSION = "com.vmware.fusion";
const STATE_LABELS = { running: "実行中", suspended: "一時停止中", off: "電源オフ" };
// What was chosen and what winvm said, since alerts are gone in seconds and a
// new VM's progress takes minutes.
const LOG = `${hs.fs.homeDirectory()}/Library/Logs/winvm-launcher.log`;

function log(message) {
  hs.fs.append(LOG, `${new Date().toISOString()} ${message.trimEnd()}\n`);
}

let vms = []; // the last listing: { name, state, days }
let loading = null;
let loadError = null;
const busy = new Map(); // VM name → what is being done to it

// winvm's message: the last line of its stderr, without the "winvm: " prefix.
function winvmError(e) {
  const lines = (e.stderr || e.message || String(e)).trim().split("\n");
  return lines[lines.length - 1].replace(/^winvm: /, "");
}

function loadVMs() {
  if (loading) return;
  loading = hs.task
    .runAsync(WINVM, ["ls", "--tsv"], { timeout: 30 })
    .then((r) => {
      vms = r.stdout
        .split("\n")
        .filter(Boolean)
        .map((line) => {
          const [name, state, days] = line.split("\t");
          return { name, state, days: Number(days) };
        });
      loadError = null;
    })
    .catch((e) => {
      loadError = winvmError(e);
      log(`winvm ls --tsv failed: ${e.stderr || e.message}`);
    })
    .finally(() => {
      loading = null;
      chooser.refreshChoices();
    });
}

// No timeout: killing winvm partway would leave a half-made VM, and winvm gives
// up by itself on a guest that doesn't answer. With `doing` null it runs
// quietly.
function runWinvm(name, args, doing, done) {
  if (doing) {
    busy.set(name, doing);
    notify(`🪟 ${name}: ${doing}…`, 2);
  }
  log(`winvm ${args.join(" ")}`);
  return hs.task
    .runAsync(WINVM, args)
    .then((r) => {
      log(`winvm ${args.join(" ")}: done\n${r.stderr}`);
      if (done) notify(`🪟 ${done}`, 3);
      return true;
    })
    .catch((e) => {
      log(`winvm ${args.join(" ")}: failed (${e.reason ?? e.exitCode})\n${e.stderr || e.message}`);
      notify(`🪟 ${name}: ${winvmError(e)}`, 8);
      return false;
    })
    .finally(() => {
      busy.delete(name);
      if (chooser.isVisible) loadVMs();
    });
}

// Fusion keeps the window of a VM deleted under it, showing it powered off.
function closeFusionWindow(name) {
  for (const w of hs.application.matchingBundleID(FUSION)?.allWindows ?? []) {
    if (w.title === name) w.close();
  }
}

// Cancel is the default button, so a second Return doesn't delete.
async function confirmDelete(name) {
  await bringHammerspoonToFront();
  log(`asking whether to delete ${name}`);
  hs.ui
    .dialog(`Delete ${name}?`)
    .informativeText("VM とそのスナップショットをすべて削除します。元に戻せません。")
    .style("critical")
    .buttons(["Cancel", "Delete"])
    .onButton((button) => {
      log(`delete ${name}: ${button === 1 ? "Delete" : "Cancel"}`);
      if (button !== 1) return;
      runWinvm(name, ["rm", name, "-f"], "削除しています", `${name} を削除しました`).then(
        (ok) => ok && closeFusionWindow(name),
      );
    })
    .show();
}

// The names bin/winvm accepts. Capitals are lowered rather than refused.
const NAME_PATTERN = /^[a-z0-9][a-z0-9-]{0,29}$/;

// `problem` says why the last name was refused, when asking again.
async function promptNew(problem) {
  const taken = new Set([...vms.map((v) => v.name), ...busy.keys()]);
  let n = 1;
  while (taken.has(`qa${n}`)) n++;
  await bringHammerspoonToFront();
  log("asking for the new VM's name");
  hs.ui
    .textPrompt("New Windows VM")
    .informativeText(
      [problem, "名前は英小文字・数字・- で 30 文字まで（大文字は小文字にします）。2 分ほどで Fusion のウィンドウが開きます"]
        .filter(Boolean)
        .join("\n"),
    )
    .defaultText(`qa${n}`)
    .buttons(["Create", "Cancel"])
    .onButton((button, text) => {
      const name = text.trim().toLowerCase();
      log(`new VM: ${button === 0 ? `Create ${name}` : "Cancel"}`);
      if (button !== 0 || !name) return;
      if (!NAME_PATTERN.test(name)) {
        return void promptNew(`「${text.trim()}」は名前に使えません。`).catch((e) => log(`new VM: ${e?.stack ?? e}`));
      }
      runWinvm(name, ["new", name], "作成しています（2 分ほど）", `${name} ができました`);
    })
    .show();
}

// Start also brings up the window of a running VM, which is what Show does.
const ACTIONS = {
  start: {
    text: "Start",
    symbol: "play.fill",
    subText: "Fusion のウィンドウで起動",
    run: (name) => runWinvm(name, ["start", name], "起動しています", `${name} を起動しました`),
  },
  resume: {
    text: "Resume",
    symbol: "play.fill",
    subText: "一時停止したところから再開",
    run: (name) => runWinvm(name, ["start", name], "再開しています", `${name} を再開しました`),
  },
  show: {
    text: "Show",
    symbol: "macwindow",
    subText: "Fusion のウィンドウを前に出す",
    run: (name) => runWinvm(name, ["start", name], null, null),
  },
  suspend: {
    text: "Suspend",
    symbol: "pause.fill",
    subText: "メモリの中身を保存して一時停止",
    run: (name) => runWinvm(name, ["suspend", name], "一時停止しています", `${name} を一時停止しました`),
  },
  stop: {
    text: "Stop",
    symbol: "stop.fill",
    subText: "Windows をシャットダウン",
    run: (name) => runWinvm(name, ["stop", name], "シャットダウンしています", `${name} を停止しました`),
  },
  delete: {
    text: "Delete",
    symbol: "trash",
    subText: "VM とスナップショットを削除（確認あり）",
    run: (name) => confirmDelete(name),
  },
};
const OFFERS = {
  running: ["show", "suspend", "stop", "delete"],
  suspended: ["resume", "delete"],
  off: ["start", "delete"],
};
const icons = Object.fromEntries(Object.entries(ACTIONS).map(([k, a]) => [k, HSImage.fromSymbol(a.symbol)]));
const busyIcon = HSImage.fromSymbol("hourglass");
const newRow = {
  id: "new",
  action: "new",
  text: "New Windows VM",
  subText: "最新の golden から作る · 2 分ほどで Fusion のウィンドウが開く",
  image: HSImage.fromSymbol("plus"),
  haystack: "new windows vm create",
};

function vmRows(name) {
  const vm = vms.find((v) => v.name === name);
  const doing = busy.get(name);
  if (doing || !vm) {
    return [{ text: `${name}: ${doing}…`, subText: "", image: busyIcon, valid: false, haystack: name }];
  }
  const about = `${STATE_LABELS[vm.state] ?? vm.state} · 作成から ${vm.days} 日`;
  return (OFFERS[vm.state] ?? []).map((action) => {
    const a = ACTIONS[action];
    return {
      id: `${action}:${name}`,
      action,
      vm: name,
      text: `${a.text} ${name}`,
      subText: `${about} · ${a.subText}`,
      image: icons[action],
      haystack: `${a.text} ${name} ${vm.state}`.toLowerCase(),
    };
  });
}

const chooser = hs.chooser.create();
chooser.placeholder = "Windows VMs (winvm)";
// Every space-separated word must appear, as in the launcher ("qa1 st" finds
// Start and Stop qa1).
chooser.setChoices((query) => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const names = [...new Set([...vms.map((v) => v.name), ...busy.keys()])];
  const rows = [...names.flatMap(vmRows), newRow];
  const status =
    loading && vms.length === 0
      ? [{ text: "Loading Windows VMs…", subText: "", valid: false }]
      : loadError
        ? [{ text: `winvm: ${loadError}`, subText: "", valid: false }]
        : [];
  return [...rows.filter((r) => words.every((w) => r.haystack.includes(w))), ...status];
});
chooser.onSelect = (item) => {
  if (!item) return;
  chooser.query = "";
  log(`chose ${item.text}`);
  // Once the chooser has finished closing, so a dialog gets the keyboard. An
  // error in an async function would vanish without a trace, so show it.
  hs.timer.doAfter(0, () =>
    Promise.resolve()
      .then(() => (item.action === "new" ? promptNew() : ACTIONS[item.action].run(item.vm)))
      .catch((e) => {
        log(`${item.text}: ${e?.stack ?? e}`);
        notify(`🪟 ${item.text}: ${e?.message ?? e}`, 8);
      }),
  );
};

function openWinvm(screen) {
  loadVMs();
  placeChooser(chooser, screen);
  chooser.show();
}

module.exports = { openWinvm };
