-- Autocmds are automatically loaded on the VeryLazy event
-- Add any additional autocmds here

-- LazyVim sets wrap + spell for markdown etc.
-- Keep wrap but disable spell only.
vim.api.nvim_create_autocmd("FileType", {
  pattern = { "markdown", "norg", "rmd", "org" },
  callback = function()
    vim.opt_local.spell = false
  end,
})

-- Glow preview in a terminal tab (ANSI colors preserved).
vim.api.nvim_create_autocmd("FileType", {
  pattern = "markdown",
  callback = function(args)
    vim.keymap.set("n", "<leader>mG", function()
      local file = vim.fn.expand("%:p")
      vim.cmd("tabnew")
      vim.fn.jobstart({ "glow", "-s", "dark", "-p", file }, { term = true })
      vim.cmd("startinsert")
    end, { buffer = args.buf, desc = "Glow (tab)" })
  end,
})

-- Reload visible files changed outside nvim in near real time.
-- LazyVim only runs checktime on FocusGained, so edits made while nvim is on screen would not show up.
-- Polling instead of fs_event: watchers lose the file when a tool saves by replacing it.
-- Buffers with unsaved changes are skipped so the conflict prompt never interrupts editing.
local reload_timer = assert(vim.uv.new_timer())
reload_timer:start(
  500,
  500,
  vim.schedule_wrap(function()
    local mode = vim.api.nvim_get_mode().mode
    if not vim.tbl_contains({ "n", "nt", "t" }, mode) or vim.fn.getcmdwintype() ~= "" then
      return
    end
    local checked = {}
    for _, win in ipairs(vim.api.nvim_list_wins()) do
      local buf = vim.api.nvim_win_get_buf(win)
      local bo = vim.bo[buf]
      if not checked[buf] and bo.buftype == "" and not bo.modified and vim.api.nvim_buf_get_name(buf) ~= "" then
        checked[buf] = true
        vim.cmd("silent! checktime " .. buf)
      end
    end
  end)
)
