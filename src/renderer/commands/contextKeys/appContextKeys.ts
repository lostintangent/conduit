import { When } from "../whenClauses/When";
import { ContextKey } from "./ContextKey";

/**
 * Application-level context keys for command visibility and enablement
 *
 * These context keys are used in `when` clauses to control when commands
 * appear in the command palette and when they are enabled.
 */

// ============================================================================
// Global Context Keys
// ============================================================================

/**
 * Whether a named workspace is open, rather than the anonymous one
 * Used by: workspace.close, workspace.rename
 */
export const hasWorkspace = new ContextKey<boolean>("hasWorkspace", false);

/**
 * Number of tabs in the strip, which leaves out quick panes
 * Used by: tab.close (only show when > 1)
 */
export const tabCount = new ContextKey<number>("tabCount", 1);

/**
 * Whether a quick pane is open, which leaves the workspace behind it inert
 * Used by: tab.new, tab.close, workspace.open, workspace.close
 */
export const quickPaneOpen = new ContextKey<boolean>("quickPaneOpen", false);

/**
 * Whether the targeted tab is locked
 * Used by: commands that should be disabled when a tab is locked
 */
export const tabIsLocked = new ContextKey<boolean>("tabIsLocked", false);

/**
 * Whether the active tab has an active pane
 * Used by: commands that act on the active pane
 */
export const hasActivePane = new ContextKey<boolean>("hasActivePane", false);

/**
 * Whether the active tab has a custom layout
 * Used by: view.resetLayout
 */
export const hasCustomLayout = new ContextKey<boolean>(
  "hasCustomLayout",
  false,
);

// ============================================================================
// Pane-level Context Keys
// ============================================================================

/**
 * Type of the active pane ("terminal", "browser", etc.)
 * Used by: terminal commands (only show when type === "terminal")
 */
export const activePaneType = new ContextKey<string>("activePaneType", "");

export const paneIsCollapsed = new ContextKey<boolean>(
  "paneIsCollapsed",
  false,
);

export const paneCanBeCollapsed = new ContextKey<boolean>(
  "paneCanBeCollapsed",
  false,
);

/**
 * Whether actions on the active pane apply: there is one, its tab isn't
 * locked and it isn't collapsed
 * Used by: the pane actions that each feature contributes
 */
export const paneActionsEnabled = When.and(
  hasActivePane.isTrue(),
  tabIsLocked.isFalse(),
  paneIsCollapsed.isFalse(),
);

/**
 * Whether the active pane is in an agent session
 * Used by: agent.mergeAndClose, agent.terminate
 */
export const isInAgentSession = new ContextKey<boolean>(
  "isInAgentSession",
  false,
);

/**
 * Whether the active pane has a current working directory
 * Used by: terminal.openInVSCode
 */
export const hasCwd = new ContextKey<boolean>("hasCwd", false);

/**
 * Whether the targeted pane's working directory is a git repository. Only the
 * tab and pane menu builders set it, for the pane they target.
 * Used by: agent split and worktree menu items (visibility)
 */
export const hasGitRepo = new ContextKey<boolean>("hasGitRepo", false);

/**
 * Whether the tab has any panes with active worktrees
 * Used by: tab cleanup commands (menu visibility)
 */
export const tabHasWorktrees = new ContextKey<boolean>(
  "tabHasWorktrees",
  false,
);
