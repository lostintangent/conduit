import {
  enqueueNotification,
  updateNotification,
} from "@features/workbench/client/actions/notifications";
import {
  completeAgentSession,
  deleteAgentSession,
} from "@features/workbench/client/actions/pane";
import { tabsAtom } from "@features/workbench/client/atoms";

/** The branch of the tab's pane that runs in the session, for notifications */
function branchLabel(tabId: string, sessionId: string): string {
  const tab = tabsAtom.get().find(({ id }) => id === tabId);
  for (const pane of Object.values(tab?.panes ?? {})) {
    if (
      (pane.type === "terminal" || pane.type === "editor") &&
      pane.agentSessionId === sessionId &&
      pane.agentBranchName
    ) {
      return pane.agentBranchName;
    }
  }
  return "agent session";
}

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/**
 * Commits the session's worktree and merges it into its base branch, then
 * closes its panes unless the merge conflicts
 */
export async function mergeAgentSession(tabId: string, sessionId: string) {
  const notificationId = enqueueNotification({
    kind: "info",
    message: `Merging ${branchLabel(tabId, sessionId)}...`,
    persistent: true,
  });

  try {
    const result = await completeAgentSession(sessionId);
    if (result.status === "conflict") {
      updateNotification(notificationId, {
        kind: "error",
        message: "Merge conflicts detected",
        details: result.message,
        autoCloseMs: null,
      });
      return;
    }

    updateNotification(notificationId, {
      kind: result.status === "noop" ? "info" : "success",
      message:
        result.status === "noop"
          ? "Agent session had no new commits."
          : "Agent session merged successfully.",
      details: result.message,
      autoCloseMs: 5000,
    });
  } catch (error) {
    updateNotification(notificationId, {
      kind: "error",
      message: "Failed to merge and close agent session",
      details: errorMessage(error),
      autoCloseMs: null,
    });
  }
}

/** Removes the session's worktree without merging, and closes its panes */
export async function terminateAgentSession(tabId: string, sessionId: string) {
  const notificationId = enqueueNotification({
    kind: "info",
    message: `Cleaning up ${branchLabel(tabId, sessionId)}...`,
    persistent: true,
  });

  try {
    const result = await deleteAgentSession(sessionId);
    updateNotification(notificationId, {
      kind: "success",
      message: "Agent session terminated",
      details: result.message,
      autoCloseMs: 4000,
    });
  } catch (error) {
    updateNotification(notificationId, {
      kind: "error",
      message: "Failed to clean up agent session",
      details: errorMessage(error),
      autoCloseMs: null,
    });
  }
}
