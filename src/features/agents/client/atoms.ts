import { createAtom } from "@/createAtom";
import type { AgentSessionInfo } from "../model";

/** Whether the agent launcher is open */
export const agentLauncherOpenAtom = createAtom(false);

/** The sessions the cleanup dialog offers to remove, or null when it's closed */
export const agentCleanupSessionsAtom = createAtom<AgentSessionInfo[] | null>(
  null,
);
