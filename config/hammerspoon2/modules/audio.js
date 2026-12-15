// Audio output switching.

const { notify } = require("./common");

// Cycles through the MacBook speakers, the external display's audio and
// Bluetooth headphones, in that order, skipping whichever isn't connected.
// Matches on transport type, not device name, so it works with any monitor or
// headphones and any system language. Virtual devices (e.g. Zoom's) are left out.
const OUTPUT_ORDER = [["built-in"], ["display-port", "hdmi"], ["bluetooth", "bluetooth-le"]];

function cycleAudioOutput() {
  const rank = (d) => OUTPUT_ORDER.findIndex((types) => types.includes(d.transportType));
  const outputs = hs.audiodevice
    .allOutputDevices()
    .filter((d) => rank(d) >= 0)
    .sort((a, b) => rank(a) - rank(b));
  const current = hs.audiodevice.defaultOutputDevice();
  // An output outside the cycle (or none) counts as index -1, so the next one is the first.
  const index = outputs.findIndex((d) => current && d.uid === current.uid);
  const target = outputs[(index + 1) % outputs.length];
  if (!target || target.uid === current?.uid) {
    notify("切り替え先の出力デバイスがありません");
    return;
  }
  if (target.setDefaultOutputDevice()) notify(`🔊 ${target.name}`);
}

module.exports = { cycleAudioOutput };
