import { BrowserWindow, Menu } from "electron";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nestSubmenus } from "@/commands/menus/submenuConfig";
import { MenuId } from "@/commands/menus/types";
import type { ContextMenuItemData } from "@shared/commands";
import {
  closeContextMenu,
  showContextMenu,
} from "../../../src/main/ui/contextMenu";

vi.mock("electron", () => ({
  BrowserWindow: { getAllWindows: vi.fn() },
  Menu: { buildFromTemplate: vi.fn() },
}));

type Item = {
  label?: string;
  type?: string;
  submenu?: Item[];
  click: () => void;
};

const menu = { popup: vi.fn(), closePopup: vi.fn() };
const send = vi.fn();
const window = {
  isDestroyed: () => false,
  getParentWindow: () => null,
  webContents: { send },
} as unknown as BrowserWindow;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(Menu.buildFromTemplate).mockReturnValue(menu as unknown as Menu);
  // Context menu commands go to Conduit's window
  vi.mocked(BrowserWindow.getAllWindows).mockReturnValue([window]);
});

const item = (
  commandId: string,
  group: string,
  fields: Partial<ContextMenuItemData> = {},
) => ({ commandId, title: commandId, group, enabled: true, ...fields });

/** Shows the items as the renderer sends them, with group paths nested. */
function show(items: ContextMenuItemData[]) {
  const options = {
    tabId: "tab-1",
    paneId: "pane-1",
    menuItems: nestSubmenus(MenuId.TabContext, items),
  };
  showContextMenu(window, options);
  const template = vi.mocked(Menu.buildFromTemplate).mock.lastCall![0];
  return { options, template: template as unknown as Item[] };
}

describe("showContextMenu", () => {
  it("lays out its groups in order with separators between, and each group path as a submenu where its first item was", () => {
    const { template } = show([
      item("tab.rename", "2_tab"),
      item("tab.duplicateWithCwd", "2_tab/duplicate_into", {
        keybinding: "Cmd+Shift+D",
      }),
      item("tab.close", "2_tab", { enabled: false }),
      item("tab.duplicateIntoWorktree", "2_tab/duplicate_into"),
      // A second path in the same group is a submenu of its own
      item("tab.moveToWorkspace", "2_tab/move_into"),
      item("edit.copy", "1_edit", { keybinding: "Cmd+C" }),
      item("edit.cutIntoFile", "1_edit/cut_into"),
    ]);

    expect(template).toMatchObject([
      { label: "edit.copy", accelerator: "Cmd+C", enabled: true },
      // A path without a label of its own shows the path
      { label: "1_edit/cut_into", submenu: [{ label: "edit.cutIntoFile" }] },
      { type: "separator" },
      { label: "tab.rename", accelerator: undefined, enabled: true },
      {
        label: "Duplicate Tab into...",
        submenu: [
          {
            label: "tab.duplicateWithCwd",
            accelerator: "Cmd+Shift+D",
            enabled: true,
          },
          { label: "tab.duplicateIntoWorktree" },
        ],
      },
      { label: "tab.close", enabled: false },
      { label: "2_tab/move_into", submenu: [{ label: "tab.moveToWorkspace" }] },
    ]);
  });

  it("sends the command chosen, at the top or in a submenu, to Conduit's window with its tab and pane", () => {
    const { options, template } = show([
      item("tab.close", "2_tab"),
      item("tab.duplicateWithCwd", "2_tab/duplicate_into"),
    ]);

    template[0].click();
    template[1].submenu![0].click();

    expect(send.mock.calls).toEqual([
      ["workbench:contextMenuCommand", { commandId: "tab.close", ...options }],
      [
        "workbench:contextMenuCommand",
        { commandId: "tab.duplicateWithCwd", ...options },
      ],
    ]);
  });
});

// Quit can't finish while AppKit is tracking a menu
describe("closeContextMenu", () => {
  it("closes the open menu until it has closed on its own", () => {
    showContextMenu(window, { tabId: "tab-1", menuItems: [] });
    closeContextMenu();
    expect(menu.closePopup).toHaveBeenCalledTimes(1);

    menu.popup.mock.calls[0][0].callback();
    closeContextMenu();
    expect(menu.closePopup).toHaveBeenCalledTimes(1);
  });
});
