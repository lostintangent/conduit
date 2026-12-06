import { describe, it, expect, beforeEach, vi } from "vitest";

// Mock window.conduit before importing modules that use it
// @ts-ignore
window.conduit = {};

import { act, renderHook, waitFor } from "@testing-library/react";
import {
  type UseCommandSystemOptions,
  useCommandSystem,
} from "@/commands/hooks/useCommandSystem";
import {
  activeTabIdAtom,
  keybindingsAtom,
  tabsAtom,
} from "@features/workbench/client/atoms";
import type { Tab } from "@features/workbench/model";
import { ApplicationCommands } from "@shared/commands";

describe("useCommandSystem", () => {
  beforeEach(() => {
    keybindingsAtom.set(new Map());
    tabsAtom.set([]);
    activeTabIdAtom.set(null);
  });

  function terminalTab(id: string): Tab {
    return {
      id,
      panes: {
        [`${id}-pane`]: {
          id: `${id}-pane`,
          type: "terminal",
          sessionId: `${id}-session`,
          cwd: "/repo",
        },
      },
      layout: { id: `${id}-node`, type: "pane", paneId: `${id}-pane` },
      activePaneId: `${id}-pane`,
    };
  }

  function renderCommandSystem(
    overrides: Partial<UseCommandSystemOptions> = {},
  ) {
    return renderHook(() => useCommandSystem(overrides));
  }

  describe("keybindings atom population", () => {
    it("should include application command keybindings in atom", async () => {
      renderCommandSystem();

      await waitFor(() => {
        const keybindings = keybindingsAtom.get();
        expect(
          keybindings.has(ApplicationCommands.VIEW_TOGGLE_FOCUS_MODE),
        ).toBe(true);
        expect(
          keybindings.has(ApplicationCommands.VIEW_TOGGLE_DESIGN_MODE),
        ).toBe(true);
        expect(keybindings.has(ApplicationCommands.VIEW_OPEN_KEYBINDINGS)).toBe(
          true,
        );
      });
    });
  });

  describe("context builder", () => {
    it("should give commands the active tab as it is when they run", async () => {
      const mockTab1 = terminalTab("tab-1");
      const mockTab2 = terminalTab("tab-2");
      tabsAtom.set([mockTab1, mockTab2]);
      activeTabIdAtom.set("tab-1");

      const { result } = renderCommandSystem();

      await waitFor(() => {
        expect(result.current).not.toBeNull();
      });

      const { commandRegistry } = result.current!;

      let capturedContext: any = null;
      commandRegistry.registerCommand({
        id: "test.captureTab",
        title: "Capture Tab",
        run: (context) => {
          capturedContext = context;
        },
      });

      // Execute with first tab
      await commandRegistry.executeCommand("test.captureTab");
      expect(capturedContext).toMatchObject({
        activeTab: mockTab1,
        activePaneId: "tab-1-pane",
        allTabs: [mockTab1, mockTab2],
      });

      // Switch tabs, and run before anything re-renders
      activeTabIdAtom.set("tab-2");
      await commandRegistry.executeCommand("test.captureTab");
      expect(capturedContext.activeTab).toEqual(mockTab2);
    });
  });

  describe("context keys", () => {
    it("follow the active pane and its tab's layout", async () => {
      const tab = terminalTab("tab-1");
      tabsAtom.set([tab]);
      activeTabIdAtom.set("tab-1");
      const { result } = renderCommandSystem();
      await waitFor(() => expect(result.current).not.toBeNull());
      const keys = () => result.current!.contextKeyService.getAll();

      expect(keys()).toMatchObject({
        tabCount: 1,
        hasActivePane: true,
        activePaneType: "terminal",
        hasCwd: true,
        hasCustomLayout: false,
        paneCanBeCollapsed: false,
      });

      act(() =>
        tabsAtom.set([
          {
            ...tab,
            panes: {
              ...tab.panes,
              editor: { id: "editor", type: "editor", cwd: "/repo" },
            },
            layout: {
              id: "split",
              type: "split",
              direction: "row",
              children: [
                { ...tab.layout, size: 30 },
                { id: "editor-node", type: "pane", paneId: "editor" },
              ],
            },
            activePaneId: "editor",
          },
          terminalTab("tab-2"),
        ]),
      );

      expect(keys()).toMatchObject({
        tabCount: 2,
        activePaneType: "editor",
        hasCwd: false,
        hasCustomLayout: true,
        paneCanBeCollapsed: true,
      });

      act(() => activeTabIdAtom.set(null));

      expect(keys()).toMatchObject({
        hasActivePane: false,
        activePaneType: "",
        hasCustomLayout: false,
      });
    });

    it("go back to the active pane's after a context menu sets them for another", async () => {
      const tab = terminalTab("tab-1");
      const twoPanes = (collapsed: boolean, activePaneId: string): Tab => ({
        ...tab,
        panes: {
          ...tab.panes,
          other: { ...tab.panes["tab-1-pane"], id: "other" },
        },
        layout: {
          id: "split",
          type: "split",
          direction: "row",
          children: [
            tab.layout,
            { id: "other-node", type: "pane", paneId: "other", collapsed },
          ],
        },
        activePaneId,
      });
      tabsAtom.set([twoPanes(true, "tab-1-pane")]);
      activeTabIdAtom.set("tab-1");
      const { result } = renderCommandSystem();
      await waitFor(() => expect(result.current).not.toBeNull());
      const service = result.current!.contextKeyService;

      // What the pane menu sets on right-clicking the collapsed pane
      service.setGlobal("paneIsCollapsed", true);
      service.setGlobal("tabIsLocked", true);
      // Expanding it makes it active, a pane like the one before
      act(() => tabsAtom.set([twoPanes(false, "other")]));

      expect(service.getAll()).toMatchObject({
        paneIsCollapsed: false,
        tabIsLocked: false,
      });
    });
  });

  describe("file watching", () => {
    it("should not watch keybindings file when homeDirectory is not provided", async () => {
      const mockSubscribe = vi.fn().mockResolvedValue("sub-1");
      const originalConduit = window.conduit;

      // Mock window.conduit.files.subscribe
      window.conduit = {
        ...window.conduit,
        files: {
          ...window.conduit?.files,
          subscribe: mockSubscribe,
          unsubscribe: vi.fn(),
          on: vi.fn(() => () => {}),
          readTextFile: vi.fn().mockResolvedValue("[]"),
        },
      } as unknown as typeof window.conduit;

      renderCommandSystem();

      await waitFor(() => {
        // Give time for effects to run
      });

      expect(mockSubscribe).not.toHaveBeenCalled();

      // Restore
      window.conduit = originalConduit;
    });

    it("should watch keybindings file when homeDirectory is provided", async () => {
      const mockUnsubscribe = vi.fn();
      const mockSubscribe = vi.fn().mockResolvedValue("sub-1");
      const originalConduit = window.conduit;

      // Mock window.conduit.files
      window.conduit = {
        ...window.conduit,
        files: {
          ...window.conduit?.files,
          subscribe: mockSubscribe,
          unsubscribe: mockUnsubscribe,
          on: vi.fn(() => () => {}),
          readTextFile: vi.fn().mockResolvedValue("[]"),
        },
      } as unknown as typeof window.conduit;

      const { unmount } = renderCommandSystem({ homeDirectory: "/test/home" });

      await waitFor(() => {
        expect(mockSubscribe).toHaveBeenCalledWith(
          "/test/home/.conduit",
          "/test/home/.conduit/keybindings.json",
        );
      });

      // Cleanup should unsubscribe
      unmount();
      await waitFor(() => {
        expect(mockUnsubscribe).toHaveBeenCalledWith("sub-1");
      });

      // Restore
      window.conduit = originalConduit;
    });

    it("should handle file changes and reload keybindings", async () => {
      let fileChangedListener = null as
        ((payload: { subscriptionId: string; path: string }) => void) | null;
      const mockUnsubscribe = vi.fn();
      const mockSubscribe = vi.fn().mockResolvedValue("sub-1");
      const mockOn = vi.fn(
        (
          event: string,
          callback: (payload: { subscriptionId: string; path: string }) => void,
        ) => {
          if (event === "fileContentChanged") fileChangedListener = callback;
          return () => {};
        },
      );
      const originalConduit = window.conduit;
      const mockReadTextFile = vi.fn().mockResolvedValue("[]");

      // Mock window.conduit.files
      window.conduit = {
        ...window.conduit,
        files: {
          ...window.conduit?.files,
          subscribe: mockSubscribe,
          unsubscribe: mockUnsubscribe,
          on: mockOn,
          readTextFile: mockReadTextFile,
        },
      } as unknown as typeof window.conduit;

      const { result } = renderCommandSystem({ homeDirectory: "/test/home" });

      await waitFor(() => {
        expect(result.current).not.toBeNull();
      });

      // Wait for subscription to be set up
      await waitFor(() => {
        expect(fileChangedListener).not.toBeNull();
      });

      mockReadTextFile.mockResolvedValue(
        JSON.stringify([{ key: "Cmd+Shift+9", command: "test.reloaded" }]),
      );
      const consoleLogSpy = vi
        .spyOn(console, "log")
        .mockImplementation(() => {});

      // Trigger file change
      if (fileChangedListener) {
        fileChangedListener({
          subscriptionId: "sub-1",
          path: "/test/home/.conduit/keybindings.json",
        });
      }

      // The reload publishes the file's bindings, and says so once
      await waitFor(() => {
        expect(keybindingsAtom.get().has("test.reloaded")).toBe(true);
      });
      expect(consoleLogSpy.mock.calls).toEqual([
        ["Keybindings file changed, reloading..."],
      ]);

      // Restore
      consoleLogSpy.mockRestore();
      window.conduit = originalConduit;
    });
  });
});
