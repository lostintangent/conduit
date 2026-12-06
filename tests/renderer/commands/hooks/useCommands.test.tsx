import {
  getCommandRegistry,
  getKeybindingRegistry,
  getContextKeyService,
} from "@/commands";
import { ContextKey } from "@/commands/contextKeys/ContextKey";
import { parseKeybinding } from "@/commands/keybindings/parser";
import { formatKeybindingForDisplay } from "@/commands/keybindings/utils";
import { useCommands } from "@/commands/hooks/useCommands";
import { keybindingsAtom } from "@features/workbench/client/atoms";
import { act, renderHook } from "@testing-library/react";
import { useEffect } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { commandContext } from "../fixtures";

function updateKeybindingsAtom() {
  keybindingsAtom.set(getKeybindingRegistry().getAllKeybindings());
}

describe("useCommands", () => {
  let commandRegistry: ReturnType<typeof getCommandRegistry>;
  let keybindingRegistry: ReturnType<typeof getKeybindingRegistry>;
  let contextKeyService: ReturnType<typeof getContextKeyService>;

  beforeEach(() => {
    commandRegistry = getCommandRegistry();
    keybindingRegistry = getKeybindingRegistry();
    contextKeyService = getContextKeyService();

    // Set up context builder
    commandRegistry.setContextBuilder(() => commandContext());
  });

  describe("basic conversion", () => {
    it("should convert CommandDescriptor to Command with all fields", () => {
      commandRegistry.registerCommand({
        id: "test.command",
        title: "Test Command",
        description: "Test description",
        category: "Test",
        keybinding: { key: "Cmd+T" },
        run: vi.fn(),
      });
      updateKeybindingsAtom();

      const { result } = renderHook(() =>
        useCommands(commandRegistry, contextKeyService),
      );

      expect(result.current).toHaveLength(1);
      const command = result.current[0];

      expect(command.id).toBe("test.command");
      expect(command.label).toBe("Test Command");
      expect(command.description).toBe("Test description");
      expect(command.category).toBe("Test");
      expect(command.keybinding).toBeTruthy();
      expect(typeof command.run).toBe("function");
    });

    it("should handle commands without optional fields", () => {
      commandRegistry.registerCommand({
        id: "test.minimal",
        title: "Minimal Command",
        run: vi.fn(),
      });

      const { result } = renderHook(() =>
        useCommands(commandRegistry, contextKeyService),
      );

      const command = result.current.find((cmd) => cmd.id === "test.minimal");
      expect(command).toBeDefined();
      expect(command!.label).toBe("Minimal Command");
      expect(command!.description).toBeUndefined();
      expect(command!.category).toBeUndefined();
      expect(command!.keybinding).toBeUndefined();
    });
  });

  describe("when clause filtering", () => {
    it("shows a context change made before it starts listening, as the app's first one is", () => {
      const paneOpen = new ContextKey<boolean>("paneOpen", false);
      commandRegistry.registerCommand({
        id: "test.paneCommand",
        title: "Pane Command",
        when: paneOpen.isTrue(),
        run: vi.fn(),
      });

      const { result } = renderHook(() => {
        // The app sets its context in an effect that runs before this one's
        useEffect(() => {
          contextKeyService.setGlobal(paneOpen.key, true);
        }, []);
        return useCommands(commandRegistry, contextKeyService);
      });

      expect(result.current.map(({ id }) => id)).toContain("test.paneCommand");
    });
  });

  describe("meta command filtering", () => {
    it("should filter out view.showCommandPalette, and only it", () => {
      commandRegistry.registerCommand({
        id: "view.showCommandPalette",
        title: "Show Command Palette",
        run: vi.fn(),
      });
      commandRegistry.registerCommand({
        id: "view.toggleFocusMode",
        title: "Toggle Focus Mode",
        run: vi.fn(),
      });

      const { result } = renderHook(() =>
        useCommands(commandRegistry, contextKeyService),
      );

      expect(
        result.current.find((cmd) => cmd.id === "view.showCommandPalette"),
      ).toBeUndefined();
      expect(
        result.current.find((cmd) => cmd.id === "view.toggleFocusMode"),
      ).toBeDefined();
    });
  });

  describe("command execution", () => {
    it("runs the command with its context, returning its result", async () => {
      const mockRun = vi.fn().mockResolvedValue("result");
      commandRegistry.registerCommand({
        id: "test.async",
        title: "Async Command",
        run: mockRun,
      });

      const { result } = renderHook(() =>
        useCommands(commandRegistry, contextKeyService),
      );

      const command = result.current.find((cmd) => cmd.id === "test.async");
      const execResult = await command!.run();

      expect(mockRun).toHaveBeenCalledExactlyOnceWith(commandContext());
      expect(execResult).toBe("result");
    });
  });

  describe("memoization and reactivity", () => {
    it("should reflect context changes reactively", async () => {
      const isEnabled = new ContextKey<boolean>("isEnabled", false);

      contextKeyService.setGlobal("isEnabled", false);

      commandRegistry.registerCommand({
        id: "test.contextUpdate",
        title: "Context Update",
        when: isEnabled.isTrue(),
        run: vi.fn(),
      });

      const { result } = renderHook(() =>
        useCommands(commandRegistry, contextKeyService),
      );

      expect(
        result.current.find((cmd) => cmd.id === "test.contextUpdate"),
      ).toBeUndefined();

      // Context change triggers onDidChangeContext listener
      contextKeyService.setGlobal("isEnabled", true);

      // Wait for subscription to trigger state update
      await vi.waitFor(() => {
        expect(
          result.current.find((cmd) => cmd.id === "test.contextUpdate"),
        ).toBeDefined();
      });
    });

    it("should reflect keybinding changes", async () => {
      commandRegistry.registerCommand({
        id: "test.rebound",
        title: "Rebound",
        keybinding: { key: "Cmd+1" },
        run: vi.fn(),
      });
      updateKeybindingsAtom();

      const { result } = renderHook(() =>
        useCommands(commandRegistry, contextKeyService),
      );

      await act(async () => {
        keybindingRegistry.unregister("test.rebound");
        keybindingRegistry.register("test.rebound", { key: "Cmd+2" });
        updateKeybindingsAtom();
      });

      expect(
        result.current.find((cmd) => cmd.id === "test.rebound")!.keybinding,
      ).toBe(formatKeybindingForDisplay(parseKeybinding("Cmd+2")));
    });
  });
});
