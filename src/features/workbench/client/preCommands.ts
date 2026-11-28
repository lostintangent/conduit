import { getSettings } from "@features/settings/client/queries";
import type { SplitPaneOptions } from "@features/workbench/client/actions/pane";
import type { TerminalConfig } from "@features/workbench/model";

export interface PreCommandResult {
  success: boolean;
  /** Merged over the pane action's own terminal options */
  paneOptions?: Partial<SplitPaneOptions>;
  error?: string;
}

/**
 * Runs before a pane action opens its terminal, and can stop it or change
 * the terminal it opens.
 */
export interface PreCommand {
  id: string;
  label: string;
  description: string;
  run: (cwd: string) => Promise<PreCommandResult>;
}

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

export const preCommands: PreCommand[] = [
  {
    id: "verify-git-repo",
    label: "Verify Git Repository",
    description: "Checks that the working directory is inside a git repository",
    run: async (cwd) => {
      try {
        if ((await window.conduit.git.findRoot(cwd)) === null) {
          return { success: false, error: `Not a git repository: ${cwd}` };
        }
      } catch (error) {
        return {
          success: false,
          error: `Failed to check git repository: ${errorMessage(error)}`,
        };
      }
      return { success: true };
    },
  },
  {
    id: "create-agent-session",
    label: "Create Agent Session",
    description: "Spawns a git worktree for isolated agent development",
    run: async (cwd) => {
      const session = await window.conduit.agents.spawnSession(cwd);
      return {
        success: true,
        paneOptions: {
          agentSession: session,
          terminalOptions: { cwd: session.worktreePath },
        },
      };
    },
  },
];

export async function runPreCommand(
  id: string,
  terminalConfig: TerminalConfig,
): Promise<PreCommandResult> {
  const command = preCommands.find((preCommand) => preCommand.id === id);
  if (!command) {
    return { success: false, error: `Pre-command not found: ${id}` };
  }

  try {
    return await command.run(terminalConfig.cwd || getSettings().homeDirectory);
  } catch (error) {
    console.error(`[PreCommands] Error executing pre-command "${id}":`, error);
    return { success: false, error: errorMessage(error) };
  }
}
