import type { AgentInstances, LaunchGroup } from "@features/settings/model";

/** The agents picked for a team or a launch, and the instances of each. */
export type AgentSelection = Pick<LaunchGroup, "agentIds" | "agentInstances">;

type Instance = NonNullable<AgentInstances[string]["instances"]>[number];

const newInstance = (agentId: string, index: number): Instance => ({
  id: `${agentId}-${index + 1}`,
  instructions: "",
});

export function instancesOf(
  selection: AgentSelection,
  agentId: string,
): Instance[] {
  return (
    selection.agentInstances?.[agentId]?.instances ?? [newInstance(agentId, 0)]
  );
}

function withInstances(
  selection: AgentSelection,
  agentId: string,
  instances: Instance[],
): AgentSelection {
  return {
    agentIds: selection.agentIds,
    agentInstances: { ...selection.agentInstances, [agentId]: { instances } },
  };
}

/** Picks an agent with one instance, or unpicks it and drops its instances. */
export function toggleAgent(
  selection: AgentSelection,
  agentId: string,
): AgentSelection {
  const { [agentId]: _dropped, ...others } = selection.agentInstances ?? {};
  if (selection.agentIds.includes(agentId)) {
    return {
      agentIds: selection.agentIds.filter((id) => id !== agentId),
      agentInstances: others,
    };
  }
  return withInstances(
    { agentIds: [...selection.agentIds, agentId], agentInstances: others },
    agentId,
    [newInstance(agentId, 0)],
  );
}

/** Adds blank instances or drops the last ones, down to one. */
export function setInstanceCount(
  selection: AgentSelection,
  agentId: string,
  count: number,
): AgentSelection {
  const instances = instancesOf(selection, agentId);
  return withInstances(
    selection,
    agentId,
    Array.from(
      { length: Math.max(1, count) },
      (_, index) => instances[index] ?? newInstance(agentId, index),
    ),
  );
}

export function setInstructions(
  selection: AgentSelection,
  agentId: string,
  index: number,
  instructions: string,
): AgentSelection {
  return withInstances(
    selection,
    agentId,
    instancesOf(selection, agentId).map((instance, i) =>
      i === index ? { ...instance, instructions } : instance,
    ),
  );
}
