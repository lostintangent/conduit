import { describe, expect, it } from "vitest";
import {
  type AgentSelection,
  setInstanceCount,
  setInstructions,
  toggleAgent,
} from "./agentInstances";

describe("agent instances", () => {
  const claude: AgentSelection = {
    agentIds: ["claude"],
    agentInstances: {
      claude: {
        instances: [
          { id: "claude-1", instructions: "Write tests" },
          { id: "claude-2", instructions: "Write docs" },
        ],
      },
    },
  };

  it("picks an agent with one blank instance, and unpicking drops its instances", () => {
    const both = toggleAgent(claude, "codex");
    expect(both).toEqual({
      agentIds: ["claude", "codex"],
      agentInstances: {
        ...claude.agentInstances,
        codex: { instances: [{ id: "codex-1", instructions: "" }] },
      },
    });

    expect(toggleAgent(both, "codex")).toEqual(claude);
    expect(toggleAgent(claude, "claude")).toEqual({
      agentIds: [],
      agentInstances: {},
    });
  });

  it("adds blank instances and drops the last ones, keeping at least one", () => {
    const three = setInstanceCount(claude, "claude", 3);
    expect(three.agentInstances?.claude.instances).toEqual([
      { id: "claude-1", instructions: "Write tests" },
      { id: "claude-2", instructions: "Write docs" },
      { id: "claude-3", instructions: "" },
    ]);

    const one = setInstanceCount(three, "claude", 0);
    expect(one.agentInstances?.claude.instances).toEqual([
      { id: "claude-1", instructions: "Write tests" },
    ]);
  });

  it("sets one instance's instructions, even for an agent saved without instances", () => {
    expect(
      setInstructions(claude, "claude", 1, "Write a changelog").agentInstances
        ?.claude.instances,
    ).toEqual([
      { id: "claude-1", instructions: "Write tests" },
      { id: "claude-2", instructions: "Write a changelog" },
    ]);

    const codex: AgentSelection = { agentIds: ["codex"] };
    expect(setInstructions(codex, "codex", 0, "Review it")).toEqual({
      agentIds: ["codex"],
      agentInstances: {
        codex: { instances: [{ id: "codex-1", instructions: "Review it" }] },
      },
    });
  });
});
