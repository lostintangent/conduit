import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui/tooltip";
import { applicationModeAtom } from "@features/workbench/client/atoms";
import { getHashedColor } from "@/utils/color";
import { useSelector } from "@tanstack/react-store";
import { GitMerge, Trash2 } from "lucide-react";
import {
  mergeAgentSession,
  terminateAgentSession,
} from "../client/sessionActions";

type AgentSessionIndicatorProps = {
  tabId: string;
  agentSessionId: string;
};

/** The pill in a pane's corner that merges or deletes its agent's worktree. */
export function AgentSessionIndicator({
  tabId,
  agentSessionId,
}: AgentSessionIndicatorProps) {
  const applicationMode = useSelector(applicationModeAtom);
  if (applicationMode !== "normal" && applicationMode !== "design") {
    return null;
  }

  return (
    <div className="pointer-events-none absolute bottom-3 right-3 w-fit h-fit flex flex-col items-end gap-2 text-white z-10">
      <div
        className="pointer-events-auto flex items-center gap-2 rounded-full px-3 py-2 shadow-lg backdrop-blur opacity-80"
        style={{ backgroundColor: getHashedColor(agentSessionId) }}
      >
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={() => mergeAgentSession(tabId, agentSessionId)}
              className="rounded-full bg-white/10 p-1.5 text-white/80 transition hover:bg-white/20 hover:text-white"
            >
              <GitMerge size={16} />
            </button>
          </TooltipTrigger>
          <TooltipContent side="top">Merge changes</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={() => terminateAgentSession(tabId, agentSessionId)}
              className="rounded-full bg-white/10 p-1.5 text-white/80 transition hover:bg-white/20 hover:text-white"
            >
              <Trash2 size={16} />
            </button>
          </TooltipTrigger>
          <TooltipContent side="top">Delete worktree</TooltipContent>
        </Tooltip>
      </div>
    </div>
  );
}
