import type { WhenClause } from "../whenClauses/WhenClause";
import type { KeybindingDescriptor } from "../keybindings/types";
import type { MenuContribution } from "../menus/types";
import type { Tab } from "@features/workbench/model";

/**
 * What a command reads about the app when it runs. Commands change the app
 * through its atoms and actions, so this only describes it.
 */
export interface CommandContext {
  readonly activeTab: Tab | null;
  readonly activePaneId: string | null;
  readonly allTabs: Tab[];
  readonly workspaceName: string | null;
}

/**
 * Command descriptor with typed context
 */
export interface CommandDescriptor<
  TContext extends CommandContext = CommandContext,
> {
  /** Unique command identifier */
  id: string;

  /** Human-readable title */
  title: string;

  /** Category for Command Palette */
  category?: string;

  /** Description shown in Command Palette */
  description?: string;

  /** Icon identifier */
  icon?: string;

  /** When clause (command enabled when true) */
  when?: WhenClause;

  /** Keyboard shortcuts */
  keybinding?: KeybindingDescriptor | KeybindingDescriptor[];

  /** Menu contributions */
  menu?: MenuContribution | MenuContribution[];

  /** Command handler - can return a value or void */
  run: (context: TContext, ...args: unknown[]) => unknown | Promise<unknown>;
}

/**
 * Disposable resource
 */
export interface Disposable {
  dispose(): void;
}
