type AutomationBoundingBox = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type BrowserElementDescriptor = {
  handle: string;
  tag: string;
  text?: string;
  name?: string;
  role?: string;
  attributes: Record<string, string>;
  boundingBox: AutomationBoundingBox;
  selector?: string;
  visible: boolean;
};

export type BrowserQueryArgs = {
  paneId?: string;
  selector?: string;
  contextHandle?: string;
  text?: string;
  role?: string;
  maxResults?: number;
  timeout?: number;
  dumpTree?: boolean;
};

export type BrowserClickArgs = {
  handle: string;
  paneId?: string;
  button?: "left" | "middle" | "right";
  clicks?: number;
  offset?: { x?: number; y?: number };
};

export type BrowserHoverArgs = {
  handle: string;
  paneId?: string;
  offset?: { x?: number; y?: number };
};

export type BrowserFocusArgs = {
  handle: string;
  paneId?: string;
  scroll?: boolean;
};

export type BrowserTypeArgs = {
  handle: string;
  text: string;
  paneId?: string;
  submit?: boolean;
  delay?: number;
  replace?: boolean;
};

export type BrowserKeysArgs = {
  keys: string[];
  paneId?: string;
};

export type BrowserScrollArgs = {
  paneId?: string;
  handle?: string;
  x?: number;
  y?: number;
  direction?: "up" | "down" | "left" | "right";
  smooth?: boolean;
};

export type BrowserWaitArgs = {
  paneId?: string;
  state?: "domcontentloaded" | "networkidle";
  selector?: string;
  timeout?: number;
};

export type BrowserCaptureArgs = {
  paneId?: string;
};

import type { CliCommandArgs, CliCommandResult } from "@shared/cli/types";
import type { KeyChord } from "@/commands/keybindings/types";

/** The commands that run in the page, through the webview's preload. */
export const BROWSER_AUTOMATION_ACTIONS = [
  "query",
  "click",
  "hover",
  "focus",
  "type",
  "keys",
  "scroll",
  "wait",
] as const;

export type BrowserAutomationAction =
  (typeof BROWSER_AUTOMATION_ACTIONS)[number];

/* Type utilities for extracting command args and results */

// Every automation command targets an optional pane. Spelling it out keeps
// `paneId` visible when `Name` is still generic.
export type BrowserAutomationCommandArgs<Name extends BrowserAutomationAction> =
  CliCommandArgs<`browser-${Name}`> & { paneId?: string };

export type BrowserAutomationCommandResult<
  Name extends BrowserAutomationAction,
> = CliCommandResult<`browser-${Name}`>;

/**
 * IPC request sent from renderer to preload webview to invoke an automation command.
 */
export type BrowserAutomationRequest<
  T extends BrowserAutomationAction = BrowserAutomationAction,
> = {
  requestId: string;
  name: T;
  args: BrowserAutomationCommandArgs<T>;
};

/**
 * IPC response sent from preload webview back to renderer with the automation result.
 */
export type BrowserAutomationResponse<
  T extends BrowserAutomationAction = BrowserAutomationAction,
> = {
  requestId: string;
  result?: BrowserAutomationCommandResult<T>;
  error?: string;
};

/** A key that runs something in the app, which a page hands back to it */
export interface AppKey {
  chord: KeyChord;
  /** Whether it starts a two-part keybinding, like Cmd+K in Cmd+K Cmd+S */
  startsChord: boolean;
  /** Whether the page may use it first, which hands it over only if not */
  pageFirst?: boolean;
}

/** A key the page handed to the app, for its dispatcher to run */
export interface HandedKey {
  init: KeyboardEventInit;
  /** Keys held down with it, like "b" in Cmd+Shift+B+Left */
  held: string[];
}

export type BrowserPage = {
  url: string;
  title: string;
};

export type HistoryEntry = BrowserPage & {
  /** When the user last went to the page, in milliseconds since the epoch */
  visitedAt: number;
};

/** The pages the user starred and the ones they visited, newest first. */
export type BrowserLibrary = {
  favorites: BrowserPage[];
  history: HistoryEntry[];
};

/** A page's download, which saves straight to Downloads. */
export type Download = {
  id: number;
  /** What it's saved as, like "report 2.csv" when Downloads has a report.csv */
  name: string;
  path: string;
  state: "progressing" | "completed" | "failed" | "cancelled";
  /** How much has arrived, from 0 to 1, when the site said how big it is */
  progress?: number;
};

const RESTORE_ADDRESS = "about:blank#conduit-restore?";

/**
 * Where the webview of a page that reopens with its workspace starts. Main
 * gives the page its history back instead, by its pane, or loads its address
 * when it has none.
 */
export function restoreAddress(paneId: string, url: string) {
  return RESTORE_ADDRESS + new URLSearchParams({ pane: paneId, url });
}

/** The pane and address a reopening page's start address names. */
export function parseRestoreAddress(
  src: string | undefined,
): { paneId: string; url: string } | undefined {
  if (!src?.startsWith(RESTORE_ADDRESS)) return;
  const params = new URLSearchParams(src.slice(RESTORE_ADDRESS.length));
  const paneId = params.get("pane");
  const url = params.get("url");
  return paneId && url !== null ? { paneId, url } : undefined;
}

/** The sidebar browser's page, which saves with the workspace. */
export type SidebarPage = {
  url: string;
  /** Whether the sidebar shows it */
  isOpen: boolean;
};

declare module "@shared/rpc" {
  interface Events {
    browser: {
      /** A page opened a link in a new tab, which goes in a pane next to it. */
      newPageRequested: {
        webContentsId: number;
        url: string;
        /** Whether the page stays focused, as after a Cmd-click */
        background: boolean;
      };
      /**
       * A page started making sound, or has stopped for two seconds. A muted
       * page that plays still counts as making it.
       */
      audibleChanged: { webContentsId: number; audible: boolean };
      /** A download started, made progress or finished. */
      downloadUpdated: Download;
      /** The user visited a page, or a visited page got its title. */
      libraryChanged: BrowserLibrary;
    };
  }
}
