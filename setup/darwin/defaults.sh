#!/bin/sh

set -eux

# Keyboard
defaults write -g com.apple.keyboard.fnState -bool true
defaults write -g ApplePressAndHoldEnabled -bool false
defaults write -g InitialKeyRepeat -int 10
defaults write -g KeyRepeat -int 1
defaults write -g NSAutomaticPeriodSubstitutionEnabled -bool false
defaults write -g AppleMiniaturizeOnDoubleClick -bool false
# Pressing the Globe (fn) key on its own does nothing, so fn works purely as a modifier
# and an aborted fn chord never pops up the emoji picker or switches input source.
defaults write com.apple.HIToolbox AppleFnUsageType -int 0

# Keyboard shortcuts (System Settings > Keyboard > Keyboard Shortcuts). Each entry is
# written whole; parameters are (character, key code, modifier flags).
hotkey() {
  defaults write com.apple.symbolichotkeys AppleSymbolicHotKeys -dict-add "$1" \
    "<dict><key>enabled</key><$2/><key>value</key><dict><key>type</key><string>standard</string><key>parameters</key><array><integer>$3</integer><integer>$4</integer><integer>$5</integer></array></dict></dict>"
}
# Cmd+Space: select the previous input source (default Ctrl+Space). "Previous" is the one
# used last, so with two sources it toggles like Cmd+Tab. Ctrl+Option+Space keeps the default
# "next source in Input menu".
hotkey 60 true 32 49 1048576
# Show Spotlight search: off, so Cmd+Space reaches the input source switch above.
hotkey 64 false 32 49 1048576
# Turn Dock hiding on/off (Option+Cmd+D): off.
hotkey 52 false 100 2 1572864

# Japanese input (Kotoeri): live conversion, predictive candidates and typo correction off
defaults write com.apple.inputmethod.Kotoeri JIMPrefLiveConversionKey -bool false
defaults write com.apple.inputmethod.Kotoeri JIMPrefPredictiveCandidateKey -bool false
defaults write com.apple.inputmethod.Kotoeri JIMPrefAutocorrectionKey -bool false

# Dock
defaults write com.apple.dock autohide -bool true
defaults write com.apple.dock tilesize -int 16
defaults write com.apple.dock orientation -string right

# Finder
defaults write com.apple.finder AppleShowAllFiles -bool true
defaults write -g AppleShowAllExtensions -bool true
defaults write com.apple.finder FXPreferredViewStyle -string clmv
# Remove items from the Trash after 30 days
defaults write com.apple.finder FXRemoveOldTrashItems -bool true

# Trackpad. System Settings keeps gesture keys in both the built-in and the Magic Trackpad
# domain and mirrors them under -currentHost NSGlobalDomain; write all three.
# Three-finger drag needs every three-finger swipe off. System Settings moves those gestures
# to four fingers when drag is turned on, but defaults write does not, so a fresh Mac would
# keep the three-finger swipes fighting the drag. Switching Spaces and Mission Control stay
# on their four-finger defaults.
for domain in com.apple.AppleMultitouchTrackpad com.apple.driver.AppleBluetoothMultitouch.trackpad; do
  defaults write "$domain" TrackpadThreeFingerDrag -bool true
  defaults write "$domain" TrackpadThreeFingerHorizSwipeGesture -int 0
  defaults write "$domain" TrackpadThreeFingerVertSwipeGesture -int 0
done
defaults -currentHost write -g com.apple.trackpad.threeFingerDragGesture -bool true
defaults -currentHost write -g com.apple.trackpad.threeFingerHorizSwipeGesture -int 0
defaults -currentHost write -g com.apple.trackpad.threeFingerVertSwipeGesture -int 0
defaults write com.apple.dock showAppExposeGestureEnabled -bool true
# "Show Desktop" gesture (spread thumb and three fingers): off
defaults write com.apple.dock showDesktopGestureEnabled -bool false
# Click: light pressure, silent clicking, Force Click and haptic feedback off
defaults write com.apple.AppleMultitouchTrackpad FirstClickThreshold -int 0
defaults write com.apple.AppleMultitouchTrackpad SecondClickThreshold -int 0
defaults write com.apple.AppleMultitouchTrackpad ActuationStrength -int 0
defaults write com.apple.AppleMultitouchTrackpad ForceSuppressed -bool true
defaults write com.apple.AppleMultitouchTrackpad ActuateDetents -int 0
defaults write -g com.apple.trackpad.forceClick -bool false

# Hot corners: top-left = Desktop (4), bottom-right = none (1; the default is Quick Note)
defaults write com.apple.dock wvous-tl-corner -int 4
defaults write com.apple.dock wvous-tl-modifier -int 0
defaults write com.apple.dock wvous-br-corner -int 1
defaults write com.apple.dock wvous-br-modifier -int 0

# Windows tiled by macOS (dragged to a screen edge, fn+Ctrl+arrows) sit edge to edge with
# no margins. Hammerspoon's window commands size windows themselves and ignore this.
defaults write com.apple.WindowManager EnableTiledWindowMargins -bool false

# Menu bar: clock with seconds, battery percentage
defaults write com.apple.menuextra.clock ShowSeconds -bool true
defaults -currentHost write com.apple.controlcenter BatteryShowPercentage -bool true

# Chrome: tab navigation on Cmd+Ctrl+[ / ] (matches cmux worktree switching).
# Menu titles must match Chrome's ja UI exactly. Requires a Chrome restart.
# -string is required: defaults parses a bare @^] as plist syntax and errors out.
defaults write com.google.Chrome NSUserKeyEquivalents -dict-add "次のタブを選択" -string "@^]"
defaults write com.google.Chrome NSUserKeyEquivalents -dict-add "前のタブを選択" -string "@^["

# Chrome: vertical tabs on Cmd+Ctrl+E, matching cmux's toggleSidebar and neo-tree's
# <leader>e. The default Shift+Cmd+L never reaches the menu because extension commands take
# priority over menu accelerators (1Password "lock" on Default/Profile 1, Google Translate
# on Profile 8). Cmd+Ctrl+T was tried first but Google Meet binds it to "start presenting"
# and swallows the key on its own tab; Meet's shortcuts are hard-coded and cannot be
# disabled, so keep off its Cmd+Ctrl set (T/C/P/H/M/K/J).
defaults write com.google.Chrome NSUserKeyEquivalents -dict-add "垂直タブを閉じる" -string "@^e"

# MonitorControl: read the monitor's real brightness/contrast/volume over DDC on launch
# instead of assuming defaults (0 = do nothing, 1 = write saved values, 2 = read).
# Takes effect on the next MonitorControl launch.
defaults write app.monitorcontrol.MonitorControl startupAction -int 2
# Volume keys step by 1% instead of 1/16 (6.25%); Option+Shift+volume flips back to the coarse step.
defaults write app.monitorcontrol.MonitorControl useFineScaleVolume -bool true
# Brightness keys adjust the display holding the focused window, so switching windows from
# the keyboard also switches the target. The default (unset) follows the mouse pointer, which
# a keyboard window switch leaves behind.
defaults write app.monitorcontrol.MonitorControl multiKeyboardBrightness -int 2
# Volume keys adjust the display whose name matches the current audio output (e.g. DELL S2725QC
# over DisplayPort), wherever the pointer or focus is; volume has no focus option. The default
# (unset) follows the mouse pointer, so with the pointer on the built-in screen the keys were
# swallowed and did nothing. Outputs macOS can drive itself (built-in speakers, AirPods) match
# no display, so their keys stay with macOS. The match is built at launch: restart MonitorControl.
defaults write app.monitorcontrol.MonitorControl multiKeyboardVolume -int 2

# Apply. Keyboard shortcuts reload without logging out; Dock and Finder restart. Trackpad,
# input and menu bar settings take effect at the next login.
/System/Library/PrivateFrameworks/SystemAdministration.framework/Resources/activateSettings -u
killall Dock
killall Finder
