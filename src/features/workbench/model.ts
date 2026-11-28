import type {
  BrowserPane as SharedBrowserPane,
  CanvasPane as SharedCanvasPane,
  EditorPane as SharedEditorPane,
  PageIcon,
  PaneType,
  TerminalPane as SharedTerminalPane,
  TabMetadata,
} from "@shared/types/panes";
import type { ContextMenuOptions } from "@shared/commands";

/* Layout types */

type Identifiable = { id: string };
type Resizable = { size?: number };

export type LayoutPaneNode = {
  type: "pane";
  paneId: string;
  collapsed?: boolean;
} & Identifiable &
  Resizable;

export type SplitDirection = "row" | "column";

export type LayoutSplitNode = {
  type: "split";
  direction: SplitDirection;
  children: LayoutNode[];
} & Identifiable &
  Resizable;

export type LayoutNode = LayoutPaneNode | LayoutSplitNode;

/* Tab and pane types */

/**
 * Runtime metadata for panes associated with an agent session.
 */
type AgentPaneMetadata = {
  agentSessionId?: string;
  agentBranchName?: string;
  agentBaseBranch?: string | null;
  agentRepoRoot?: string;
  agentWorktreePath?: string;
};

export type TerminalPane = Omit<SharedTerminalPane, "cwd"> &
  AgentPaneMetadata & {
    sessionId: string;
    cwd: string | null;
    title?: string;
  };

/**
 * What a pane's label shows before it: its page's icon, or "loading" while a
 * new site's is on its way, which only lasts while the app runs
 */
export type PaneIcon = PageIcon | "loading";

export type BrowserPane = Omit<
  SharedBrowserPane,
  "url" | "navigation" | "icon"
> & {
  url: string;
  title?: string;
  icon?: PaneIcon;
  /** The page's web contents, once it attaches, which main saves its history from */
  webContentsId?: number;
  /**
   * Whether the page has made sound in the last two seconds, even muted, which
   * only lasts while the app runs
   */
  audible?: boolean;
  /** Whether the user muted the page, which only lasts while the app runs */
  muted?: boolean;
};

/**
 * What a label shows of the sound its pages make: that they're playing it, or
 * that the user muted them, which shows until they unmute
 */
export type PaneSound = "playing" | "muted";

export type EditorPane = Omit<SharedEditorPane, "cwd"> &
  AgentPaneMetadata & {
    cwd: string;
    /** Closes the pane once its file saves, e.g. for `conduit edit --quick`. Never saved. */
    closeOnSave?: boolean;
  };

export type CanvasPane = SharedCanvasPane;

export type Pane = TerminalPane | BrowserPane | EditorPane | CanvasPane;

export type Tab = TabMetadata & {
  panes: Record<string, Pane>;
  layout: LayoutNode;
  activePaneId: string;
  /** Shown in the quick pane rather than the strip, and never saved */
  quick?: true;
} & Identifiable;

export type NewTabOptions = {
  command?: string;
  title?: string;
  quick?: boolean;
};

/* Hyper terminal types */

type HyperTerminalState = "visible" | "minimized";

export type HyperTerminalPosition = { x: number; y: number };

export type HyperTerminal = {
  terminalId: string;
  paneId: string;
  cwd: string | null;
  state: HyperTerminalState;
  position: HyperTerminalPosition | null;
};

/* Command palette types */

export type Command = {
  label: string;
  description?: string;
  category?: string;
  keybinding?: string;
  run: () => Promise<void> | void;
} & Identifiable;

/* Notification types */

type NotificationKind = "info" | "success" | "error";

type NotificationAction = {
  label: string;
  onClick: () => void;
};

export type Notification = {
  id: string;
  kind: NotificationKind;
  message: string;
  details?: string;
  persistent?: boolean;
  actions?: NotificationAction[];
  createdAt: number;
};

declare module "@shared/rpc" {
  interface Events {
    workbench: {
      /** File > New Tab. */
      newTabRequested: void;
      /** The item clicked in a menu from `showContextMenu`. */
      contextMenuCommand: ContextMenuOptions & { commandId: string };
      /**
       * The window is closing once the page calls `readyToClose`, or after a
       * few seconds without it.
       */
      beforeClose: void;
    };
  }
}

/* Pane actions, the buttons a pane's fan offers for opening a pane beside it */

/** The fan lays out this many buttons */
export const MAX_ACTIONS = 5;

export interface TerminalConfig {
  command: string;
  cwd?: string;
  /** Runs before the terminal is created, to validate or set it up */
  preCommandId?: string;
}

export interface EditorConfig {
  cwd?: string;
}

export interface BrowserConfig {
  url: string;
}

/** A canvas action's config is empty, like an editor's without a cwd */
export type PaneConfig = TerminalConfig | EditorConfig | BrowserConfig;

export interface Action {
  name: string;
  /** A lucide-react icon's id */
  icon: string;
  /** Whether the fan shows it */
  enabled: boolean;
  paneType: PaneType;
  config: PaneConfig;
}

export function isTerminalConfig(config: PaneConfig): config is TerminalConfig {
  return "command" in config;
}

export function isEditorConfig(config: PaneConfig): config is EditorConfig {
  return !("command" in config) && !("url" in config);
}

export function isBrowserConfig(config: PaneConfig): config is BrowserConfig {
  return "url" in config;
}

export const DEFAULT_PANE_ACTIONS: Action[] = [
  {
    name: "Agent",
    icon: "bot",
    enabled: true,
    paneType: "terminal",
    config: {
      command: "copilot",
      preCommandId: "create-agent-session",
    },
  },
  {
    name: "Editor",
    icon: "code",
    enabled: true,
    paneType: "editor",
    config: {},
  },
  {
    name: "Browser",
    icon: "globe",
    enabled: true,
    paneType: "browser",
    config: {
      url: "https://github.com",
    },
  },
  {
    name: "Canvas",
    icon: "palette",
    enabled: true,
    paneType: "canvas",
    config: {},
  },
];
