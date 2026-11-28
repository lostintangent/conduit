import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Modules like the pane actions read window.conduit as they load
vi.hoisted(() => {
  (window as any).conduit = {};
});

import {
  registerApplicationCommands,
  _resetCommandRegistration,
} from "@/commands/applicationCommands";
import {
  hasActivePane,
  hasWorkspace,
  quickPaneOpen,
} from "@/commands/contextKeys/appContextKeys";
import { ContextKeyService } from "@/commands/contextKeys/ContextKeyServiceImpl";
import { CommandRegistry } from "@/commands/core/CommandRegistryImpl";
import type { CommandDescriptor } from "@/commands/core/types";
import { useKeybindingDispatch } from "@/commands/hooks/useKeybindingDispatch";
import { KeybindingRegistry } from "@/commands/keybindings/KeybindingRegistry";
import { registerBrowserPaneHandlers } from "@features/browser/client/paneHandlers";
import * as focusModeActions from "@features/workbench/client/actions/focusMode";
import * as hyperTerminalActions from "@features/workbench/client/actions/hyperTerminal";
import { navigatePane } from "@features/workbench/client/actions/paneNavigation";
import * as tabActions from "@features/workbench/client/actions/tab";
import {
  applicationModeAtom,
  notificationsAtom,
  setApplicationMode,
} from "@features/workbench/client/atoms";
import type { Tab, TerminalPane } from "@features/workbench/model";
import { closeWorkspace } from "@features/workspaces/client/actions";
import { flush } from "@features/workspaces/client/autosave";
import { ApplicationCommands } from "@shared/commands";
import { renderHook } from "@testing-library/react";
import { commandContext } from "./fixtures";

// Mock store actions
vi.mock("@features/workbench/client/actions/focusMode");
vi.mock("@features/workbench/client/actions/tab");
vi.mock("@features/workbench/client/actions/hyperTerminal");
vi.mock("@features/workspaces/client/actions");
vi.mock("@features/workspaces/client/autosave");
vi.mock("@features/workbench/client/actions/paneNavigation");

describe("applicationCommands", () => {
  let mockRegistry: CommandRegistry;
  let registeredCommands: Map<string, CommandDescriptor>;

  beforeEach(() => {
    vi.clearAllMocks();
    _resetCommandRegistration(); // Reset idempotency flag for each test
    registeredCommands = new Map();

    mockRegistry = {
      registerCommand: vi.fn((descriptor: CommandDescriptor) => {
        registeredCommands.set(descriptor.id, descriptor);
        return { dispose: vi.fn() };
      }),
      executeCommand: vi.fn(),
      getCommand: vi.fn((id: string) => registeredCommands.get(id)),
      getAllCommands: vi.fn(() => Array.from(registeredCommands.values())),
      hasCommand: vi.fn((id: string) => registeredCommands.has(id)),
      setContextBuilder: vi.fn(),
    } as unknown as CommandRegistry;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("registerApplicationCommands", () => {
    it("should register all commands", () => {
      registerApplicationCommands(mockRegistry);

      expect(mockRegistry.registerCommand).toHaveBeenCalledTimes(95);

      // View commands
      expect(
        registeredCommands.has(ApplicationCommands.VIEW_TOGGLE_FOCUS_MODE),
      ).toBe(true);
      expect(
        registeredCommands.has(ApplicationCommands.VIEW_TOGGLE_DESIGN_MODE),
      ).toBe(true);
      expect(
        registeredCommands.has(ApplicationCommands.VIEW_OPEN_KEYBINDINGS),
      ).toBe(true);
      expect(
        registeredCommands.has(ApplicationCommands.VIEW_OPEN_PANE_ACTIONS),
      ).toBe(true);
      expect(
        registeredCommands.has(ApplicationCommands.VIEW_SHOW_COMMAND_PALETTE),
      ).toBe(true);
      expect(
        registeredCommands.has(ApplicationCommands.VIEW_RESET_LAYOUT),
      ).toBe(true);

      // Tab commands
      expect(registeredCommands.has(ApplicationCommands.TAB_NEW)).toBe(true);
      expect(registeredCommands.has(ApplicationCommands.TAB_CLOSE)).toBe(true);
      expect(registeredCommands.has(ApplicationCommands.TAB_DUPLICATE)).toBe(
        true,
      );
      expect(
        registeredCommands.has(ApplicationCommands.TAB_DUPLICATE_WITH_CWD),
      ).toBe(true);
      expect(
        registeredCommands.has(ApplicationCommands.TAB_DUPLICATE_INTO_WORKTREE),
      ).toBe(true);
      expect(registeredCommands.has(ApplicationCommands.TAB_RENAME)).toBe(true);

      // Workspace commands
      expect(registeredCommands.has(ApplicationCommands.WORKSPACE_SAVE)).toBe(
        true,
      );
      expect(registeredCommands.has(ApplicationCommands.WORKSPACE_RENAME)).toBe(
        true,
      );
      expect(
        registeredCommands.has(ApplicationCommands.WORKSPACE_DUPLICATE),
      ).toBe(true);
      expect(registeredCommands.has(ApplicationCommands.WORKSPACE_CLOSE)).toBe(
        true,
      );
      expect(registeredCommands.has(ApplicationCommands.WORKSPACE_OPEN)).toBe(
        true,
      );

      // Pane commands
      expect(
        registeredCommands.has(ApplicationCommands.PANE_OPEN_WEB_PAGE),
      ).toBe(true);
      expect(registeredCommands.has(ApplicationCommands.PANE_FOCUS)).toBe(true);
      expect(registeredCommands.has(ApplicationCommands.PANE_COLLAPSE)).toBe(
        true,
      );
      expect(registeredCommands.has(ApplicationCommands.PANE_EXPAND)).toBe(
        true,
      );
      expect(registeredCommands.has(ApplicationCommands.PANE_CLOSE)).toBe(true);
      expect(registeredCommands.has(ApplicationCommands.PANE_SPLIT_LEFT)).toBe(
        true,
      );
      expect(registeredCommands.has(ApplicationCommands.PANE_SPLIT_RIGHT)).toBe(
        true,
      );
      expect(registeredCommands.has(ApplicationCommands.PANE_SPLIT_TOP)).toBe(
        true,
      );
      expect(
        registeredCommands.has(ApplicationCommands.PANE_SPLIT_BOTTOM),
      ).toBe(true);
      expect(
        registeredCommands.has(ApplicationCommands.PANE_SPLIT_LEFT_AGENT),
      ).toBe(true);
      expect(
        registeredCommands.has(ApplicationCommands.PANE_SPLIT_RIGHT_AGENT),
      ).toBe(true);
      expect(
        registeredCommands.has(ApplicationCommands.PANE_SPLIT_TOP_AGENT),
      ).toBe(true);
      expect(
        registeredCommands.has(ApplicationCommands.PANE_SPLIT_BOTTOM_AGENT),
      ).toBe(true);
      expect(registeredCommands.has(ApplicationCommands.PANE_MOVE_LEFT)).toBe(
        true,
      );
      expect(registeredCommands.has(ApplicationCommands.PANE_MOVE_RIGHT)).toBe(
        true,
      );
      expect(registeredCommands.has(ApplicationCommands.PANE_MOVE_UP)).toBe(
        true,
      );
      expect(registeredCommands.has(ApplicationCommands.PANE_MOVE_DOWN)).toBe(
        true,
      );
      expect(registeredCommands.has(ApplicationCommands.PANE_MOVE_TO_TAB)).toBe(
        true,
      );

      // Terminal commands
      expect(
        registeredCommands.has(ApplicationCommands.TERMINAL_OPEN_IN_VSCODE),
      ).toBe(true);

      // Agent commands
      expect(registeredCommands.has(ApplicationCommands.AGENT_LAUNCH)).toBe(
        true,
      );
      expect(
        registeredCommands.has(ApplicationCommands.AGENT_MANAGE_SESSIONS),
      ).toBe(true);
      expect(
        registeredCommands.has(ApplicationCommands.AGENT_MERGE_AND_CLOSE),
      ).toBe(true);
      expect(registeredCommands.has(ApplicationCommands.AGENT_TERMINATE)).toBe(
        true,
      );
    });

    it("should register commands with unique IDs", () => {
      registerApplicationCommands(mockRegistry);

      const commandIds = Array.from(registeredCommands.keys());
      const uniqueIds = new Set(commandIds);

      expect(commandIds.length).toBe(uniqueIds.size);
    });

    it("should assign correct categories to commands", () => {
      registerApplicationCommands(mockRegistry);

      const allCommands = Array.from(registeredCommands.values());
      expect(allCommands.length).toBeGreaterThan(0);

      // View commands
      const viewCommands = allCommands.filter((cmd) =>
        cmd.id.startsWith("view."),
      );
      viewCommands.forEach((command) => {
        expect(command.category).toBe("View");
      });

      // Tab commands
      const tabCommands = allCommands.filter((cmd) =>
        cmd.id.startsWith("tab."),
      );
      tabCommands.forEach((command) => {
        expect(command.category).toBe("Tab");
      });

      // Workspace commands
      const workspaceCommands = allCommands.filter((cmd) =>
        cmd.id.startsWith("workspace."),
      );
      workspaceCommands.forEach((command) => {
        expect(command.category).toBe("Workspace");
      });

      // Pane commands
      const paneCommands = allCommands.filter((cmd) =>
        cmd.id.startsWith("pane."),
      );
      paneCommands.forEach((command) => {
        expect(command.category).toBe("Pane");
      });

      // Terminal commands
      const terminalCommands = allCommands.filter((cmd) =>
        cmd.id.startsWith("terminal."),
      );
      terminalCommands.forEach((command) => {
        expect(command.category).toBe("Terminal");
      });

      // Agent commands
      const agentCommands = allCommands.filter((cmd) =>
        cmd.id.startsWith("agent."),
      );
      agentCommands.forEach((command) => {
        expect(command.category).toBe("Agent");
      });

      // All commands should have a category
      allCommands.forEach((command) => {
        expect(command.category).toBeDefined();
      });
    });

    it("should assign keybindings to commands that have them defined", () => {
      registerApplicationCommands(mockRegistry);

      // Commands with keybindings defined
      const commandsWithKeybindings = [
        ApplicationCommands.VIEW_TOGGLE_FOCUS_MODE,
        ApplicationCommands.VIEW_TOGGLE_DESIGN_MODE,
        ApplicationCommands.VIEW_OPEN_KEYBINDINGS,
        ApplicationCommands.VIEW_SHOW_COMMAND_PALETTE,
        ApplicationCommands.WORKSPACE_SAVE,
        ApplicationCommands.WORKSPACE_RENAME,
        ApplicationCommands.WORKSPACE_CLOSE,
        ApplicationCommands.TAB_NEW,
        ApplicationCommands.TAB_DUPLICATE,
      ];

      commandsWithKeybindings.forEach((commandId) => {
        const command = registeredCommands.get(commandId);
        expect(command?.keybinding).toBeDefined();
        expect(command?.keybinding).toHaveProperty("key");
      });
    });
  });

  describe("command execution", () => {
    beforeEach(() => {
      registerApplicationCommands(mockRegistry);
    });

    describe("VIEW_TOGGLE_FOCUS_MODE", () => {
      it("should call toggleFocusMode action when activeTab exists", () => {
        const command = registeredCommands.get(
          ApplicationCommands.VIEW_TOGGLE_FOCUS_MODE,
        )!;
        const mockContext = commandContext({
          activeTab: { id: "tab-123", activePaneId: "pane-456" },
          activePaneId: "pane-456",
        });

        command.run(mockContext);

        expect(focusModeActions.toggleFocusMode).toHaveBeenCalledWith(
          "tab-123",
          "pane-456",
        );
      });

      it("should not call toggleFocusMode when activeTab is null", () => {
        const command = registeredCommands.get(
          ApplicationCommands.VIEW_TOGGLE_FOCUS_MODE,
        )!;
        const mockContext = commandContext();

        command.run(mockContext);

        expect(focusModeActions.toggleFocusMode).not.toHaveBeenCalled();
      });
    });

    describe("TAB_NEW", () => {
      const newTab = () => registeredCommands.get(ApplicationCommands.TAB_NEW)!;

      it("opens a tab with the same kind of pane as the active one", () => {
        newTab().run(
          commandContext({
            activeTab: {
              id: "tab-1",
              activePaneId: "page",
              panes: { page: { id: "page", type: "browser" } },
            },
          }),
        );

        expect(tabActions.openTabWithPane).toHaveBeenCalledWith("browser");
      });

      it("opens a tab with a terminal without an active tab", () => {
        newTab().run(commandContext());

        expect(tabActions.openTabWithPane).toHaveBeenCalledWith("terminal");
      });
    });

    describe("TAB_CLOSE", () => {
      it("should call closeTab action with activeTab id", () => {
        const command = registeredCommands.get(ApplicationCommands.TAB_CLOSE)!;
        const mockContext = commandContext({
          activeTab: { id: "tab-123" },
        });

        command.run(mockContext);

        expect(tabActions.closeTab).toHaveBeenCalledWith("tab-123");
      });

      it("should not call closeTab when activeTab is null", () => {
        const command = registeredCommands.get(ApplicationCommands.TAB_CLOSE)!;
        const mockContext = commandContext({
          activeTab: null,
        });

        command.run(mockContext);

        expect(tabActions.closeTab).not.toHaveBeenCalled();
      });
    });

    it.each([
      [ApplicationCommands.TAB_QUICK_TERMINAL, "terminal"],
      [ApplicationCommands.TAB_QUICK_BROWSER, "browser"],
      [ApplicationCommands.TAB_QUICK_EDITOR, "editor"],
      [ApplicationCommands.TAB_QUICK_CANVAS, "canvas"],
    ] as const)("%s opens a quick %s", (id, type) => {
      registeredCommands.get(id)!.run(commandContext());

      expect(tabActions.openTabWithPane).toHaveBeenCalledWith(type, {
        quick: true,
      });
    });

    describe("TERMINAL_MOVE_TO_HYPER_TERMINAL", () => {
      const run = (activeTab: Partial<Tab>) =>
        registeredCommands
          .get(ApplicationCommands.TERMINAL_MOVE_TO_HYPER_TERMINAL)!
          .run(
            commandContext({
              activeTab: activeTab as Tab,
              activePaneId: "pane-1",
            }),
          );

      it("moves the front quick pane's terminal", () => {
        run({ id: "quick-tab", quick: true });

        expect(
          hyperTerminalActions.movePaneToHyperTerminal,
        ).toHaveBeenCalledWith("quick-tab", "pane-1");
      });

      it("leaves a terminal in the strip where it is", () => {
        run({ id: "strip-tab" });

        expect(
          hyperTerminalActions.movePaneToHyperTerminal,
        ).not.toHaveBeenCalled();
      });
    });

    describe("TERMINAL_OPEN_IN_VSCODE", () => {
      const runBackgroundCommand = vi.fn();
      const openInVSCode = (pane: object) =>
        registeredCommands
          .get(ApplicationCommands.TERMINAL_OPEN_IN_VSCODE)!
          .run(
            commandContext({
              activeTab: { panes: { a: pane }, activePaneId: "a" },
            }),
          );

      beforeEach(() => {
        window.conduit.terminal = { runBackgroundCommand } as any;
      });

      it("opens the active terminal's folder", () => {
        openInVSCode({ type: "terminal", cwd: "/repo" });

        expect(runBackgroundCommand).toHaveBeenCalledWith({
          command: "code-insiders",
          args: ["/repo"],
          cwd: "/repo",
        });
      });

      it("does nothing for a pane that isn't a terminal", () => {
        openInVSCode({ type: "editor", cwd: "/repo" });

        expect(runBackgroundCommand).not.toHaveBeenCalled();
      });

      it("does nothing for a terminal without a folder", () => {
        openInVSCode({ type: "terminal", cwd: null });

        expect(runBackgroundCommand).not.toHaveBeenCalled();
      });
    });

    describe("AGENT_MANAGE_SESSIONS", () => {
      const run = (showManageSessionsDialog = vi.fn()) =>
        registeredCommands
          .get(ApplicationCommands.AGENT_MANAGE_SESSIONS)!
          .run(commandContext({ agent: { showManageSessionsDialog } }));

      it("shows the dialog with every session", async () => {
        const sessions = [{ id: "session-1" }, { id: "session-2" }];
        window.conduit.agents = {
          listSessions: vi.fn().mockResolvedValue(sessions),
        } as any;
        const showManageSessionsDialog = vi.fn();

        await run(showManageSessionsDialog);

        expect(showManageSessionsDialog).toHaveBeenCalledWith(sessions);
      });

      it("says so instead when there are no sessions", async () => {
        window.conduit.agents = {
          listSessions: vi.fn().mockResolvedValue([]),
        } as any;
        const showManageSessionsDialog = vi.fn();

        await run(showManageSessionsDialog);

        expect(showManageSessionsDialog).not.toHaveBeenCalled();
        expect(notificationsAtom.get()[0]).toMatchObject({
          kind: "info",
          message: "No agent sessions.",
        });
      });

      it.each([
        [new Error("API error"), "API error"],
        ["String error", "String error"],
      ])("reports a failed listing %#", async (thrown, details) => {
        window.conduit.agents = {
          listSessions: vi.fn().mockRejectedValue(thrown),
        } as any;

        await run();

        expect(notificationsAtom.get()[0]).toMatchObject({
          kind: "error",
          message: "Unable to list agent sessions",
          details,
        });
      });
    });

    describe("AGENT_MERGE_AND_CLOSE and AGENT_TERMINATE", () => {
      const agentTab = (type: "terminal" | "editor"): Tab => ({
        id: "tab-1",
        name: "Agent",
        panes: {
          a:
            type === "terminal"
              ? {
                  id: "a",
                  type,
                  sessionId: "pty-a",
                  cwd: "/worktrees/a",
                  agentSessionId: "session-a",
                  agentBranchName: "agent-a",
                }
              : {
                  id: "a",
                  type,
                  cwd: "/worktrees/a",
                  agentSessionId: "session-a",
                  agentBranchName: "agent-a",
                },
        },
        layout: { id: "root", type: "pane", paneId: "a" },
        activePaneId: "a",
      });

      // Merging and terminating used to do nothing from an editor pane,
      // though the palette offered both there
      it.each(["terminal", "editor"] as const)(
        "merges the session from a %s pane",
        async (type) => {
          const finalizeSession = vi
            .fn()
            .mockResolvedValue({ status: "merged", message: "Merged" });
          window.conduit.agents = { finalizeSession } as any;

          await registeredCommands
            .get(ApplicationCommands.AGENT_MERGE_AND_CLOSE)!
            .run(commandContext({ activeTab: agentTab(type) }));

          expect(finalizeSession).toHaveBeenCalledWith("session-a");
          expect(notificationsAtom.get()[0]).toMatchObject({
            kind: "success",
            message: "Agent session merged successfully.",
          });
        },
      );

      it.each(["terminal", "editor"] as const)(
        "terminates the session from a %s pane",
        async (type) => {
          const cleanupSession = vi
            .fn()
            .mockResolvedValue({ status: "removed", message: "Removed" });
          window.conduit.agents = { cleanupSession } as any;

          await registeredCommands
            .get(ApplicationCommands.AGENT_TERMINATE)!
            .run(commandContext({ activeTab: agentTab(type) }));

          expect(cleanupSession).toHaveBeenCalledWith("session-a");
          expect(notificationsAtom.get()[0]).toMatchObject({
            kind: "success",
            message: "Agent session terminated",
          });
        },
      );
    });

    describe("AGENT_DELETE_ALL_WORKTREES", () => {
      it("should report removed and already-missing worktrees as deleted", async () => {
        const command = registeredCommands.get(
          ApplicationCommands.AGENT_DELETE_ALL_WORKTREES,
        )!;
        const agentPane = (id: string): TerminalPane => ({
          id,
          type: "terminal",
          sessionId: `pty-${id}`,
          cwd: `/worktrees/${id}`,
          title: id,
          agentSessionId: `session-${id}`,
          agentWorktreePath: `/worktrees/${id}`,
        });
        const tab: Tab = {
          id: "tab-1",
          name: "Agents",
          panes: { a: agentPane("a"), b: agentPane("b") },
          layout: { id: "root", type: "pane", paneId: "a" },
          activePaneId: "a",
        };
        const cleanupSession = vi
          .fn()
          .mockResolvedValueOnce({ status: "removed" })
          .mockResolvedValueOnce({ status: "missing" });
        window.conduit.agents = { cleanupSession } as any;

        await command.run(commandContext({ activeTab: tab, allTabs: [tab] }));

        expect(cleanupSession).toHaveBeenCalledTimes(2);
        const [latest] = notificationsAtom.get();
        expect(latest).toMatchObject({
          kind: "success",
          message: "Successfully deleted 2 worktrees",
        });
      });
    });

    describe("VIEW_TOGGLE_DESIGN_MODE", () => {
      afterEach(() => setApplicationMode("normal"));

      it("turns design mode on, and back off", () => {
        const command = registeredCommands.get(
          ApplicationCommands.VIEW_TOGGLE_DESIGN_MODE,
        )!;

        command.run(commandContext());
        expect(applicationModeAtom.get()).toBe("design");

        command.run(commandContext());
        expect(applicationModeAtom.get()).toBe("normal");
      });
    });

    describe("VIEW_OPEN_KEYBINDINGS", () => {
      it("should open the keybindings editor", () => {
        const command = registeredCommands.get(
          ApplicationCommands.VIEW_OPEN_KEYBINDINGS,
        )!;
        const mockContext = commandContext({
          setShowKeybindingsEditor: vi.fn(),
        });

        command.run(mockContext);

        expect(mockContext.setShowKeybindingsEditor).toHaveBeenCalledWith(true);
      });
    });

    describe("VIEW_SHOW_COMMAND_PALETTE", () => {
      it("should open QuickOpen in command mode", () => {
        const command = registeredCommands.get(
          ApplicationCommands.VIEW_SHOW_COMMAND_PALETTE,
        )!;
        const mockContext = commandContext({
          setQuickOpenInitialValue: vi.fn(),
          setIsQuickOpenOpen: vi.fn(),
        });

        command.run(mockContext);

        expect(mockContext.setQuickOpenInitialValue).toHaveBeenCalledWith(">");
        expect(mockContext.setIsQuickOpenOpen).toHaveBeenCalledWith(true);
      });
    });

    describe("VIEW_RESET_LAYOUT", () => {
      it("drops the sizes from the active tab's layout", () => {
        const command = registeredCommands.get(
          ApplicationCommands.VIEW_RESET_LAYOUT,
        )!;
        const layout = {
          id: "root",
          type: "split",
          direction: "row",
          size: 60,
          children: [
            { id: "left", type: "pane", paneId: "a", size: 30 },
            { id: "right", type: "pane", paneId: "b" },
          ],
        };

        command.run(commandContext({ activeTab: { id: "tab-123", layout } }));

        expect(tabActions.updateTabProperty).toHaveBeenCalledWith("tab-123", {
          layout: {
            id: "root",
            type: "split",
            direction: "row",
            children: [
              { id: "left", type: "pane", paneId: "a" },
              { id: "right", type: "pane", paneId: "b" },
            ],
          },
        });
      });
    });

    describe("WORKSPACE_SAVE", () => {
      it("saves the open workspace now", () => {
        const command = registeredCommands.get(
          ApplicationCommands.WORKSPACE_SAVE,
        )!;
        const mockContext = commandContext({
          activeTab: { id: "tab-123" },
          workspaceName: "my-workspace",
          setShowSaveWorkspaceDialog: vi.fn(),
        });

        command.run(mockContext);

        expect(flush).toHaveBeenCalled();
        expect(mockContext.setShowSaveWorkspaceDialog).not.toHaveBeenCalled();
      });

      it("asks for a name for the anonymous workspace", () => {
        const command = registeredCommands.get(
          ApplicationCommands.WORKSPACE_SAVE,
        )!;
        const mockContext = commandContext({
          activeTab: { id: "tab-123" },
          setShowSaveWorkspaceDialog: vi.fn(),
        });

        command.run(mockContext);

        expect(flush).not.toHaveBeenCalled();
        expect(mockContext.setShowSaveWorkspaceDialog).toHaveBeenCalledWith(
          "Save workspace",
        );
      });
    });

    describe("WORKSPACE_RENAME", () => {
      it("should open the rename dialog when workspace name exists", () => {
        const command = registeredCommands.get(
          ApplicationCommands.WORKSPACE_RENAME,
        )!;
        const mockContext = commandContext({
          workspaceName: "my-workspace",
          setShowRenameWorkspaceDialog: vi.fn(),
        });

        command.run(mockContext);

        expect(mockContext.setShowRenameWorkspaceDialog).toHaveBeenCalledWith(
          true,
        );
      });

      it("should not open the dialog when workspace name is undefined", () => {
        const command = registeredCommands.get(
          ApplicationCommands.WORKSPACE_RENAME,
        )!;
        const mockContext = commandContext({
          workspaceName: null,
          setShowRenameWorkspaceDialog: vi.fn(),
        });

        command.run(mockContext);

        expect(mockContext.setShowRenameWorkspaceDialog).not.toHaveBeenCalled();
      });
    });

    describe("WORKSPACE_DUPLICATE", () => {
      it("opens the save dialog, titled for a duplicate", () => {
        const command = registeredCommands.get(
          ApplicationCommands.WORKSPACE_DUPLICATE,
        )!;
        const mockContext = commandContext({
          workspaceName: "my-workspace",
          setShowSaveWorkspaceDialog: vi.fn(),
        });

        command.run(mockContext);

        expect(mockContext.setShowSaveWorkspaceDialog).toHaveBeenCalledWith(
          "Duplicate workspace",
        );
      });
    });

    describe("WORKSPACE_CLOSE", () => {
      it("should call handleCloseWorkspace when workspace name exists", () => {
        const command = registeredCommands.get(
          ApplicationCommands.WORKSPACE_CLOSE,
        )!;
        const mockContext = commandContext({
          workspaceName: "my-workspace",
        });

        command.run(mockContext);

        expect(closeWorkspace).toHaveBeenCalled();
      });
    });

    describe("WORKSPACE_OPEN", () => {
      it("should open the workspace picker", () => {
        const command = registeredCommands.get(
          ApplicationCommands.WORKSPACE_OPEN,
        )!;
        const mockContext = commandContext({
          setShowWorkspacePicker: vi.fn(),
        });

        command.run(mockContext);

        expect(mockContext.setShowWorkspacePicker).toHaveBeenCalledWith(true);
      });
    });

    describe("PANE_OPEN_WEB_PAGE", () => {
      it("opens a Quick Browser", () => {
        const command = registeredCommands.get(
          ApplicationCommands.PANE_OPEN_WEB_PAGE,
        )!;

        command.run(commandContext());

        expect(tabActions.openTabWithPane).toHaveBeenCalledWith("browser", {
          quick: true,
        });
      });

      it("should go to the address bar of an active browser pane", () => {
        const command = registeredCommands.get(
          ApplicationCommands.PANE_OPEN_WEB_PAGE,
        )!;
        const mockContext = commandContext({ activePaneId: "browser-pane" });
        const focusAddressBar = vi.fn();
        const unregister = registerBrowserPaneHandlers("browser-pane", {
          focusAddressBar,
          find: vi.fn(),
          findNext: vi.fn(),
          findPrevious: vi.fn(),
        });

        command.run(mockContext);
        unregister();

        expect(focusAddressBar).toHaveBeenCalled();
        expect(tabActions.openTabWithPane).not.toHaveBeenCalled();
      });
    });

    it.each([
      [ApplicationCommands.BROWSER_FIND, "find"],
      [ApplicationCommands.BROWSER_FIND_NEXT, "findNext"],
      [ApplicationCommands.BROWSER_FIND_PREVIOUS, "findPrevious"],
    ] as const)("%s finds in the active browser pane's page", (id, handler) => {
      const pane = {
        focusAddressBar: vi.fn(),
        find: vi.fn(),
        findNext: vi.fn(),
        findPrevious: vi.fn(),
      };
      const unregister = registerBrowserPaneHandlers("browser-pane", pane);

      registeredCommands
        .get(id)!
        .run(commandContext({ activePaneId: "browser-pane" }));
      unregister();

      expect(pane[handler]).toHaveBeenCalledOnce();
    });
  });

  // Editors keep Cmd+Arrow for moving the cursor, so pane navigation also
  // takes Cmd+Option+Arrow, which reaches the app from every pane type.
  describe("pane navigation keys", () => {
    it.each([
      ["ArrowLeft", "left"],
      ["ArrowRight", "right"],
      ["ArrowUp", "up"],
      ["ArrowDown", "down"],
    ])("Cmd+Option+%s moves focus to the pane %s", async (key, direction) => {
      const contextKeys = new ContextKeyService();
      contextKeys.setGlobal(hasActivePane.key, true);
      const keybindings = new KeybindingRegistry();
      const registry = new CommandRegistry(contextKeys, keybindings);
      registry.setContextBuilder(() =>
        commandContext({
          contextKeys,
          activeTab: { id: "tab-1" } as Tab,
          activePaneId: "pane-1",
        }),
      );
      registerApplicationCommands(registry);
      renderHook(() => useKeybindingDispatch(registry, keybindings));

      window.dispatchEvent(
        new KeyboardEvent("keydown", {
          key,
          metaKey: true,
          altKey: true,
          bubbles: true,
        }),
      );
      await Promise.resolve();

      expect(navigatePane).toHaveBeenCalledWith("tab-1", "pane-1", direction);
    });
  });

  // Restoring a workspace closes every tab, so a quick editor git waits on
  // would lose its text without a prompt
  describe("over a quick pane", () => {
    it.each([
      ApplicationCommands.WORKSPACE_OPEN,
      ApplicationCommands.WORKSPACE_CLOSE,
    ])("%s doesn't run", async (commandId) => {
      const contextKeys = new ContextKeyService();
      contextKeys.setGlobal(hasWorkspace.key, true);
      const registry = new CommandRegistry(
        contextKeys,
        new KeybindingRegistry(),
      );
      const setShowWorkspacePicker = vi.fn();
      registry.setContextBuilder(() =>
        commandContext({
          contextKeys,
          workspaceName: "my-workspace",
          setShowWorkspacePicker,
        }),
      );
      registerApplicationCommands(registry);
      const ran = () =>
        setShowWorkspacePicker.mock.calls.length +
        vi.mocked(closeWorkspace).mock.calls.length;
      vi.spyOn(console, "warn").mockImplementation(() => {});

      contextKeys.setGlobal(quickPaneOpen.key, true);
      await registry.executeCommand(commandId);
      expect(ran()).toBe(0);

      contextKeys.setGlobal(quickPaneOpen.key, false);
      await registry.executeCommand(commandId);
      expect(ran()).toBe(1);
    });
  });

  // Only the tab and pane menus set hasGitRepo, so the shortcut can't wait on it
  it("duplicates the tab into a worktree with Cmd+Option+W before any menu opens", async () => {
    vi.mocked(tabActions.duplicateTabIntoWorktree).mockResolvedValue({
      tabId: "tab-2",
      sessionId: "session-2",
      branchName: "worktree-branch",
    });
    const contextKeys = new ContextKeyService();
    const keybindings = new KeybindingRegistry();
    const registry = new CommandRegistry(contextKeys, keybindings);
    registry.setContextBuilder(() =>
      commandContext({ contextKeys, activeTab: { id: "tab-1" } as Tab }),
    );
    registerApplicationCommands(registry);
    renderHook(() => useKeybindingDispatch(registry, keybindings));

    window.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "w",
        metaKey: true,
        altKey: true,
        bubbles: true,
      }),
    );
    await Promise.resolve();

    expect(tabActions.duplicateTabIntoWorktree).toHaveBeenCalledWith("tab-1");
  });
});
