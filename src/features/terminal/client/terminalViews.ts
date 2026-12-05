import { resolveColor } from "@/utils/theme";
import { UserSettings } from "@features/settings/model";
import { updateTerminalSessionProperty } from "@features/workbench/client/actions/pane";
import {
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
  return {
    foreground,
    background: resolveColor("background"),
    cursor: foreground,
    selection: resolveColor("selection"),
    ansi:
      document.documentElement.dataset.theme === "light"
        ? LIGHT_ANSI_COLORS
        : DARK_ANSI_COLORS,
  };
}

/** Follows a terminal's link, in a new pane when `newPane` is set */
export type LinkHandler = (url: string, newPane: boolean) => void;

export type TerminalEntry = {
  view: TerminalView;
  // The element the view fills, which moves between panes with it
  element: HTMLElement;
  // Called when the terminal refits to a new size, though not on its first fit
  onResize?: (cols: number, rows: number) => void;
  // Follows a link, which otherwise opens in the default browser
  onLink?: LinkHandler;
  // Called with find's match count and current match, counting from the newest
  onMatches?: (count: number, current: number) => void;
  dispose: () => void;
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

// Map of pane IDs to their terminal views, which allows
// us to reuse terminals when panes are moved around.
const entriesByPane = new Map<string, TerminalEntry>();

// Map of the panes that are associated with each terminal session. For
// the most part, there is a 1:1 mapping between terminal sessions and panes,
// but cloned terminals will share the same session ID.
const panesBySession = new Map<string, Set<string>>();

// Output for every session arrives on one `terminal.on("data")` listener and
// is dispatched here by session, so each chunk crosses contextBridge once
// however many terminals are open.
const sessionDataHandlers = new Map<string, (data: string) => void>();
let dataSubscription: (() => void) | undefined;

function onSessionData(sessionId: string, handler: (data: string) => void) {
  sessionDataHandlers.set(sessionId, handler);
  dataSubscription ??= api.terminal.on("data", ({ sessionId, data }) => {
    const handler = sessionDataHandlers.get(sessionId);
    if (handler) handler(data);
    // Nothing shows this session anymore, so its shell shouldn't wait on it.
    else acknowledge(sessionId, data.length);
  });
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

// Main sends output less often for a session that no pane shows, like one in
// a hidden tab, whose panes have no layout and so leave the screen.
const panesOffScreen = new Set<string>();
const hiddenSessions = new Set<string>();
const paneByElement = new WeakMap<Element, string>();
let onScreen: IntersectionObserver | undefined;

function observeVisibility(paneId: string, element: Element) {
  paneByElement.set(element, paneId);
  onScreen ??= new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      const paneId = paneByElement.get(target);
      if (!paneId) continue;
      if (isIntersecting) panesOffScreen.delete(paneId);
      else panesOffScreen.add(paneId);
    }
    reportVisibility();
  });
  onScreen.observe(element);
}

function reportVisibility() {
  for (const [sessionId, panes] of panesBySession) {
    const hidden = [...panes].every((paneId) => panesOffScreen.has(paneId));
    if (hidden === hiddenSessions.has(sessionId)) continue;
    if (hidden) hiddenSessions.add(sessionId);
    else hiddenSessions.delete(sessionId);
    api.terminal.setVisible(sessionId, !hidden);
  }
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/**
 * Get or create a terminal for a given session and pane.
 *
 * @param sessionId The ID of the terminal session
 * @param paneId The ID of the pane the terminal is being attached to
 * @param userSettings The user settings to configure the terminal with
 * @param fontSize A font size that overrides the user's
 */
export function getOrCreate(
  sessionId: string,
  paneId: string,
  userSettings: UserSettings,
  fontSize = userSettings.terminalFontSize,
): TerminalEntry {
  const existing = entriesByPane.get(paneId);
  if (existing) return existing;

  const element = document.createElement("div");
  element.style.cssText = "width: 100%; height: 100%";

  let fitted = false;
  let cwd: string | undefined;
  const view: TerminalView = new TerminalView({
    element,
    fontFamily: userSettings.terminalFontFamily,
    fontSize,
    theme: getTerminalTheme(),
    showsKeyRow: false,
    onInput: (bytes) => {
      const input = decoder.decode(bytes);
      // Suppress echo detection for this terminal's upcoming output.
      // See also: synchronizeInput.ts which does the same for broadcast targets.
      stateTracker.notifyUserInput(sessionId);
      api.terminal.input(sessionId, input);
      broadcastTerminalInput(paneId, input);
    },
    // The first fit sizes the PTY too, which is when main sends the output it
    // kept, and a restored shell starts at its saved size rather than 80x24.
    onFit: (cols, rows) => {
      view.resize(cols, rows);
      api.terminal.resize(sessionId, cols, rows);
      if (fitted) entry.onResize?.(cols, rows);
      fitted = true;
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
    // Thrush only follows a link while Cmd is held, or on a middle click
    onLink: (url, event) => {
      if (entry.onLink) entry.onLink(url, event.shiftKey);
      else api.workbench.openExternal(url);
    },
    onMatches: (count, current) => entry.onMatches?.(count, current),
  });

  // TODO(thrush): a clone starts blank until Thrush can replay a terminal or
  // show one in two views.
  let sessionPanes = panesBySession.get(sessionId);
  if (!sessionPanes) {
    sessionPanes = new Set();
    panesBySession.set(sessionId, sessionPanes);
    stateTracker.trackSession(sessionId);

    onSessionData(sessionId, (data) => {
      const output = encoder.encode(data);
      panesBySession
        .get(sessionId)
        ?.forEach((paneId) => entriesByPane.get(paneId)?.view.write(output));
      // A view parses what it's written before returning.
      acknowledge(sessionId, data.length);
      stateTracker.notifyDataReceived(sessionId);
    });
  }
  sessionPanes.add(paneId);

  const entry: TerminalEntry = {
    view,
    element,
    dispose: () => {
      view.dispose();

      const panes = panesBySession.get(sessionId);
      panes?.delete(paneId);
      if (!panes || panes.size === 0) {
        panesBySession.delete(sessionId);
        sessionDataHandlers.delete(sessionId);
        unacknowledged.delete(sessionId);
        hiddenSessions.delete(sessionId);
        stateTracker.untrackSession(sessionId);
      }
    },
  };
  entriesByPane.set(paneId, entry);
  return entry;
}

export function attach(paneId: string, container: HTMLElement) {
  const entry = entriesByPane.get(paneId);
  if (!entry || entry.element.parentElement === container) return;

  container.append(entry.element);
  // Mounting again keeps the view's scroll position across the move
  entry.view.mount(entry.element);
  observeVisibility(paneId, entry.element);
}

function disposePaneInstance(paneId: string) {
  const entry = entriesByPane.get(paneId);
  if (!entry) return;

  onScreen?.unobserve(entry.element);
  entry.dispose();
  entriesByPane.delete(paneId);
  panesOffScreen.delete(paneId);
  reportVisibility();
}

/**
 * Dispose a terminal by session or pane id.
 * If given a session id, disposes all pane terminals for that session.
 */
export function disposeSession(sessionOrPaneId: string) {
  const panesForSession = panesBySession.get(sessionOrPaneId);
  if (panesForSession && panesForSession.size > 0) {
    Array.from(panesForSession).forEach(disposePaneInstance);
    return;
  }

  disposePaneInstance(sessionOrPaneId);
}

/**
 * The last `lines` lines of a terminal session's history and screen as plain
 * text, for the CLI and prompt mode, or null when no pane shows the session.
 */
export function readSession(
  sessionOrPaneId: string,
  lines = Infinity,
): string | null {
  const paneId =
    panesBySession.get(sessionOrPaneId)?.values().next().value ??
    sessionOrPaneId;
  return entriesByPane.get(paneId)?.view.text(lines) ?? null;
}

/**
 * Update terminal theme for all active terminals
 * Called when the app theme changes
 */
export function updateTerminalThemes() {
  const theme = getTerminalTheme();
  entriesByPane.forEach((entry) => {
    entry.view.theme = theme;
  });
}

/** Applies the user's terminal font to every terminal, as they edit it */
export function updateTerminalFonts(fontFamily: string, fontSize: number) {
  entriesByPane.forEach(({ view }) => {
    view.fontFamily = fontFamily;
    view.fontSize = fontSize;
  });
}
