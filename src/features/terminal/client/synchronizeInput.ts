import { notifyUserInput } from "@features/terminal/client/stateTracker";
import { activeTabAtom } from "@features/workbench/client/atoms";

const api = window.conduit;

/** Sends what's typed in a synchronized tab's active pane to its other shells */
export function broadcastTerminalInput(sourceSessionId: string, input: string) {
  const activeTab = activeTabAtom.get();
  if (!activeTab || !activeTab.synchronized) {
    return;
  }

  const activePane = activeTab.panes[activeTab.activePaneId];
  if (activePane?.type !== "terminal") return;
  if (activePane.sessionId !== sourceSessionId) return;

  // Filter out terminal responses that shouldn't be broadcast:
  // - \x1b[O = focus lost
  // - \x1b[I = focus gained
  // - \x1b]... = OSC (Operating System Command) responses like color queries
  // - \x1b[{row};{col}R = CPR (Cursor Position Report) responses
  if (
    input === "\x1b[O" ||
    input === "\x1b[I" ||
    input.startsWith("\x1b]") ||
    /^\x1b\[\d+;\d+R$/.test(input)
  ) {
    return;
  }

  Object.values(activeTab.panes).forEach((pane) => {
    if (pane.type !== "terminal" || pane.sessionId === sourceSessionId) {
      return;
    }

    // Suppress echo detection for broadcast targets' upcoming output.
    // The source pane handles its own suppression in terminalViews.ts.
    notifyUserInput(pane.sessionId);
    api.terminal.input(pane.sessionId, input);
  });
}
