import { Dialog, DialogContent, DialogTitle } from "@/ui/dialog";
import { Textarea } from "@/ui/textarea";
import type { AgentConfig, AgentInstances } from "@features/settings/model";
import { Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  type AgentSelection,
  instancesOf,
  toggleAgent,
} from "../client/agentInstances";
import { AgentInstancePicker } from "./AgentInstancePicker";

type AgentLauncherDialogProps = {
  isOpen: boolean;
  agents: AgentConfig[];
  onClose: () => void;
  onLaunch: (payload: {
    prompt: string;
    agentIds: string[];
    agentInstances?: AgentInstances;
    launchTarget: "same-folder" | "worktree";
  }) => Promise<void> | void;
};

export function AgentLauncherDialog({
  isOpen,
  agents,
  onClose,
  onLaunch,
}: AgentLauncherDialogProps) {
  const sortedAgents = agents
    .filter((agent) => agent.interactiveCommand?.trim())
    .sort((a, b) => {
      if (a.isDefault && !b.isDefault) return -1;
      if (!a.isDefault && b.isDefault) return 1;
      return a.name.localeCompare(b.name);
    });
  // The default agent sorts first, so it's the one preselected on open.
  const initialAgentId = sortedAgents[0]?.id;

  const [prompt, setPrompt] = useState("");
  const [selection, setSelection] = useState<AgentSelection>({ agentIds: [] });
  const [launchTarget, setLaunchTarget] = useState<"same-folder" | "worktree">(
    "worktree",
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCelebrating, setIsCelebrating] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    setPrompt("");
    setLaunchTarget("worktree");
    setSelection(
      initialAgentId
        ? toggleAgent({ agentIds: [] }, initialAgentId)
        : { agentIds: [] },
    );
    setIsSubmitting(false);
  }, [isOpen, initialAgentId]);

  const selectedCount = selection.agentIds.length;
  const instanceCount = selection.agentIds.reduce(
    (sum, agentId) => sum + instancesOf(selection, agentId).length,
    0,
  );

  const canSubmit =
    prompt.trim().length > 0 &&
    selectedCount > 0 &&
    sortedAgents.length > 0 &&
    !isSubmitting;

  const handleSubmit = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!canSubmit) {
      return;
    }

    setIsCelebrating(true);
    setIsSubmitting(true);

    // Create confetti particles
    if (buttonRef.current) {
      const buttonRect = buttonRef.current.getBoundingClientRect();
      const particleCount = 30;

      for (let i = 0; i < particleCount; i++) {
        const particle = document.createElement("div");
        particle.className = "celebration-particle";
        particle.style.cssText = `
          position: fixed;
          left: ${buttonRect.left + buttonRect.width / 2}px;
          top: ${buttonRect.top + buttonRect.height / 2}px;
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: ${["#60a5fa", "#34d399", "#fbbf24", "#f87171", "#a78bfa", "#fb923c"][i % 6]};
          pointer-events: none;
          z-index: 10000;
          animation: celebration-burst ${0.6 + Math.random() * 0.4}s ease-out forwards;
          --tx: ${(Math.random() - 0.5) * 200}px;
          --ty: ${-Math.random() * 150 - 50}px;
        `;
        document.body.appendChild(particle);

        setTimeout(() => particle.remove(), 1000);
      }
    }

    // Small delay for visual feedback
    await new Promise((resolve) => setTimeout(resolve, 300));

    try {
      await onLaunch({
        prompt,
        agentIds: selection.agentIds,
        agentInstances: selection.agentInstances,
        launchTarget,
      });
      onClose();
    } catch (error) {
      console.error("Failed to launch agents", error);
    }
    setIsSubmitting(false);
    setIsCelebrating(false);
  };

  return (
    <>
      <style>{`
        @keyframes celebration-burst {
          0% {
            transform: translate(0, 0) scale(1);
            opacity: 1;
          }
          100% {
            transform: translate(var(--tx), var(--ty)) scale(0.3);
            opacity: 0;
          }
        }
        
        @keyframes celebration-pulse {
          0%, 100% {
            transform: scale(1);
          }
          50% {
            transform: scale(1.05);
          }
        }
      `}</style>
      <Dialog open={isOpen} onOpenChange={onClose}>
        <DialogContent
          className="w-[700px] max-w-[92vw] max-h-[90vh] gap-4 bg-tinted border-white/10 flex flex-col"
          aria-describedby={undefined}
        >
          <DialogTitle className="text-lg font-semibold text-foreground">
            Launch Agents
          </DialogTitle>
          <form
            className="space-y-4 flex-1 overflow-hidden flex flex-col"
            onSubmit={handleSubmit}
          >
            {/* Prompt */}
            <div className="space-y-2 flex-shrink-0">
              <Textarea
                autoFocus
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                placeholder="Describe what you want the agents to do..."
                className="min-h-[100px] resize-none"
              />
            </div>

            {/* Agent Selection */}
            <div className="space-y-2 flex-1 min-h-0 flex flex-col">
              <div className="flex items-center justify-between flex-shrink-0">
                <span className="text-sm font-medium text-foreground">
                  Agents
                </span>
                <span className="text-xs text-muted-foreground">
                  Only agents with interactive commands are shown
                </span>
              </div>

              <div className="flex-1 space-y-2 overflow-y-auto rounded-lg border border-white/10 bg-muted/10 p-2">
                {sortedAgents.length === 0 ? (
                  <div className="text-sm text-muted-foreground">
                    No agents with interactive launch commands configured.
                  </div>
                ) : (
                  <AgentInstancePicker
                    agents={sortedAgents}
                    selection={selection}
                    onChange={setSelection}
                  />
                )}
              </div>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-between pt-1 flex-shrink-0 gap-4">
              {/* Launch Target dropdown - moved to bottom left */}
              <div className="flex items-center gap-2 flex-shrink-0">
                <label className="text-xs text-muted-foreground whitespace-nowrap">
                  Target:
                </label>
                <select
                  value={launchTarget}
                  onChange={(e) =>
                    setLaunchTarget(
                      e.target.value as "same-folder" | "worktree",
                    )
                  }
                  className="px-2 py-1.5 bg-background border border-white/10 rounded-md text-xs text-foreground focus:outline-none focus:border-accent"
                >
                  <option value="same-folder">Same Folder</option>
                  <option value="worktree">Worktree</option>
                </select>
              </div>

              {/* Agent count and buttons */}
              <div className="flex items-center gap-3 ml-auto">
                <div className="text-xs text-muted-foreground">
                  {selectedCount > 0 && (
                    <span>
                      {selectedCount} agent
                      {selectedCount !== 1 ? "s" : ""} selected
                      {instanceCount > selectedCount &&
                        ` (${instanceCount} instances)`}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-md border border-white/15 px-3 py-2 text-sm font-medium text-foreground transition hover:border-white/30 hover:bg-white/5"
                    disabled={isSubmitting}
                  >
                    Cancel
                  </button>
                  <button
                    ref={buttonRef}
                    type="submit"
                    disabled={!canSubmit}
                    className={`rounded-md px-3 py-2 text-sm font-semibold transition relative overflow-hidden ${
                      canSubmit
                        ? "bg-accent text-background hover:bg-accent/90"
                        : "bg-accent/40 text-background/70"
                    } ${isCelebrating ? "animate-[celebration-pulse_0.3s_ease-in-out]" : ""}`}
                  >
                    <span className="flex items-center gap-2">
                      {isCelebrating && (
                        <Sparkles className="w-4 h-4 animate-spin" />
                      )}
                      {isSubmitting ? "Launching..." : "Launch"}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
