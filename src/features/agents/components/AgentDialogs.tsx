import {
  agentCleanupSessionsAtom,
  agentLauncherOpenAtom,
} from "@features/agents/client/atoms";
import { launchAgents } from "@features/agents/client/worktreeLauncher";
import type { AgentSessionInfo } from "@features/agents/model";
import { useSettings } from "@features/settings/client/queries";
import {
  enqueueNotification,
  updateNotification,
} from "@features/workbench/client/actions/notifications";
import { closeAgentSessionPanes } from "@features/workbench/client/actions/pane";
import {
  getActiveTabCwd,
  openTabFromExistingAgentSession,
} from "@features/workbench/client/actions/tab";
import { activeTabAtom } from "@features/workbench/client/atoms";
import { useSelector } from "@tanstack/react-store";
import { AgentCleanupDialog } from "./AgentCleanupDialog";
import { AgentLauncherDialog } from "./AgentLauncherDialog";

/** The agent launcher and the session cleanup dialog, open on their atoms */
export function AgentDialogs() {
  const launcherOpen = useSelector(agentLauncherOpenAtom);
  const cleanupSessions = useSelector(agentCleanupSessionsAtom);
  const { agents, launchGroups } = useSettings((s) => ({
    agents: s.agents,
    launchGroups: s.launchGroups,
  }));
  const closeLauncher = () => agentLauncherOpenAtom.set(false);
  const closeCleanup = () => agentCleanupSessionsAtom.set(null);

  return (
    <>
      <AgentLauncherDialog
        isOpen={launcherOpen}
        agents={agents}
        launchGroups={launchGroups}
        onClose={closeLauncher}
        onLaunch={async (payload) => {
          const cwd = getActiveTabCwd(activeTabAtom.get());
          if (!cwd) {
            enqueueNotification({
              kind: "error",
              message:
                "Launch failed: No working directory found in active pane",
            });
            return;
          }
          // A failed launch says so in its own toast
          await launchAgents(payload, { cwd, agents, onClose: closeLauncher });
        }}
      />

      <AgentCleanupDialog
        isOpen={cleanupSessions !== null}
        sessions={cleanupSessions ?? []}
        onClose={closeCleanup}
        onRemove={async (sessionIds) => {
          const targets = (cleanupSessions ?? []).filter((session) =>
            sessionIds.includes(session.id),
          );
          await removeAgentSessions(targets);
          closeCleanup();
        }}
        onOpen={async (session) => {
          await openTabFromExistingAgentSession(session);
        }}
      />
    </>
  );
}

/** Removes the sessions' worktrees and closes their panes, in one toast */
async function removeAgentSessions(sessions: AgentSessionInfo[]) {
  if (sessions.length === 0) return;

  const plural = sessions.length > 1;
  const notificationId = enqueueNotification({
    kind: "info",
    message: plural
      ? "Removing selected agent sessions..."
      : `Removing ${sessions[0].branchName}...`,
    persistent: true,
  });

  let successCount = 0;
  const failures: string[] = [];

  for (const session of sessions) {
    try {
      await window.conduit.agents.cleanupSession(session.id);
      closeAgentSessionPanes(session.id);
      successCount += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      failures.push(
        `${session.branchName} [${session.id.slice(0, 8)}]: ${message}`,
      );
    }
  }

  if (failures.length === 0) {
    updateNotification(notificationId, {
      kind: "success",
      message: plural
        ? `Removed ${successCount} agent sessions.`
        : "Agent session removed.",
      autoCloseMs: 3500,
    });
  } else {
    updateNotification(notificationId, {
      kind: "error",
      message: `Failed to remove ${failures.length} session${
        failures.length > 1 ? "s" : ""
      }`,
      details: failures.join("\n"),
      autoCloseMs: null,
    });
  }
}
