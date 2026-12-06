import { describe, it, expect, vi } from "vitest";
import {
  registerMenuContextBuilder,
  getMenuContextBuilder,
  type MenuContextBuilder,
} from "@/commands/menus/menuContextBuilders";
import { MenuId } from "@/commands/menus/types";

describe("menuContextBuilders", () => {
  describe("registerMenuContextBuilder", () => {
    it("should allow registering multiple builders for different menus", () => {
      const tabBuilder: MenuContextBuilder = vi.fn();
      const paneBuilder: MenuContextBuilder = vi.fn();

      registerMenuContextBuilder(MenuId.TabContext, tabBuilder);
      registerMenuContextBuilder(MenuId.PaneContext, paneBuilder);

      expect(getMenuContextBuilder(MenuId.TabContext)).toBe(tabBuilder);
      expect(getMenuContextBuilder(MenuId.PaneContext)).toBe(paneBuilder);
    });
  });
});
