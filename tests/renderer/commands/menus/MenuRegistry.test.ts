import { describe, it, expect, beforeEach } from "vitest";
import { MenuRegistry } from "@/commands/menus/MenuRegistry";
import { MenuId } from "@/commands/menus/types";
import type { MenuContribution } from "@/commands/menus/types";
import { X } from "lucide-react";

describe("MenuRegistry", () => {
  let registry: MenuRegistry;

  beforeEach(() => {
    registry = new MenuRegistry();
  });

  describe("register()", () => {
    it("should register a menu item, with its icon", () => {
      const contribution: MenuContribution = {
        id: MenuId.QuickPane,
        icon: X,
      };

      registry.register("test.command", contribution);

      const items = registry.getMenuItems(MenuId.QuickPane);
      expect(items).toHaveLength(1);
      expect(items[0].commandId).toBe("test.command");
      // The Quick Pane toolbar's buttons are only their icons
      expect(items[0].icon).toBe(X);
    });
  });

  describe("getMenuItems()", () => {
    it("should return all items for a menu", () => {
      registry.register("command1", { id: MenuId.QuickPane });
      registry.register("command2", { id: MenuId.QuickPane });
      registry.register("command3", { id: MenuId.PaneContext });

      const paletteItems = registry.getMenuItems(MenuId.QuickPane);
      expect(paletteItems).toHaveLength(2);
    });
  });

  describe("getSortedMenuItems()", () => {
    it("should sort by order within same group", () => {
      registry.register("command1", {
        id: MenuId.QuickPane,
        group: "edit",
        order: 30,
      });
      registry.register("command2", {
        id: MenuId.QuickPane,
        group: "edit",
        order: 10,
      });
      registry.register("command3", {
        id: MenuId.QuickPane,
        group: "edit",
        order: 20,
      });

      const items = registry.getSortedMenuItems(MenuId.QuickPane);
      expect(items[0].commandId).toBe("command2");
      expect(items[1].commandId).toBe("command3");
      expect(items[2].commandId).toBe("command1");
    });

    it("should sort by group first, then order", () => {
      registry.register("command1", {
        id: MenuId.QuickPane,
        group: "navigation",
        order: 1,
      });
      registry.register("command2", {
        id: MenuId.QuickPane,
        group: "edit",
        order: 100,
      });
      registry.register("command3", {
        id: MenuId.QuickPane,
        group: "navigation",
        order: 2,
      });

      const items = registry.getSortedMenuItems(MenuId.QuickPane);
      // 'edit' comes before 'navigation' alphabetically
      expect(items[0].commandId).toBe("command2");
      expect(items[1].commandId).toBe("command1");
      expect(items[2].commandId).toBe("command3");
    });

    it("should return empty array for menu with no items", () => {
      const items = registry.getSortedMenuItems(MenuId.QuickPane);
      expect(items).toEqual([]);
    });
  });

  describe("unregister()", () => {
    it("should remove all menu items for a command", () => {
      registry.register("command1", { id: MenuId.QuickPane });
      registry.register("command1", { id: MenuId.PaneContext });
      registry.register("command2", { id: MenuId.QuickPane });

      expect(registry.getMenuItems(MenuId.QuickPane)).toHaveLength(2);
      expect(registry.getMenuItems(MenuId.PaneContext)).toHaveLength(1);

      registry.unregister("command1");

      expect(registry.getMenuItems(MenuId.QuickPane)).toHaveLength(1);
      expect(registry.getMenuItems(MenuId.QuickPane)[0].commandId).toBe(
        "command2",
      );
      expect(registry.getMenuItems(MenuId.PaneContext)).toHaveLength(0);
    });
  });

  describe("hierarchical groups", () => {
    it("should sort hierarchical groups correctly", () => {
      registry.register("top", {
        id: MenuId.TabContext,
        group: "2_tab",
        order: 1,
      });
      registry.register("nested", {
        id: MenuId.TabContext,
        group: "2_tab/submenu",
        order: 2,
      });

      const items = registry.getSortedMenuItems(MenuId.TabContext);

      // Both have same parent group "2_tab", sorted by order
      expect(items[0].commandId).toBe("top");
      expect(items[1].commandId).toBe("nested");
    });
  });
});
