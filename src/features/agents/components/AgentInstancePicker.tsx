import type { AgentConfig } from "@features/settings/model";
import { ChevronDown, ChevronRight, Edit2, Edit3 } from "lucide-react";
import { useState } from "react";
import {
  type AgentSelection,
  instancesOf,
  setInstanceCount,
  setInstructions,
  toggleAgent,
} from "../client/agentInstances";

const stepperClassName =
  "w-6 h-6 flex items-center justify-center bg-tinted-muted hover:bg-tinted-foreground/10 disabled:opacity-30 disabled:cursor-not-allowed rounded text-tinted-foreground/80 text-sm";

type AgentInstancePickerProps = {
  agents: AgentConfig[];
  selection: AgentSelection;
  onChange: (selection: AgentSelection) => void;
  /** Shows the selection and its instructions without letting them change. */
  readOnly?: boolean;
};

/** Picks agents, how many instances of each to run, and their instructions. */
export function AgentInstancePicker({
  agents,
  selection,
  onChange,
  readOnly = false,
}: AgentInstancePickerProps) {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());

  const toggleExpanded = (key: string) => {
    const next = new Set(expanded);
    if (!next.delete(key)) next.add(key);
    setExpanded(next);
  };

  return agents.map((agent) => {
    const isSelected = selection.agentIds.includes(agent.id);
    const instances = instancesOf(selection, agent.id);
    const count = instances.length;

    return (
      <div key={agent.id} className="space-y-2">
        <div className="flex items-center gap-2 px-3 py-2 bg-tinted rounded">
          <label className="flex items-center gap-2 flex-1">
            <input
              type="checkbox"
              checked={isSelected}
              disabled={readOnly}
              onChange={() => onChange(toggleAgent(selection, agent.id))}
              className="w-4 h-4 bg-tinted border border-tinted-border rounded accent-accent"
            />
            <span className="text-sm text-tinted-foreground/80">
              {agent.name}
            </span>
            {agent.isDefault && (
              <span className="px-1.5 py-0.5 text-xs bg-accent/20 text-accent rounded">
                default
              </span>
            )}
          </label>

          {isSelected && !readOnly && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  onChange(setInstanceCount(selection, agent.id, count - 1))
                }
                disabled={count <= 1}
                className={stepperClassName}
                title="Decrease instances"
              >
                −
              </button>
              <span className="text-xs text-tinted-foreground/60 w-8 text-center">
                {count}
              </span>
              <button
                type="button"
                onClick={() =>
                  onChange(setInstanceCount(selection, agent.id, count + 1))
                }
                className={stepperClassName}
                title="Increase instances"
              >
                +
              </button>
            </div>
          )}
        </div>

        {isSelected &&
          instances.map((instance, index) => {
            const key = `${agent.id}-${index}`;
            const isExpanded = expanded.has(key);
            const hasInstructions = !!instance.instructions?.trim();

            return (
              <div key={instance.id} className="ml-8 space-y-1">
                <button
                  type="button"
                  onClick={() => toggleExpanded(key)}
                  className="flex items-center gap-2 w-full px-2 py-1 hover:bg-tinted-muted/50 rounded transition-colors text-left"
                  title={
                    isExpanded ? "Collapse instructions" : "Expand instructions"
                  }
                >
                  {isExpanded ? (
                    <ChevronDown className="w-3 h-3 text-tinted-foreground/50" />
                  ) : (
                    <ChevronRight className="w-3 h-3 text-tinted-foreground/50" />
                  )}
                  {hasInstructions ? (
                    <Edit3 className="w-3 h-3 text-accent" />
                  ) : (
                    <Edit2 className="w-3 h-3 text-tinted-foreground/50" />
                  )}
                  <span className="text-xs text-tinted-foreground/50">
                    {count > 1 ? `Instance ${index + 1} - ` : ""}
                    Special Instructions{" "}
                    {hasInstructions ? "(customized)" : "(optional)"}
                  </span>
                </button>

                {isExpanded && (
                  <div className="pl-6">
                    <textarea
                      value={instance.instructions ?? ""}
                      readOnly={readOnly}
                      onChange={(e) =>
                        onChange(
                          setInstructions(
                            selection,
                            agent.id,
                            index,
                            e.target.value,
                          ),
                        )
                      }
                      placeholder={`Custom instructions for this ${agent.name} instance...`}
                      className="w-full px-2 py-1.5 bg-tinted-muted border border-tinted-border rounded text-xs text-tinted-foreground focus:outline-none focus:border-accent resize-none"
                      rows={3}
                    />
                  </div>
                )}
              </div>
            );
          })}
      </div>
    );
  });
}
