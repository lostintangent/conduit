import { resolveColor } from "@/utils/theme";
import { UserSettings } from "@features/settings/model";
import { updateTerminalSessionProperty } from "@features/workbench/client/actions/pane";
import {
  TerminalClient,
  type TerminalClientOptions,
  TerminalView,
  type TerminalProgress,
  type TerminalTheme,
} from "thrush";
import * as stateTracker from "./stateTracker";
import { broadcastTerminalInput } from "./synchronizeInput";

const api = window.conduit;

// VS Code-matched ANSI color palettes for terminal output, in ANSI order.
// These ensure that CLI tools using ANSI colors render with
// the same brightness/contrast as VS Code's integrated terminal.
// prettier-ignore
const DARK_ANSI_COLORS = [
  "#000000", "#cd3131", "#0dbc79", "#e5e510", "#2472c8", "#bc3fbc", "#11a8cd", "#e5e5e5",
  "#666666", "#f14c4c", "#23d18b", "#f5f543", "#3b8eea", "#d670d6", "#29b8db", "#e5e5e5",
];

// prettier-ignore
const LIGHT_ANSI_COLORS = [
  "#000000", "#cd3131", "#107c10", "#949800", "#0451a5", "#bc05bc", "#0598bc", "#555555",
  "#666666", "#cd3131", "#14ce14", "#b5ba00", "#0451a5", "#bc05bc", "#0598bc", "#a5a5a5",
];

function getTerminalTheme(): TerminalTheme {
  const foreground = resolveColor("foreground");
  const selection = resolveColor("selection");
  return {
    foreground,
    background: resolveColor("background"),
    cursor: foreground,
    selection,
    match: selection,
    currentMatch: resolveColor("accent"),
    ansi:
      document.documentElement.dataset.theme === "light"
        ? LIGHT_ANSI_COLORS
        : DARK_ANSI_COLORS,
  };
}

/** The font sizes a terminal draws at, as Thrush throws outside them */
export const FONT_SIZES = { min: 6, max: 96 };

/** The font size a terminal draws at for the size asked for */
export function drawableFontSize(size: number) {
  return Math.min(FONT_SIZES.max, Math.max(FONT_SIZES.min, size));
}

/** Draws a terminal at a font size, which remeasures it only if it changed */
export function setFontSize(view: TerminalView, size: number) {
  const fontSize = drawableFontSize(size);
  if (view.fontSize !== fontSize) view.fontSize = fontSize;
}

/** Follows a terminal's link, in a new pane when `newPane` is set */
export type LinkHandler = (url: string, newPane: boolean) => void;

/** The terminal a client hands its PTY, which main's output and sizes go to */
type Terminal = Parameters<NonNullable<TerminalClientOptions["pty"]>>[0];

export type TerminalEntry = {
  view: TerminalView;
  // The element the view fills, which moves between panes with it
  element: HTMLElement;
  // Set once the view first fits, which opens the session's PTY
  terminal?: Terminal;
  // Called when the terminal refits to a new size, though not on its first fit
  onResize?: (cols: number, rows: number) => void;
  // Follows a link, which otherwise opens in the default browser
  onLink?: LinkHandler;
  // Called with find's match count and current match, counting from the newest
  onMatches?: (count: number, current: number) => void;
};

// The OSC 9;4 states the tab shows, by Thrush's name for them
const PROGRESS_STATES: Record<TerminalProgress["state"], number> = {
  normal: 1,
  error: 2,
  indeterminate: 3,
  paused: 4,
};

/** The path in a shell's OSC 7 URL, such as file://host/Users/me/a%20b */
function workingDirectory(url: string): string | undefined {
  try {
    const { protocol, pathname } = new URL(url);
    return protocol === "file:" ? decodeURIComponent(pathname) : undefined;
  } catch {
    return undefined;
  }
}

// Each session's terminal view, which moves with its pane as the pane moves
// between tabs, quick panes and hyper terminals.
const entries = new Map<string, TerminalEntry>();

// Output for every session arrives on one `terminal.on("data")` listener and
// is dispatched here by session, so each chunk crosses contextBridge once
// however many terminals are open.
let dataSubscription: (() => void) | undefined;
let resizeSubscription: (() => void) | undefined;

function subscribeToOutput() {
  dataSubscription ??= api.terminal.on("data", ({ sessionId, data }) => {
    const entry = entries.get(sessionId);
    // Nothing shows this session anymore, so its shell shouldn't wait on it.
    if (!entry) return acknowledge(sessionId, data.length);

    // A terminal parses what it's written before returning. Main holds a
    // shell's output until the view first fits and opens the PTY.
    entry.terminal?.write(encoder.encode(data));
    acknowledge(sessionId, data.length);
    stateTracker.notifyDataReceived(sessionId);
  });
  // A terminal takes a new size where its PTY did in the output, so what the
  // shell wrote for the old size draws at the old size. A prompt zsh laid out
  // on two rows but drawn on one made its redraw for the new size go up a row
  // too far. So it takes each size as it arrives, even one nobody asked for,
  // like the size a restored shell printed its output at.
  resizeSubscription ??= api.terminal.on(
    "resized",
    ({ sessionId, cols, rows }) =>
      entries.get(sessionId)?.terminal?.resize(cols, rows),
  );
}

// Main pauses a shell whose output gets too far ahead of what the terminal has
// parsed. Parsed output is acknowledged in batches of at least ACK_CHARS,
// which stays under main's low watermark so a paused shell always resumes.
const ACK_CHARS = 5_000;
const unacknowledged = new Map<string, number>();

function acknowledge(sessionId: string, chars: number) {
  const total = (unacknowledged.get(sessionId) ?? 0) + chars;
  if (total < ACK_CHARS) {
    unacknowledged.set(sessionId, total);
    return;
  }
  unacknowledged.delete(sessionId);
  api.terminal.ack(sessionId, total);
}

// Main sends output less often for a session whose terminal is off screen,
// like one in a hidden tab, whose pane has no layout.
const sessionByElement = new WeakMap<Element, string>();
let onScreen: IntersectionObserver | undefined;

function observeVisibility(sessionId: string, element: Element) {
  sessionByElement.set(element, sessionId);
  onScreen ??= new IntersectionObserver((changes) => {
    for (const { target, isIntersecting } of changes) {
      const sessionId = sessionByElement.get(target);
      if (sessionId) api.terminal.setVisible(sessionId, isIntersecting);
    }
  });
  onScreen.observe(element);
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/**
 * Gets a session's terminal view, creating it the first time a pane shows the
 * session.
 *
 * @param sessionId The ID of the terminal session
 * @param userSettings The user settings to configure the terminal with
 * @param fontSize A font size that overrides the user's
 */
export function getOrCreate(
  sessionId: string,
  userSettings: UserSettings,
  fontSize = userSettings.terminalFontSize,
): TerminalEntry {
  const existing = entries.get(sessionId);
  if (existing) return existing;

  const element = document.createElement("div");
  element.className = "terminal-view";
  // The view fits its grid inside this padding. Text starts 8px in on the left,
  // in line with the tab under it, and the right keeps Thrush's 12px for its
  // scrollbar.
  element.style.cssText =
    "width: 100%; height: 100%; padding: 8px 12px 10px 8px";
  // A key the view sent to the shell stops here, so an Escape for vim doesn't
  // also close a quick pane, and a Ctrl key doesn't also run an app command
  element.addEventListener("keydown", (event) => {
    if (event.defaultPrevented) event.stopPropagation();
  });

  let cwd: string | undefined;
  // Main starts and closes the shell, and this connects its PTY to the view
  const client = new TerminalClient({
    // The view's first fit sizes the PTY, which is when main sends the output
    // it kept, and a restored shell starts at its saved size rather than
    // 80x24. The terminal takes each size once main says the PTY has.
    pty: (terminal) => {
      entry.terminal = terminal;
      api.terminal.resize(sessionId, terminal.columns, terminal.rows);
      return {
        // What a person types and pastes, and the terminal's replies
        write: (bytes) => {
          const input = decoder.decode(bytes);
          // Suppress echo detection for this terminal's upcoming output.
          // See also: synchronizeInput.ts which does the same for broadcast targets.
          stateTracker.notifyUserInput(sessionId);
          api.terminal.input(sessionId, input);
          broadcastTerminalInput(sessionId, input);
        },
        // The view's later fits
        resize: (cols, rows) => {
          api.terminal.resize(sessionId, cols, rows);
          entry.onResize?.(cols, rows);
        },
        close: () => api.terminal.close(sessionId),
      };
    },
    // An empty title asks for the app's own, which the pane already shows
    onTitle: (title) => {
      if (title) updateTerminalSessionProperty(sessionId, { title });
    },
    onWorkingDirectory: (url) => {
      const path = workingDirectory(url);
      if (!path || path === cwd) return;
      cwd = path;
      updateTerminalSessionProperty(sessionId, { cwd });
    },
    onProgress: (progress) =>
      stateTracker.updateProgressState(
        sessionId,
        progress ? PROGRESS_STATES[progress.state] : 0,
        progress?.percent ?? 0,
      ),
  });
  const view = new TerminalView({
    element,
    client,
    fontFamily: userSettings.terminalFontFamily,
    fontSize: drawableFontSize(fontSize),
    // Rows as close as the font allows, as xterm set them
    lineHeight: 1,
    theme: getTerminalTheme(),
    showsKeyRow: false,
    // Thrush only follows a link while Cmd is held, or on a middle click
    onLink: (url, event) => {
      if (entry.onLink) entry.onLink(url, event.shiftKey);
      else api.workbench.openExternal(url);
    },
    onMatches: (count, current) => entry.onMatches?.(count, current),
  });

  // The e2e suite reads what a terminal shows through its element, since the
  // view draws it on a canvas
  Object.assign(element, { terminalView: view });

  const entry: TerminalEntry = { view, element };
  entries.set(sessionId, entry);
  stateTracker.trackSession(sessionId);
  subscribeToOutput();
  return entry;
}

/** Shows a session's terminal in a pane's container, keeping its scrollback */
export function attach(sessionId: string, container: HTMLElement) {
  const entry = entries.get(sessionId);
  if (!entry || entry.element.parentElement === container) return;

  container.append(entry.element);
  // Mounting again keeps the view's scroll position across the move
  entry.view.mount(entry.element);
  observeVisibility(sessionId, entry.element);
}

/** Ends a session's shell as a person closes its pane, and lets go of its view */
export function closeSession(sessionId: string) {
  const entry = entries.get(sessionId);
  // A client closes the PTY it opened, and only that one, so main closes a
  // shell no view showed yet, like one in a tab that never showed
  if (entry?.terminal) entry.view.client.close();
  else api.terminal.close(sessionId);
  release(sessionId);
}

/** Lets go of a session's terminal view, once its shell exited by itself */
export function disposeSession(sessionId: string) {
  // So its client doesn't close the PTY again
  entries.get(sessionId)?.terminal?.close();
  release(sessionId);
}

function release(sessionId: string) {
  const entry = entries.get(sessionId);
  if (!entry) return;

  onScreen?.unobserve(entry.element);
  entry.view.dispose();
  entries.delete(sessionId);
  unacknowledged.delete(sessionId);
  stateTracker.untrackSession(sessionId);
}

/**
 * The last `lines` lines of a terminal session's history and screen as plain
 * text, for the CLI and prompt mode, or null when no pane shows the session.
 */
export function readSession(sessionId: string, lines = Infinity) {
  return entries.get(sessionId)?.view.text(lines) ?? null;
}

/**
 * Update terminal theme for all active terminals
 * Called when the app theme changes
 */
export function updateTerminalThemes() {
  const theme = getTerminalTheme();
  entries.forEach((entry) => {
    entry.view.theme = theme;
  });
}

/** Applies the user's terminal font to every terminal, as they edit it */
export function updateTerminalFonts(fontFamily: string, fontSize: number) {
  entries.forEach(({ view }) => {
    view.fontFamily = fontFamily;
    setFontSize(view, fontSize);
  });
}
