/**
 * Agents Tab Component
 *
 * Visual interface for managing multiple AI agents that can be invoked via Cmd+P.
 */

import { settingsMutations, useSettings } from "../../../client/queries";
import type { AgentConfig } from "../../../model";
import {
  Check,
  Edit2,
  MessageSquare,
  Plus,
  RotateCcw,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { DEFAULT_AGENTS } from "./defaultAgents";

export function AgentsTab() {
  const { agents, bufferLines } = useSettings((s) => ({
    agents: s.agents,
    bufferLines: s.terminalPromptBufferLines,
  }));
  // A failed save notifies, and leaves any open editor as it was
  const { mutate: updateSettings } = useMutation(settingsMutations.update());

  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editedAgent, setEditedAgent] = useState<AgentConfig | null>(null);

  const hasUnsavedChanges = () => {
    if (editedAgent !== null && editingIndex !== null) {
      const originalAgent = agents[editingIndex];
      return JSON.stringify(editedAgent) !== JSON.stringify(originalAgent);
    }
    return false;
  };

  const handleEditAgent = (index: number) => {
    if (hasUnsavedChanges()) {
      const shouldDiscard = confirm(
        "You have unsaved changes. Are you sure you want to discard them?",
      );
      if (!shouldDiscard) return;
    }

    const agent = agents[index];
    setEditedAgent(JSON.parse(JSON.stringify(agent)));
    setEditingIndex(index);
  };

  const handleCancelEdit = () => {
    setEditingIndex(null);
    setEditedAgent(null);
  };

  const handleSaveAgent = () => {
    if (editedAgent === null || editingIndex === null) return;

    const updatedAgents = [...agents];
    updatedAgents[editingIndex] = editedAgent;
    updateSettings({ agents: updatedAgents }, { onSuccess: handleCancelEdit });
  };

  const handleDeleteAgent = (index: number) => {
    const agent = agents[index];

    const shouldDelete = confirm(
      `Are you sure you want to delete the "${agent.name}" agent?`,
    );
    if (!shouldDelete) return;

    if (agents.length === 1) {
      alert("Cannot delete the last agent. At least one agent is required.");
      return;
    }

    const updatedAgents = agents.filter((_, i) => i !== index);
    updateSettings(
      { agents: updatedAgents },
      {
        onSuccess: () => {
          if (editingIndex === index) {
            handleCancelEdit();
          } else if (editingIndex !== null && editingIndex > index) {
            setEditingIndex(editingIndex - 1);
          }
        },
      },
    );
  };

  const handleAddAgent = () => {
    const newAgent: AgentConfig = {
      id: `agent-${Date.now()}`,
      name: "New Agent",
      command: "copilot -p {arg}",
      interactiveCommand: "",
      isDefault: false,
    };

    const updatedAgents = [...agents, newAgent];
    updateSettings(
      { agents: updatedAgents },
      {
        onSuccess: () => {
          setEditedAgent(JSON.parse(JSON.stringify(newAgent)));
          setEditingIndex(updatedAgents.length - 1);
        },
      },
    );
  };

  const handleSetDefault = (index: number) => {
    const updatedAgents = agents.map((agent, i) => ({
      ...agent,
      isDefault: i === index,
    }));
    updateSettings({ agents: updatedAgents });
  };

  const handleUpdateBufferLines = (value: number) => {
    updateSettings({ terminalPromptBufferLines: value });
  };

  const handleResetToDefaults = () => {
    const shouldReset = confirm(
      "Are you sure you want to reset all agents to defaults? This will replace all current agents.",
    );
    if (!shouldReset) return;

    updateSettings({ agents: DEFAULT_AGENTS }, { onSuccess: handleCancelEdit });
  };

  return (
    <>
      <div className="flex items-center justify-end gap-2 px-6 py-2 border-b border-tinted-border flex-shrink-0">
        <button
          onClick={handleResetToDefaults}
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs bg-tinted-foreground/10 hover:bg-tinted-foreground/20 text-tinted-foreground/60 rounded transition-colors"
          title="Reset to default agents"
        >
          <RotateCcw className="w-3 h-3" />
          Reset
        </button>
        <button
          onClick={handleAddAgent}
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs bg-accent/10 hover:bg-accent/20 text-accent rounded transition-colors"
        >
          <Plus className="w-3 h-3" />
          Add Agent
        </button>
      </div>

      {/* Scrollable Agents List */}
      <div className="flex-1 overflow-y-auto min-h-0 px-6 py-4">
        <div className="space-y-2">
          {agents.map((agent, index) => {
            // Hide other agents when editing
            if (editingIndex !== null && editingIndex !== index) {
              return null;
            }

            return (
              <div
                key={agent.id}
                className="bg-tinted-muted border border-tinted-border rounded-lg p-3"
              >
                {editingIndex === index && editedAgent ? (
                  // Edit mode
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs text-tinted-foreground/60 block mb-1">
                          Slash Command ID
                        </label>
                        <input
                          type="text"
                          value={editedAgent.id}
                          onChange={(e) =>
                            setEditedAgent({
                              ...editedAgent,
                              id: e.target.value,
                            })
                          }
                          className="w-full px-2 py-1 bg-tinted border border-tinted-border rounded text-sm text-tinted-foreground focus:outline-none focus:border-accent"
                          placeholder="e.g., claude, codex"
                        />
                        <p className="mt-1 text-xs text-tinted-foreground/50">
                          Use /{editedAgent.id} in prompt mode
                        </p>
                      </div>
                      <div>
                        <label className="text-xs text-tinted-foreground/60 block mb-1">
                          Display Name
                        </label>
                        <input
                          type="text"
                          value={editedAgent.name}
                          onChange={(e) =>
                            setEditedAgent({
                              ...editedAgent,
                              name: e.target.value,
                            })
                          }
                          className="w-full px-2 py-1 bg-tinted border border-tinted-border rounded text-sm text-tinted-foreground focus:outline-none focus:border-accent"
                          placeholder="e.g., Claude, Codex"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-xs text-tinted-foreground/60 block mb-1">
                        Non-Interactive Launch Command
                      </label>
                      <input
                        type="text"
                        value={editedAgent.command}
                        onChange={(e) =>
                          setEditedAgent({
                            ...editedAgent,
                            command: e.target.value,
                          })
                        }
                        className="w-full px-2 py-1 bg-tinted border border-tinted-border rounded text-sm text-tinted-foreground font-mono focus:outline-none focus:border-accent"
                        placeholder="e.g., copilot -p {arg}"
                      />
                      <p className="mt-1 text-xs text-tinted-foreground/50">
                        Used for Cmd+P prompt mode. Use{" "}
                        <code className="px-1 py-0.5 bg-tinted-muted rounded text-tinted-foreground/60">
                          {"{arg}"}
                        </code>{" "}
                        as a placeholder for the prompt, or omit it to use stdin
                      </p>
                    </div>

                    <div>
                      <label className="text-xs text-tinted-foreground/60 block mb-1">
                        Interactive Launch Command (Optional)
                      </label>
                      <input
                        type="text"
                        value={editedAgent.interactiveCommand || ""}
                        onChange={(e) =>
                          setEditedAgent({
                            ...editedAgent,
                            interactiveCommand: e.target.value,
                          })
                        }
                        className="w-full px-2 py-1 bg-tinted border border-tinted-border rounded text-sm text-tinted-foreground font-mono focus:outline-none focus:border-accent"
                        placeholder="e.g., copiot"
                      />
                      <p className="mt-1 text-xs text-tinted-foreground/50">
                        Command to launch when creating an agent session. Leave
                        empty to use default shell
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-2">
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={editedAgent.isDefault}
                          onChange={(e) =>
                            setEditedAgent({
                              ...editedAgent,
                              isDefault: e.target.checked,
                            })
                          }
                          className="w-4 h-4 bg-tinted border border-tinted-border rounded accent-accent"
                        />
                        <span className="text-sm text-tinted-foreground/80">
                          Default agent
                        </span>
                      </label>

                      <div className="flex gap-2">
                        <button
                          onClick={handleSaveAgent}
                          className="px-3 py-1.5 text-xs bg-green-500/10 hover:bg-green-500/20 text-green-400 rounded transition-colors flex items-center gap-1"
                        >
                          <Check className="w-3 h-3" />
                          Save
                        </button>
                        <button
                          onClick={handleCancelEdit}
                          className="px-3 py-1.5 text-xs bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded transition-colors flex items-center gap-1"
                        >
                          <X className="w-3 h-3" />
                          Cancel
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  // View mode - Compact
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      <h4 className="text-sm font-medium text-tinted-foreground truncate">
                        {agent.name}
                      </h4>
                      <code className="px-1.5 py-0.5 text-xs bg-tinted rounded text-tinted-foreground/80 flex-shrink-0">
                        /{agent.id}
                      </code>
                      {agent.isDefault && (
                        <span className="px-1.5 py-0.5 text-xs bg-accent/20 text-accent rounded flex-shrink-0">
                          default
                        </span>
                      )}
                      {/* Command indicators */}
                      <div className="flex items-center gap-1 ml-2 flex-shrink-0">
                        {agent.command && (
                          <div
                            className="flex items-center gap-1 text-xs text-tinted-foreground/50"
                            title="Has non-interactive command"
                          >
                            <Terminal className="w-3 h-3" />
                          </div>
                        )}
                        {agent.interactiveCommand && (
                          <div
                            className="flex items-center gap-1 text-xs text-tinted-foreground/50"
                            title="Has interactive command"
                          >
                            <MessageSquare className="w-3 h-3" />
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex gap-1 flex-shrink-0">
                      {!agent.isDefault && (
                        <button
                          onClick={() => handleSetDefault(index)}
                          className="px-2 py-1 text-xs bg-tinted hover:bg-tinted-foreground/10 text-tinted-foreground/80 rounded transition-colors"
                          title="Set as default"
                        >
                          Set Default
                        </button>
                      )}
                      <button
                        onClick={() => handleEditAgent(index)}
                        className="p-1.5 hover:bg-tinted-foreground/10 rounded transition-colors"
                        title="Edit agent"
                      >
                        <Edit2 className="w-3.5 h-3.5 text-tinted-foreground/60" />
                      </button>
                      <button
                        onClick={() => handleDeleteAgent(index)}
                        className="p-1.5 hover:bg-tinted-foreground/10 rounded transition-colors text-red-400"
                        title="Delete agent"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Terminal Context - Fixed at bottom */}
      <div className="px-6 py-4 border-t border-tinted-border bg-tinted-muted/50 flex-shrink-0">
        <div className="flex items-center gap-4">
          <label className="text-xs text-tinted-foreground/60 font-medium whitespace-nowrap">
            Terminal Buffer Lines
          </label>
          <input
            type="number"
            min="10"
            max="1000"
            value={bufferLines}
            onChange={(e) => {
              const value = parseInt(e.target.value);
              if (!isNaN(value)) {
                handleUpdateBufferLines(value);
              }
            }}
            className="w-24 px-3 py-1.5 bg-tinted border border-tinted-border rounded text-sm text-tinted-foreground focus:outline-none focus:border-accent"
          />
          <p className="text-xs text-tinted-foreground/50 flex-1">
            Lines to include as context (default: 100)
          </p>
        </div>
      </div>

      {/* Footer */}
      <div className="px-6 py-4 border-t border-tinted-border bg-tinted-muted/50 flex-shrink-0">
        <p className="text-xs text-tinted-foreground/50">
          Agents can be invoked in terminal prompt mode (Cmd+P) using slash
          commands like{" "}
          <code className="px-1 py-0.5 bg-tinted-muted rounded text-tinted-foreground/60">
            /claude
          </code>{" "}
          or{" "}
          <code className="px-1 py-0.5 bg-tinted-muted rounded text-tinted-foreground/60">
            /codex
          </code>
          . The default agent is used when no slash command is specified.
        </p>
      </div>
    </>
  );
}
