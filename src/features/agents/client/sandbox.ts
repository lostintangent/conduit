import type { EditorPane, Tab, TerminalPane } from "@features/workbench/model";

/**
 * The agent session that every pane in the tab but its browsers runs in, or
 * null when they don't all share one
 */
export function getUnifiedSandboxForTab(tab: Tab): string | null {
  const panes = Object.values(tab.panes).filter(
    (pane) => pane.type !== "browser",
  ) as (TerminalPane | EditorPane)[];
  const sessionId = panes[0]?.agentSessionId;

  return sessionId && panes.every((pane) => pane.agentSessionId === sessionId)
    ? sessionId
    : null;
}
