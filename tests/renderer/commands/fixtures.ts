import type { CommandContext } from "@/commands/core/types";

/** A CommandContext with no tabs open. */
export function commandContext(
  overrides: Partial<CommandContext> = {},
): CommandContext {
  return {
    activeTab: null,
    activePaneId: null,
    allTabs: [],
    workspaceName: null,
    ...overrides,
  };
}
