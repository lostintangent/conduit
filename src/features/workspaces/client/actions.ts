import {
  activeTabIdAtom,
  stripTabsAtom,
  tabsAtom,
} from "@features/workbench/client/atoms";
import type { LayoutNode, Pane, Tab } from "@features/workbench/model";
import type { TerminalPane as SharedTerminalPane } from "@shared/types/panes";
import type { Workspace } from "../model";
import { enqueueNotification } from "@features/workbench/client/actions/notifications";
import { closeTab, openTab } from "@features/workbench/client/actions/tab";
import { walkLayout } from "@features/workbench/client/layout";
import { openSidebarPage } from "@features/browser/client/sidebar";
import { restorePagesOnOpen } from "@features/browser/client/webview";
import { queryClient, runMutation } from "@/query";
import { switching } from "./autosave";
import { workspaceMutations, workspacesQuery } from "./queries";

const api = window.conduit;

type WorkspacePane = Workspace["tabs"][number]["panes"][number];
type WorkspaceTerminalPane = WorkspacePane & SharedTerminalPane;

/**
 * Reopens what was open when Conduit last quit: the named workspace, or else
 * the window's unnamed tabs. When that can't open, or the page keeps crashing,
 * the window starts over with a new tab, and the last session stays in the
 * list where that tab can't save over it.
 */
export async function restoreAtLaunch() {
  try {
    const state = await queryClient.ensureQueryData(workspacesQuery);
    const last =
      state.workspaces.find((saved) => saved.name === state.current) ??
      state.untitled;
    if (last?.tabs.length) {
      if (await api.workbench.reloadedAfterCrashLoop()) {
        await recoverLastSession();
      } else {
        await restoreTabs(last);
      }
    }
  } catch (error) {
    console.error("[Workspaces] Couldn't reopen the last session:", error);
    const keptIn = await recoverLastSession();
    enqueueNotification({
      kind: "error",
      message: "Couldn't reopen your last session",
      details: [
        keptIn && `Your tabs are saved as “${keptIn}”.`,
        (error as Error).message,
      ]
        .filter(Boolean)
        .join("\n"),
    });
  }
  if (stripTabsAtom.get().length === 0) await openTab();
}

function recoverLastSession() {
  // Its own error toast is enough.
  return runMutation(workspaceMutations.recoverLastSession(), undefined).catch(
    () => undefined,
  );
}

/**
 * Opens a saved workspace in place of the window's tabs, once they've saved
 * into the workspace that was open.
 */
export function openWorkspace(name: string) {
  return switching(async () => {
    const state = await queryClient.ensureQueryData(workspacesQuery);
    if (state.current === name) return;
    const workspace = state.workspaces.find((saved) => saved.name === name);
    if (!workspace) throw new Error(`Workspace "${name}" not found`);

    // Marked open only once its tabs are, so a restore that fails can't
    // leave the window's tabs saving into it
    await restoreTabs(workspace);
    await runMutation(workspaceMutations.setCurrent(), name);
  });
}

/**
 * Goes back to the anonymous workspace, with the tabs it had when a named
 * one opened over it.
 */
export function closeWorkspace() {
  return switching(async () => {
    const state = await queryClient.ensureQueryData(workspacesQuery);
    if (!state.current) return;

    await restoreTabs(state.untitled ?? { tabs: [] });
    await runMutation(workspaceMutations.setCurrent(), null);
  });
}

/** Saves the window's tabs under a name, and opens that workspace. */
export function saveWorkspaceAs(name: string) {
  return switching(async () => {
    await runMutation(workspaceMutations.saveAs(), name);
  });
}

/**
 * Replaces the window's tabs and sidebar page with a workspace's, starting
 * its terminals, and its pages with their back/forward history. A workspace without a name is
 * the anonymous one, and one without tabs gets a new one. If a terminal can't
 * start, the ones that did are closed and the window's tabs stay as they were.
 */
async function restoreTabs(
  workspace: Pick<Workspace, "tabs" | "activeTabId" | "sidebarPage"> & {
    name?: string;
  },
) {
  // The shells it started, to close if the rest can't start
  const started: string[] = [];

  let workspaceTabs: Tab[];
  let pages: string[];
  try {
    workspaceTabs = await startTabs(
      workspace.tabs,
      started,
      shownTerminals(
        workspace.tabs.find((tab) => tab.id === workspace.activeTabId),
      ),
    );
    pages = await api.workspaces.stagePages(workspace.name ?? null);
  } catch (error) {
    await Promise.allSettled(
      started.map((sessionId) => api.terminal.close(sessionId)),
    );
    throw error;
  }

  closeAllTabs();

  restorePagesOnOpen(pages);
  tabsAtom.set(workspaceTabs);
  // Workspace files can be edited by hand, so a field may be missing.
  activeTabIdAtom.set(workspace.activeTabId ?? null);
  openSidebarPage(workspace.sidebarPage);
  if (workspaceTabs.length === 0) await openTab();
}

/**
 * The terminal panes the window shows as it opens a workspace. The window may
 * not be the size they were saved at, like one that zooms to fill the screen
 * only as it shows, and a shell that starts wider than its pane leaves a stray
 * line. So these start once their panes have fit. The rest start at their
 * saved size so their commands run, since their panes can't fit until they're
 * shown.
 */
function shownTerminals(tab: Workspace["tabs"][number] | undefined) {
  const shown = new Set<string>();
  if (!tab?.layout) return shown;
  walkLayout(tab.layout as LayoutNode, ({ node }) => {
    if (node.type !== "pane" || node.collapsed) return;
    const pane = tab.panes.find((candidate) => candidate.id === node.paneId);
    if (pane?.type === "terminal") {
      shown.add(pane.id);
    }
  });
  return shown;
}

async function startTabs(
  tabs: Workspace["tabs"],
  started: string[],
  shown: Set<string>,
) {
  const workspaceTabs: Tab[] = [];
  for (const workspaceTab of tabs) {
    const panes: Record<string, Pane> = {};
    for (const pane of workspaceTab.panes) {
      if (pane.type !== "terminal") {
        panes[pane.id] = { ...(pane as Pane) };
        continue;
      }

      // A clone, which Conduit no longer has, saved only the pane whose shell
      // it showed, so it reopens as a shell of its own in its folder.
      const { cloneOf: _cloneOf, ...saved } = pane as WorkspaceTerminalPane & {
        cloneOf?: string;
      };
      const session = await api.terminal.create({
        cwd: saved.cwd ?? undefined,
        command: saved.command || undefined,
        ...(shown.has(saved.id)
          ? { waitForSize: true }
          : { cols: saved.cols, rows: saved.rows }),
      });
      started.push(session.sessionId);
      panes[saved.id] = { ...(saved as Pane), ...session };
    }

    const tab: Tab = {
      ...workspaceTab,
      panes,
      layout: workspaceTab.layout as LayoutNode,
    };

    workspaceTabs.push(tab);
  }
  return workspaceTabs;
}

function closeAllTabs() {
  tabsAtom
    .get()
    .forEach((tab) =>
      closeTab(tab.id, { force: true, openReplacement: false }),
    );
}
