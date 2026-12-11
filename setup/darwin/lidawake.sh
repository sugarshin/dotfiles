#!/bin/sh

set -eux

# bin/lidawake keeps the Mac awake with the lid closed. Let it run the three
# pmset commands it needs as root without a password, and have launchd run
# `lidawake tick` every 30 seconds and at login (which also clears a
# disablesleep left over from before a restart). Needs sudo.
DOTFILES=$(cd "$(dirname "$0")/../.." && pwd)
LABEL=local.dotfiles.lidawake
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
SUDOERS=/etc/sudoers.d/lidawake

tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
echo "$(id -un) ALL=(root) NOPASSWD: /usr/bin/pmset -a disablesleep 0, /usr/bin/pmset -a disablesleep 1, /usr/bin/pmset sleepnow" >"$tmp"
# A broken file in sudoers.d breaks sudo itself, so check before installing.
/usr/sbin/visudo -cf "$tmp"
sudo install -m 0440 -o root -g wheel "$tmp" "$SUDOERS"

mkdir -p "$(dirname "$PLIST")" "$HOME/Library/Logs"
cat >"$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>$DOTFILES/bin/lidawake</string>
    <string>tick</string>
  </array>
  <key>StartInterval</key>
  <integer>30</integer>
  <key>RunAtLoad</key>
  <true/>
  <key>StandardOutPath</key>
  <string>$HOME/Library/Logs/lidawake.log</string>
  <key>StandardErrorPath</key>
  <string>$HOME/Library/Logs/lidawake.log</string>
</dict>
</plist>
EOF
plutil -lint "$PLIST"

# bootstrap fails while the agent is loaded, so unload it first.
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
