import { useCliClient } from "@/cli/useCliClient";
import { useCommandSystem } from "@/commands/hooks/useCommandSystem";
import { useKeybindingDispatch } from "@/commands/hooks/useKeybindingDispatch";
import { TabContentPortalProvider } from "@features/workbench/components/layout/normal/TabContentPortalContext";
import { TabLayout } from "@features/workbench/components/layout/normal/TabLayout";
import { TabsOverview } from "@features/workbench/components/layout/overview/TabsOverview";
import { HyperTerminal } from "@features/workbench/components/layout/quick/HyperTerminal";
import { QuickPanes } from "@features/workbench/components/layout/quick/QuickPanes";
import { GlobalEditorContainer } from "@features/editor/components/GlobalEditorContainer";
import { useDownloadToasts } from "@features/browser/components/useDownloadToasts";
import { updateTerminalThemes } from "@features/terminal/client/xtermCache";
import { NotificationCenter } from "@features/workbench/components/NotificationCenter";
import { AgentDialogs } from "@features/agents/components/AgentDialogs";
import { QuickOpen } from "@features/workbench/components/palette/QuickOpen";
import { WorkspaceDialogs } from "@features/workspaces/components/WorkspaceDialogs";
import { SettingsDialog } from "@features/settings/components/SettingsDialog";
import { Sidebar } from "@features/workbench/components/sidebar/Sidebar";
import { TabDialogs } from "@features/workbench/components/tabs/TabDialogs";
import { TabStrip } from "@features/workbench/components/tabs/TabStrip";
import { TitleBar } from "@features/workbench/components/title/TitleBar";
import { Drawer, DrawerContent } from "@/ui/drawer";
import { useAutoUpdater } from "@features/updates/components/useAutoUpdater";
import { useContextMenu } from "@/commands/hooks/useContextMenu";
import { useLayoutResizing } from "@features/workbench/components/layout/useLayoutResizing";
import { useSettings } from "@features/settings/client/queries";
import { useCurrentWorkspace } from "@features/workspaces/client/queries";
import { restoreAtLaunch } from "@features/workspaces/client/actions";
import { flush, startAutosave } from "@features/workspaces/client/autosave";
import {
  closeHyperTerminal,
  handleHyperTerminalExit,
  minimizeHyperTerminal,
  moveHyperTerminalToTab,
  updateHyperTerminalPosition,
} from "@features/workbench/client/actions/hyperTerminal";
import { registerTabEventHandlers } from "@features/workbench/client/actions/tab";
import {
  activeTabAtom,
  applicationModeAtom,
  hyperTerminalsAtom,
  stripTabsAtom,
} from "@features/workbench/client/atoms";
import { applyTheme, watchSystemTheme } from "@/utils/theme";
import { useSelector } from "@tanstack/react-store";
import { useEffect, useRef, useState } from "react";

const api = window.conduit;

export function App() {
  const applicationMode = useSelector(applicationModeAtom);
  const hyperTerminals = useSelector(hyperTerminalsAtom);

  const {
    tabPosition,
    alwaysShowTabs,
    homeDirectory,
    theme,
    themeOverrides,
    dotfilesRepo,
  } = useSettings((s) => ({
    tabPosition: s.tabPosition,
    alwaysShowTabs: s.alwaysShowTabs,
    homeDirectory: s.homeDirectory,
    theme: s.theme,
    themeOverrides: s.themeOverrides,
    dotfilesRepo: s.dotfilesRepo,
  }));

  // Apply theme (and terminal colors) on change, and on system theme
  // changes when in "system" mode
  useEffect(() => {
    const apply = () => {
      applyTheme(theme, themeOverrides);
      updateTerminalThemes();
    };
    apply();
    return watchSystemTheme(theme, apply);
  }, [theme, themeOverrides]);

  const { resizingNode, handleResizeStart } = useLayoutResizing();

  const [isTabDrawerOpen, setIsTabDrawerOpen] = useState(false);
  const workspaceName = useCurrentWorkspace();

  // Active CWD - tracks the active pane's CWD with "sticky" behavior.
  // When the active pane is a terminal or editor, use its CWD and remember it.
  // When the active pane is a browser or other type, keep the last known CWD.
  // This is used by components that need to know the "current" directory context.
  const currentPaneCwd = useSelector(activeTabAtom, (tab) => {
    const pane = tab?.panes[tab.activePaneId];
    return pane?.type === "terminal" || pane?.type === "editor"
      ? (pane.cwd ?? homeDirectory)
      : null;
  });
  const [lastKnownCwd, setLastKnownCwd] = useState(currentPaneCwd);
  if (currentPaneCwd !== null && currentPaneCwd !== lastKnownCwd) {
    setLastKnownCwd(currentPaneCwd);
  }
  const activeCwd = currentPaneCwd ?? lastKnownCwd ?? homeDirectory;

  useCliClient(activeCwd);

  // TODO: Once we ship a web variant of Conduit, this should
  // be conditioned on whether we're running in Electron or not.
  useAutoUpdater();
  useDownloadToasts();

  // Initialize command system and wire up keyboard dispatch
  const commandSystem = useCommandSystem({
    homeDirectory,
    dotfilesRepo,
    workspaceName,
  });

  useKeybindingDispatch(
    commandSystem?.commandRegistry,
    commandSystem?.keybindingRegistry,
  );

  useEffect(() => {
    return registerTabEventHandlers();
  }, []);

  // Mouse position tracking for auto-hiding drawer
  useEffect(() => {
    // Only track mouse if we're using drawer mode (not alwaysShowTabs), and
    // not under a quick pane, which keeps the strip out of reach
    if (alwaysShowTabs || applicationMode === "quick") {
      setIsTabDrawerOpen(false);
      return;
    }

    const handleMouseMove = (e: MouseEvent) => {
      const TRIGGER_ZONE_HEIGHT = 30; // 30px from top or bottom
      const windowHeight = window.innerHeight;

      if (tabPosition === "top") {
        // Show drawer when mouse is in top 30px
        setIsTabDrawerOpen(e.clientY <= TRIGGER_ZONE_HEIGHT);
      } else {
        // Show drawer when mouse is in bottom 30px
        setIsTabDrawerOpen(e.clientY >= windowHeight - TRIGGER_ZONE_HEIGHT);
      }
    };

    window.addEventListener("mousemove", handleMouseMove);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
    };
  }, [alwaysShowTabs, applicationMode, tabPosition]);

  const hasInitializedTabsRef = useRef(false);

  useEffect(() => {
    if (hasInitializedTabsRef.current) {
      return;
    }

    hasInitializedTabsRef.current = true;

    void restoreAtLaunch().finally(() => {
      startAutosave();
      // Once the tabs have painted, so the window doesn't open without them.
      requestAnimationFrame(() =>
        requestAnimationFrame(() => void api.workbench.opened()),
      );
    });
  }, []);

  useEffect(() => {
    const unsubscribeExit = api.terminal.on("exit", ({ sessionId }) => {
      handleHyperTerminalExit(sessionId);
    });

    const unsubscribeBeforeClose = api.workbench.on("beforeClose", () => {
      void flush().finally(() => api.workbench.readyToClose());
    });

    return () => {
      unsubscribeExit();
      unsubscribeBeforeClose();
    };
  }, []);

  const handleContextMenu = useContextMenu({
    canChangeTitle: (_tabId: string) => {
      const tabCount = stripTabsAtom.get().length;
      if (tabCount > 1) {
        return true;
      }

      if (tabCount === 1) {
        return alwaysShowTabs;
      }

      return false;
    },
  });

  const shouldUseDrawer = !alwaysShowTabs;

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden rounded-xl">
      <TitleBar />

      <TabContentPortalProvider>
        {/* Global container for editor panes - keeps editors alive across tab switches */}
        <GlobalEditorContainer />

        {/* Main content area - relative container for sidebar overlay */}
        <div className="relative flex-1 flex flex-col min-h-0">
          {/* Top positioned tabs */}
          {tabPosition === "top" && !shouldUseDrawer && (
            <TabStrip
              onTabContextMenu={handleContextMenu}
              position={tabPosition}
            />
          )}

          {shouldUseDrawer && tabPosition === "top" && (
            <Drawer
              direction="top"
              open={isTabDrawerOpen}
              onOpenChange={setIsTabDrawerOpen}
            >
              <DrawerContent>
                <TabStrip
                  onTabContextMenu={handleContextMenu}
                  position={tabPosition}
                />
              </DrawerContent>
            </Drawer>
          )}

          <div className="relative flex-1 flex min-h-0">
            <div
              className={`flex-1 flex min-h-0 ${
                applicationMode === "overview"
                  ? "opacity-0 pointer-events-none"
                  : ""
              }`}
              aria-hidden={applicationMode === "overview" ? true : undefined}
            >
              <TabLayout
                handleContextMenu={handleContextMenu}
                handleResizeStart={handleResizeStart}
                resizingNode={resizingNode}
              />
            </div>

            {applicationMode === "overview" ? (
              <div className="absolute inset-0 flex min-h-0">
                <TabsOverview />
              </div>
            ) : null}
          </div>

          {/* Bottom positioned tabs */}
          {tabPosition === "bottom" && !shouldUseDrawer && (
            <TabStrip
              onTabContextMenu={handleContextMenu}
              position={tabPosition}
            />
          )}

          {shouldUseDrawer && tabPosition === "bottom" && (
            <Drawer
              direction="bottom"
              open={isTabDrawerOpen}
              onOpenChange={setIsTabDrawerOpen}
            >
              <DrawerContent>
                <TabStrip
                  onTabContextMenu={handleContextMenu}
                  position={tabPosition}
                />
              </DrawerContent>
            </Drawer>
          )}

          {/* Sidebar overlay - covers tab strip and content but not title bar */}
          <Sidebar cwd={activeCwd} />
        </div>

        <QuickPanes />
      </TabContentPortalProvider>

      <NotificationCenter />

      {/* Dialogs */}

      <TabDialogs />

      <QuickOpen cwd={activeCwd} />

      {hyperTerminals
        .filter((terminal) => terminal.state === "visible")
        .map((terminal, index) => (
          <HyperTerminal
            key={terminal.terminalId}
            terminal={terminal}
            index={index}
            hidden={applicationMode !== "normal"}
            onClose={() => closeHyperTerminal(terminal.terminalId)}
            onMinimize={() => minimizeHyperTerminal(terminal.terminalId)}
            onMaximize={() =>
              moveHyperTerminalToTab(terminal.terminalId, terminal.cwd, {
                quick: true,
              })
            }
            onOpenAsTab={() =>
              moveHyperTerminalToTab(terminal.terminalId, terminal.cwd)
            }
            onPositionChange={(position) =>
              updateHyperTerminalPosition(terminal.terminalId, position)
            }
          />
        ))}

      <WorkspaceDialogs />

      <AgentDialogs />

      <SettingsDialog />
    </div>
  );
}
