// Window placement. Actions take the target window explicitly: once the
// launcher has been shown, the focused window is no longer reliably the one the
// user was looking at.

// moveToScreen() keeps the window's position and size proportional to the
// screen, so a left half stays a left half on a display with a different
// resolution.
function moveToAdjacentScreen(direction, win) {
  win = win || hs.window.focusedWindow();
  const from = win && win.screen;
  if (!from) return;
  const to = direction === "next" ? from.next() : from.previous();
  if (to.uuid === from.uuid) return;
  win.moveToScreen(to);
}

// Runs fn(win, frame, screenFrame) on the given (or focused) window; whatever
// rect fn returns becomes the window's new frame.
function withWindow(win, fn) {
  win = win || hs.window.focusedWindow();
  const screen = win && win.screen;
  const frame = win && win.frame;
  if (!screen || !frame) return;
  const next = fn(win, frame, screen.frame);
  if (next) win.frame = next;
}

// Places the window at a fraction of its screen, e.g. (0, 0, 1/3, 1) is the left third.
function placeUnit(win, x, y, w, h) {
  withWindow(win, (_, __, s) => new HSRect(x, y, w, h).fromUnitRect(s));
}

// Keeps the window's size (shrunk to fit if needed) and moves it to a screen edge.
function moveToEdge(win, edge) {
  withWindow(win, (_, f, s) => {
    const w = Math.min(f.w, s.w);
    const h = Math.min(f.h, s.h);
    const x = edge === "left" ? s.x : edge === "right" ? s.x + s.w - w : Math.min(Math.max(f.x, s.x), s.x + s.w - w);
    const y = edge === "up" ? s.y : edge === "down" ? s.y + s.h - h : Math.min(Math.max(f.y, s.y), s.y + s.h - h);
    return new HSRect(x, y, w, h);
  });
}

// Same as Raycast's Reasonable Size: 60% of the screen, at most 1025x900, centered.
function reasonableSize(win) {
  withWindow(win, (_, __, s) => {
    const w = Math.min(s.w * 0.6, 1025);
    const h = Math.min(s.h * 0.6, 900);
    return new HSRect(s.x + (s.w - w) / 2, s.y + (s.h - h) / 2, w, h);
  });
}

module.exports = { moveToAdjacentScreen, withWindow, placeUnit, moveToEdge, reasonableSize };
