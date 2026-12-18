-- Migrated from Ghostty (~/.config/ghostty/config)

-- ~/.config/ghostty/config:13 keybind = cmd+shift+z=toggle_split_zoom
rex.bind("shift+cmd+z", "pane.zoom")

-- Cmd+Ctrl+[ / ]: go to the previous / next tab
rex.bind("ctrl+cmd+[", "client.tab.previous")
rex.bind("ctrl+cmd+]", "client.tab.next")

-- Cmd+Option+h/j/k/l: focus the pane to the left / below / above / right
rex.bind("alt+cmd+h", "pane.focus.left")
rex.bind("alt+cmd+j", "pane.focus.down")
rex.bind("alt+cmd+k", "pane.focus.up")
rex.bind("alt+cmd+l", "pane.focus.right")

-- Cmd+Shift+Option+h/j/k/l: swap with the pane to the left / below / above / right
rex.bind("shift+alt+cmd+h", "pane.move.left")
rex.bind("shift+alt+cmd+j", "pane.move.down")
rex.bind("shift+alt+cmd+k", "pane.move.up")
rex.bind("shift+alt+cmd+l", "pane.move.right")

-- Cmd+Shift+Option+arrows: resize the pane
rex.bind("shift+alt+cmd+left", "pane.resize", { direction = "left" })
rex.bind("shift+alt+cmd+down", "pane.resize", { direction = "down" })
rex.bind("shift+alt+cmd+up", "pane.resize", { direction = "up" })
rex.bind("shift+alt+cmd+right", "pane.resize", { direction = "right" })

-- Cmd+Shift+r: rename the tab
rex.bind("shift+cmd+r", "client.tab.rename")

-- Cmd+Shift+Option+r: rename the session
rex.bind("shift+alt+cmd+r", "session.rename")

-- Cmd+Ctrl+u: mark the focused tab as unread
rex.bind("ctrl+cmd+u", "client.tab.unread", { unread = true })

-- Cmd+Ctrl+e: toggle the sidebar
rex.bind("ctrl+cmd+e", "client.sidebar.toggle")

-- Cmd+Ctrl+p / s: group the sidebar's Activity view by priority (blocked first)
-- or by session. Cmd+. shows or hides the Activity view itself.
rex.bind("ctrl+cmd+p", "client.sidebar.activity.by_priority")
rex.bind("ctrl+cmd+s", "client.sidebar.activity.by_session")

-- Scroll the pane, unless a full-screen app (Claude Code, nvim, less, ...) owns
-- the screen. Rex can't scroll the alternate screen, so there the key is passed
-- through and the app scrolls itself (see ~/.claude/keybindings.json).
local function in_alternate_screen(ctx)
  local ok, res = pcall(rex.block.call, "com.superlogical.terminal", "modes",
    { block_id = ctx.block_id })
  return ok and type(res) == "table" and res.screen == "alternate"
end

rex.action{
  name = "scroll_or_pass_key",
  title = "Scroll Pane or Pass Key to App",
  description = "Scrolls the pane, or sends the key to a full-screen app.",
  category = "Pane",
  args = { key = "string", lines = "number?", pages = "number?" },
  repeats = true,
  run = function(ctx, args)
    if in_alternate_screen(ctx) then
      rex.client.queue("pane.send_key", { key = args.key })
    elseif args.pages then
      rex.client.queue("client.scroll.pages", { count = args.pages })
    else
      rex.client.queue("client.scroll.lines", { count = args.lines })
    end
  end,
}

-- Ctrl+Shift+j/k: scroll the pane down / up by 3 lines
rex.bind("ctrl+shift+j", "scroll_or_pass_key", { key = "ctrl+shift+j", lines = 3 })
rex.bind("ctrl+shift+k", "scroll_or_pass_key", { key = "ctrl+shift+k", lines = -3 })

-- Ctrl+Shift+d/u: scroll the pane down / up by half a page
rex.bind("ctrl+shift+d", "scroll_or_pass_key", { key = "ctrl+shift+d", pages = 0.5 })
rex.bind("ctrl+shift+u", "scroll_or_pass_key", { key = "ctrl+shift+u", pages = -0.5 })

-- Ctrl+h/j/k/l: arrow keys in Claude Code, unchanged everywhere else (zsh, nvim,
-- ...). Claude Code can't do this itself: it has no cursor-movement action to
-- bind, and it reserves ctrl+h. Karabiner does the same outside terminal apps.
local function in_claude_code(ctx)
  local ok, res = pcall(rex.block.call, "com.superlogical.terminal", "process",
    { block_id = ctx.block_id })
  return ok and type(res) == "table" and type(res.foreground) == "table"
    and res.foreground.name == "claude"
end

rex.action{
  name = "arrow_in_claude_code",
  title = "Send Arrow Key to Claude Code",
  description = "Sends an arrow key to Claude Code, or the original key to any other app.",
  category = "Pane",
  args = { key = "string", arrow = "string" },
  repeats = true,
  run = function(ctx, args)
    rex.client.queue("pane.send_key", { key = in_claude_code(ctx) and args.arrow or args.key })
  end,
}

rex.bind("ctrl+h", "arrow_in_claude_code", { key = "ctrl+h", arrow = "left" })
rex.bind("ctrl+j", "arrow_in_claude_code", { key = "ctrl+j", arrow = "down" })
rex.bind("ctrl+k", "arrow_in_claude_code", { key = "ctrl+k", arrow = "up" })
rex.bind("ctrl+l", "arrow_in_claude_code", { key = "ctrl+l", arrow = "right" })
