# --- Homebrew (must be first - sets PATH, HOMEBREW_PREFIX, etc.) ---
eval "$(/opt/homebrew/bin/brew shellenv)"
export HOMEBREW_BUNDLE_FILE="${DOTFILES}/brewfiles/Brewfile"
# npm globals are per-Node-version under fnm, so dumping them depends on shell state.
# Node CLIs are installed as formulae instead.
export HOMEBREW_BUNDLE_DUMP_NO_NPM=1

# --- Environment ---
export LANG="en_US.UTF-8"
export EDITOR="nvim"

# --- Tool Roots ---
export PYENV_ROOT="$HOME/.pyenv"
export BUN_INSTALL="$HOME/.bun"
export PNPM_HOME="$HOME/Library/pnpm"
export ANDROID_HOME="$HOME/Library/Android/sdk"
export JAVA_HOME="/opt/homebrew/opt/openjdk@17"

# --- PATH ---
typeset -U path
path=(
  $HOME/.local/bin
  $HOME/.antigravity/antigravity/bin
  $BUN_INSTALL/bin
  $PNPM_HOME/bin
  $PYENV_ROOT/bin
  $HOME/go/bin
  /opt/homebrew/opt/postgresql@17/bin
  $JAVA_HOME/bin
  $ANDROID_HOME/emulator
  $ANDROID_HOME/platform-tools
  $HOME/bin
  $DOTFILES/bin
  $HOME/.claude/local
  $path
)
