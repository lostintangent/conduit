import { type Action, DEFAULT_PANE_ACTIONS } from "@features/workbench/model";

export type ThemeMode = "light" | "dark" | "system";

export type TabPosition = "top" | "bottom";

export type ThemeOverrides = {
  input?: string;
  border?: string;
  foreground?: string;
  selection?: string;
  accent?: string;
  background?: string;
  elevated?: string;
};

export type AgentConfig = {
  id: string;
  name: string;
  command: string;
  interactiveCommand?: string;
  isDefault?: boolean;
};

/** The instances to launch of each agent, by its ID. An agent with none launches once. */
export type AgentInstances = {
  [agentId: string]: {
    instances?: { id: string; instructions?: string }[];
  };
};

export type LaunchGroup = {
  id: string;
  name: string;
  agentIds: string[];
  agentInstances?: AgentInstances;
};

export type PlayButtonTarget = "hyper" | "newPane";

export type TerminalLinkTarget = "pane" | "sidebar" | "default";

export type UserSettings = {
  // UI/Layout settings
  tabPosition: TabPosition;
  alwaysShowTabs: boolean;
  useGradientBorders: boolean;
  dimInactivePanes: boolean;
  alwaysHighlightActivePane: boolean;
  theme: ThemeMode;
  themeOverrides?: ThemeOverrides;

  // Terminal settings
  dotfilesRepo?: string;
  terminalShell?: string;
  terminalFontFamily: string;
  terminalFontSize: number;
  terminalLinkTarget: TerminalLinkTarget;
  showTerminalRuler: boolean;
  showTabState: boolean;

  // Editor settings
  useConduitAsEditor: boolean;
  trackUnseenChangesInReviewMode: boolean; // Show unseen indicators for externally modified files in Review Mode

  // Repository shortcuts
  showLaunchButton: boolean;
  showPlayButton: boolean;
  playButtonTarget: PlayButtonTarget;

  /** The user's home folder, which main fills in rather than saves */
  homeDirectory: string;

  // Agent settings
  agents: AgentConfig[];
  launchGroups: LaunchGroup[];
  terminalPromptBufferLines: number;

  /** The buttons a pane's fan offers for opening a pane beside it */
  paneActions: Action[];
};

/**
 * Every setting that has a default. Main fills in whatever settings.json
 * leaves out from these.
 */
export const defaultSettings: Omit<UserSettings, "homeDirectory"> = {
  tabPosition: "bottom",
  alwaysShowTabs: true,
  useGradientBorders: false,
  dimInactivePanes: false,
  alwaysHighlightActivePane: false,
  theme: "dark",

  terminalFontFamily: '"Fira Code", Menlo, Monaco, "Courier New", monospace',
  terminalFontSize: 13,
  terminalLinkTarget: "pane",
  showTerminalRuler: false,
  showTabState: true,

  useConduitAsEditor: true,
  trackUnseenChangesInReviewMode: true,

  showLaunchButton: false,
  showPlayButton: false,
  playButtonTarget: "newPane",

  agents: [],
  launchGroups: [],
  terminalPromptBufferLines: 100,

  paneActions: DEFAULT_PANE_ACTIONS,
};

declare module "@shared/rpc" {
  interface Events {
    /** settings.json changed outside the app, for example by hand or a dotfiles pull. */
    settings: { changed: UserSettings };
  }
}
