import { getCommandRegistry, getKeybindingRegistry } from "@/commands";
import type { Disposable } from "@/commands/core/types";
import {
  getCommandDisplayTitle,
  useCommand,
} from "@/commands/hooks/useCommand";
import { parseKeybinding } from "@/commands/keybindings/parser";
import { formatKeybindingForDisplay } from "@/commands/keybindings/utils";
import { keybindingsAtom } from "@features/workbench/client/atoms";
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { commandContext } from "../fixtures";

describe("useCommand", () => {
  let registrations: Disposable[] = [];

  afterEach(() => {
    // Also removes keybindings that tests added for these commands
    registrations.forEach((registration) => registration.dispose());
  });

  beforeEach(() => {
    const registry = getCommandRegistry();
    const keybindingRegistry = getKeybindingRegistry();

    registrations = [];
    // Register a test command
    registrations.push(
      registry.registerCommand({
        id: "test.command",
        title: "Test Command",
        category: "Test",
        keybinding: { key: "Cmd+T" },
        run: () => {},
      }),
    );

    // Register another command with multiple keybindings
    registrations.push(
      registry.registerCommand({
        id: "test.multiBinding",
        title: "Multi Binding Command",
        category: "Test",
        keybinding: [{ key: "Cmd+K" }, { key: "Cmd+M" }],
        run: () => {},
      }),
    );

    // Populate the atom with keybindings from registry (resets it per test)
    const allKeybindings = keybindingRegistry.getAllKeybindings();
    keybindingsAtom.set(allKeybindings);
  });

  describe("basic functionality", () => {
    it("returns the command's title, keybindings and primary keybinding", () => {
      const cmdT = formatKeybindingForDisplay(parseKeybinding("Cmd+T"));
      const { result } = renderHook(() => useCommand("test.command"));

      expect(result.current).toMatchObject({
        title: "Test Command",
        disabled: false,
        primaryKeybinding: cmdT,
      });
      expect(result.current.keybindings).toEqual([
        expect.objectContaining({ weight: 0, display: cmdT }),
      ]);

      const multi = renderHook(() => useCommand("test.multiBinding")).result;
      expect(multi.current.keybindings).toHaveLength(2);
    });
  });

  describe("keybinding priority sorting", () => {
    it("puts a user override first and shows it as the primary keybinding", () => {
      const keybindingRegistry = getKeybindingRegistry();
      keybindingRegistry.register("test.command", { key: "Cmd+Shift+T" }, 1000);
      keybindingsAtom.set(keybindingRegistry.getAllKeybindings());

      const { result } = renderHook(() => useCommand("test.command"));

      expect(result.current.keybindings[0].weight).toBe(1000);
      expect(result.current.primaryKeybinding).toBe(
        formatKeybindingForDisplay(parseKeybinding("Cmd+Shift+T")),
      );
    });
  });

  describe("execute function", () => {
    it("should execute the command when called", async () => {
      const mockRun = vi.fn();
      const registry = getCommandRegistry();

      registry.registerCommand({
        id: "test.executable",
        title: "Executable Command",
        run: mockRun,
      });

      // Set a simple context builder
      registry.setContextBuilder(() => commandContext());

      const { result } = renderHook(() => useCommand("test.executable"));

      await result.current.execute();

      expect(mockRun).toHaveBeenCalledTimes(1);
    });
  });

  describe("missing commands", () => {
    it("should handle missing command gracefully", () => {
      const { result } = renderHook(() => useCommand("nonexistent.command"));

      expect(result.current.title).toBe("");
      expect(result.current.keybindings).toEqual([]);
      expect(result.current.primaryKeybinding).toBeNull();
      expect(result.current.disabled).toBe(true);
    });
  });

  describe("reactivity", () => {
    it("should update when keybindings change", async () => {
      const { result } = renderHook(() => useCommand("test.command"));

      const initialBindingsCount = result.current.keybindings.length;

      // Add a new keybinding via store update
      const keybindingRegistry = getKeybindingRegistry();
      keybindingRegistry.register(
        "test.command",
        {
          key: "Alt+T",
        },
        1000,
      );

      const updatedKeybindings = keybindingRegistry.getAllKeybindings();
      keybindingsAtom.set(updatedKeybindings);

      // Wait for the hook to update
      await waitFor(() => {
        expect(result.current.keybindings.length).toBeGreaterThan(
          initialBindingsCount,
        );
      });
    });
  });
});

describe("getCommandDisplayTitle", () => {
  it("should return title with keybinding when showKeybinding is true", () => {
    const cmd = {
      title: "Test Command",
      primaryKeybinding: "Cmd+T",
    };

    expect(getCommandDisplayTitle(cmd)).toBe("Test Command (Cmd+T)");
  });

  it("should return title without keybinding when showKeybinding is false", () => {
    const cmd = {
      title: "Test Command",
      primaryKeybinding: "Cmd+T",
    };

    expect(getCommandDisplayTitle(cmd, false)).toBe("Test Command");
  });

  it("should return title only when no keybinding exists", () => {
    const cmd = {
      title: "Test Command",
      primaryKeybinding: null as string | null,
    };

    expect(getCommandDisplayTitle(cmd)).toBe("Test Command");
  });
});
