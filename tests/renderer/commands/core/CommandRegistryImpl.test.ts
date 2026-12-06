import { describe, it, expect, beforeEach, vi } from "vitest";
import { CommandRegistry } from "@/commands/core/CommandRegistryImpl";
import { ContextKeyService } from "@/commands/contextKeys/ContextKeyServiceImpl";
import { ContextKey } from "@/commands/contextKeys/ContextKey";
import { KeybindingRegistry } from "@/commands/keybindings/KeybindingRegistry";
import { MenuRegistry } from "@/commands/menus/MenuRegistry";
import { MenuId } from "@/commands/menus/types";
import type { CommandDescriptor } from "@/commands/core/types";

describe("CommandRegistry", () => {
  let registry: CommandRegistry;
  let contextKeyService: ContextKeyService;

  beforeEach(() => {
    contextKeyService = new ContextKeyService();
    registry = new CommandRegistry(contextKeyService);
  });

  describe("registerCommand()", () => {
    it("should warn when registering duplicate command ID", () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      const command1: CommandDescriptor = {
        id: "test.command",
        title: "First",
        run: () => {},
      };

      const command2: CommandDescriptor = {
        id: "test.command",
        title: "Second",
        run: () => {},
      };

      registry.registerCommand(command1);
      registry.registerCommand(command2);

      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining("test.command is already registered"),
      );

      // Second command should overwrite first
      const retrieved = registry.getCommand("test.command");
      expect(retrieved?.title).toBe("Second");

      warnSpy.mockRestore();
    });
  });

  describe("executeCommand()", () => {
    it("should execute a registered command", async () => {
      const runFn = vi.fn();
      const command: CommandDescriptor = {
        id: "test.command",
        title: "Test Command",
        run: runFn,
      };

      registry.registerCommand(command);
      await registry.executeCommand("test.command");

      expect(runFn).toHaveBeenCalledTimes(1);
    });

    it("should pass arguments to command handler", async () => {
      const runFn = vi.fn();
      const command: CommandDescriptor = {
        id: "test.command",
        title: "Test Command",
        run: runFn,
      };

      registry.registerCommand(command);
      await registry.executeCommand("test.command", "arg1", 42, {
        key: "value",
      });

      expect(runFn).toHaveBeenCalledWith(
        expect.anything(), // context
        "arg1",
        42,
        { key: "value" },
      );
    });

    it("should pass context to command handler", async () => {
      const runFn = vi.fn();
      const command: CommandDescriptor = {
        id: "test.command",
        title: "Test Command",
        run: runFn,
      };

      registry.registerCommand(command);
      await registry.executeCommand("test.command");

      // Before the app sets a builder, commands see no tabs
      expect(runFn).toHaveBeenCalledWith({
        activeTab: null,
        activePaneId: null,
        allTabs: [],
        workspaceName: null,
      });
    });

    it("should return undefined for non-existent command", async () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      const result = await registry.executeCommand("non.existent");

      expect(result).toBeUndefined();
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining("Command non.existent not found"),
      );

      errorSpy.mockRestore();
    });

    it("should return command result", async () => {
      const command: CommandDescriptor = {
        id: "test.command",
        title: "Test Command",
        run: async () => "result-value",
      };

      registry.registerCommand(command);
      const result = await registry.executeCommand<string>("test.command");

      expect(result).toBe("result-value");
    });

    it("should throw error if command handler throws", async () => {
      const command: CommandDescriptor = {
        id: "test.command",
        title: "Test Command",
        run: () => {
          throw new Error("Command failed");
        },
      };

      registry.registerCommand(command);

      await expect(registry.executeCommand("test.command")).rejects.toThrow(
        "Command failed",
      );
    });
  });

  describe("when clause evaluation", () => {
    it("should execute command when when clause is true", async () => {
      const runFn = vi.fn();
      const key = new ContextKey("enabled", false);

      const command: CommandDescriptor = {
        id: "test.command",
        title: "Test Command",
        when: key.isTrue(),
        run: runFn,
      };

      registry.registerCommand(command);

      // Set context to make when clause true
      contextKeyService.setGlobal("enabled", true);

      await registry.executeCommand("test.command");

      expect(runFn).toHaveBeenCalled();
    });

    it("should not execute command when when clause is false", async () => {
      const runFn = vi.fn();
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      const key = new ContextKey("enabled", false);

      const command: CommandDescriptor = {
        id: "test.command",
        title: "Test Command",
        when: key.isTrue(),
        run: runFn,
      };

      registry.registerCommand(command);

      // Set context to make when clause false
      contextKeyService.setGlobal("enabled", false);

      const result = await registry.executeCommand("test.command");

      expect(runFn).not.toHaveBeenCalled();
      expect(result).toBeUndefined();
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining("test.command is disabled by when clause"),
      );

      warnSpy.mockRestore();
    });
  });

  describe("disposal", () => {
    it("should not execute disposed command", async () => {
      const runFn = vi.fn();
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      const command: CommandDescriptor = {
        id: "test.command",
        title: "Test Command",
        run: runFn,
      };

      const disposable = registry.registerCommand(command);
      disposable.dispose();

      await registry.executeCommand("test.command");

      expect(runFn).not.toHaveBeenCalled();

      errorSpy.mockRestore();
    });
  });

  describe("getCommand()", () => {
    it("should return command descriptor", () => {
      const command: CommandDescriptor = {
        id: "test.command",
        title: "Test Command",
        category: "Test",
        run: () => {},
      };

      registry.registerCommand(command);
      const retrieved = registry.getCommand("test.command");

      expect(retrieved).toBeDefined();
      expect(retrieved?.id).toBe("test.command");
      expect(retrieved?.title).toBe("Test Command");
      expect(retrieved?.category).toBe("Test");
    });
  });

  describe("dispose()", () => {
    it("should cleanup keybindings when disposed", () => {
      const keybindingRegistry = new KeybindingRegistry();
      const registryWithKeybindings = new CommandRegistry(
        contextKeyService,
        keybindingRegistry,
      );

      const command: CommandDescriptor = {
        id: "test.command",
        title: "Test Command",
        keybinding: { key: "Ctrl+T" },
        run: () => {},
      };

      const disposable = registryWithKeybindings.registerCommand(command);

      expect(
        keybindingRegistry.getKeybindingsForCommand("test.command"),
      ).toHaveLength(1);

      disposable.dispose();

      expect(
        keybindingRegistry.getKeybindingsForCommand("test.command"),
      ).toHaveLength(0);
    });

    it("should cleanup menus when disposed", () => {
      const menuRegistry = new MenuRegistry();
      const keybindingRegistry = new KeybindingRegistry();
      const registryWithMenus = new CommandRegistry(
        contextKeyService,
        keybindingRegistry,
        menuRegistry,
      );

      const command: CommandDescriptor = {
        id: "test.command",
        title: "Test Command",
        menu: { id: MenuId.PaneContext },
        run: () => {},
      };

      const disposable = registryWithMenus.registerCommand(command);

      expect(menuRegistry.getMenuItems(MenuId.PaneContext)).toHaveLength(1);

      disposable.dispose();

      expect(menuRegistry.getMenuItems(MenuId.PaneContext)).toHaveLength(0);
    });
  });
});
