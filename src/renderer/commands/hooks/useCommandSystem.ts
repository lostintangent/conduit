import {
  type CommandRegistry,
  type ContextKeyService,
  getCommandRegistry,
  getContextKeyService,
  getKeybindingRegistry,
  type KeybindingRegistry,
} from "@/commands";
import { registerApplicationCommands } from "@/commands/applicationCommands";
import {
  getUserKeybindingsPath,
  loadUserKeybindings,
  watchKeybindingsFile,
} from "@/commands/keybindings/userKeybindings";
import {
  activeTabAtom,
  activeTabIdAtom,
  keybindingsAtom,
  quickTabsAtom,
  stripTabsAtom,
  tabsAtom,
} from "@features/workbench/client/atoms";
import { layoutHasCustomSizes } from "@features/workbench/client/layout";
import { registerMenuContextBuilders } from "@features/workbench/client/menuContexts";
import { useEffect, useState } from "react";

export interface CommandSystemState {
  commandRegistry: CommandRegistry;
  keybindingRegistry: KeybindingRegistry;
  contextKeyService: ContextKeyService;
  isReady: boolean;
}

export interface UseCommandSystemOptions {
  homeDirectory?: string | null;
  dotfilesRepo?: string;
  workspaceName?: string | null;
}

/**
 * Initializes and manages the command system
 *
 * This hook:
 * - Initializes the command registry and keybinding registry
 * - Registers application commands
 * - Sets up the context builder with current app state
 * - Manages the keybindings atom for reactive updates
 *
 * @returns Command system state with registries and ready flag
 */
export function useCommandSystem(
  options: UseCommandSystemOptions,
): CommandSystemState | null {
  const { homeDirectory, dotfilesRepo, workspaceName } = options;
  const setKeybindings = keybindingsAtom.set;

  const [commandSystem, setCommandSystem] = useState<{
    commandRegistry: CommandRegistry;
    keybindingRegistry: KeybindingRegistry;
    contextKeyService: ContextKeyService;
  } | null>(null);

  // Initialize command system ONCE
  useEffect(() => {
    const initialize = async () => {
      const commandRegistry = getCommandRegistry();
      const keybindingRegistry = getKeybindingRegistry();
      const contextKeyService = getContextKeyService();

      // Register application-level commands
      registerApplicationCommands(commandRegistry);

      // Register menu context builders
      registerMenuContextBuilders();

      // Populate keybindings atom, with user overrides if homeDirectory is available
      if (homeDirectory) {
        const keybindingsPath = getUserKeybindingsPath(homeDirectory);
        await loadUserKeybindings(keybindingRegistry, keybindingsPath);
      } else {
        setKeybindings(keybindingRegistry.getAllKeybindings());
      }

      setCommandSystem({
        commandRegistry,
        keybindingRegistry,
        contextKeyService,
      });
    };

    initialize();
  }, [setKeybindings, homeDirectory]);

  // Commands read the tabs when they run, so only the workspace name
  // reinstalls the builder
  useEffect(() => {
    commandSystem?.commandRegistry.setContextBuilder(() => ({
      activeTab: activeTabAtom.get(),
      activePaneId: activeTabAtom.get()?.activePaneId ?? null,
      allTabs: tabsAtom.get(),
      workspaceName: workspaceName ?? null,
    }));
  }, [commandSystem, workspaceName]);

  // Update context keys whenever app state changes
  useEffect(() => {
    if (!commandSystem?.contextKeyService) {
      return;
    }

    const contextKeyService = commandSystem.contextKeyService;
    contextKeyService.setGlobal("hasWorkspace", !!workspaceName);
    contextKeyService.setGlobal("dotfilesEnabled", !!dotfilesRepo);
  }, [commandSystem, workspaceName, dotfilesRepo]);

  // Tab and pane keys follow every tab update, through subscriptions so pane
  // title changes don't re-render the app. Re-applying them also puts back the
  // keys a context menu set for the tab or pane it opened on.
  useEffect(() => {
    const contextKeyService = commandSystem?.contextKeyService;
    if (!contextKeyService) {
      return;
    }

    const applyTabKeys = () => {
      const tab = activeTabAtom.get();
      const activePane = tab?.activePaneId
        ? tab.panes[tab.activePaneId]
        : undefined;
      contextKeyService.setGlobal("tabCount", stripTabsAtom.get().length);
      contextKeyService.setGlobal(
        "quickPaneOpen",
        quickTabsAtom.get().length > 0,
      );
      contextKeyService.setGlobal("hasActivePane", !!tab?.activePaneId);
      contextKeyService.setGlobal("tabIsLocked", Boolean(tab?.locked));
      contextKeyService.setGlobal(
        "hasCustomLayout",
        tab ? layoutHasCustomSizes(tab.layout) : false,
      );
      // Pane-level keys describe the active pane, and clear when there is none
      contextKeyService.setGlobal("activePaneType", activePane?.type ?? "");
      contextKeyService.setGlobal(
        "isInAgentSession",
        activePane?.type === "terminal" || activePane?.type === "editor"
          ? !!activePane.agentSessionId
          : false,
      );
      contextKeyService.setGlobal(
        "hasCwd",
        activePane?.type === "terminal" && !!activePane.cwd,
      );
      // Active pane is never collapsed (you can't interact with collapsed panes)
      contextKeyService.setGlobal("paneIsCollapsed", false);
      // For command palette, assume pane can be collapsed if there are multiple panes
      contextKeyService.setGlobal(
        "paneCanBeCollapsed",
        !!activePane && Object.keys(tab?.panes ?? {}).length > 1,
      );
    };

    applyTabKeys();
    const subscriptions = [
      tabsAtom.subscribe(applyTabKeys),
      activeTabIdAtom.subscribe(applyTabKeys),
    ];
    return () => {
      for (const subscription of subscriptions) subscription.unsubscribe();
    };
  }, [commandSystem]);

  // Watch keybindings file for external changes
  useEffect(() => {
    if (!commandSystem?.keybindingRegistry || !homeDirectory) {
      return;
    }

    const keybindingsPath = getUserKeybindingsPath(homeDirectory);

    const unwatch = watchKeybindingsFile(keybindingsPath, () =>
      loadUserKeybindings(commandSystem.keybindingRegistry, keybindingsPath),
    );

    return () => {
      unwatch();
    };
  }, [commandSystem, homeDirectory]);

  // Return null until command system is initialized
  if (!commandSystem) {
    return null;
  }

  return {
    commandRegistry: commandSystem.commandRegistry,
    keybindingRegistry: commandSystem.keybindingRegistry,
    contextKeyService: commandSystem.contextKeyService,
    isReady: true,
  };
}
