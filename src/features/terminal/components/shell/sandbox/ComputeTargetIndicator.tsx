import {
  mergeAgentSession,
  terminateAgentSession,
} from "@features/agents/client/sessionActions";
import { SandboxIndicator } from "./SandboxIndicator";

type ComputeTargetIndicatorProps = {
  tabId: string;
  agentSessionId?: string;
  hideIndividualSandboxIndicator?: boolean;
};

/**
 * ComputeTargetIndicator renders the agent session indicator and its
 * actions (complete, delete) for a terminal pane.
 *
 * This keeps the core TerminalPane component agnostic to agent sessions.
 */
export function ComputeTargetIndicator({
  tabId,
  agentSessionId,
  hideIndividualSandboxIndicator = false,
}: ComputeTargetIndicatorProps) {
  const handleCompleteAgentSession = async () => {
    if (!agentSessionId) {
      return;
    }
    await mergeAgentSession(tabId, agentSessionId);
  };

  const handleDeleteAgentSession = async () => {
    if (!agentSessionId) {
      return;
    }
    await terminateAgentSession(tabId, agentSessionId);
  };

  if (hideIndividualSandboxIndicator) {
    return null;
  }

  return (
    <SandboxIndicator
      agentSessionId={agentSessionId ?? null}
      onCompleteAgentSession={handleCompleteAgentSession}
      onDeleteAgentSession={handleDeleteAgentSession}
    />
  );
}
