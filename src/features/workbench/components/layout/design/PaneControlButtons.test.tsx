import { getCommandRegistry, getKeybindingRegistry } from "@/commands";
import { USER_KEYBINDING_WEIGHT } from "@/commands/keybindings/types";
import { keybindingsAtom } from "@features/workbench/client/atoms";
import workbenchCommands from "@features/workbench/commands";
import { ApplicationCommands } from "@shared/commands";
import { act, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";
import { render } from "../../../../../../tests/renderer/queryRender";
import { PaneControlButtons } from "./PaneControlButtons";

const publishKeybindings = () =>
  keybindingsAtom.set(getKeybindingRegistry().getAllKeybindings());

describe("PaneControlButtons", () => {
  beforeAll(() => {
    for (const command of workbenchCommands) {
      getCommandRegistry().registerCommand(command);
    }
    publishKeybindings();
  });

  it("titles its buttons with their commands' current keybindings", () => {
    render(
      <PaneControlButtons
        tabId="tab"
        paneId="pane"
        canMoveLeft={false}
        canMoveRight={false}
        canMoveUp
        canMoveDown={false}
        isOnlyPane={false}
        isOnlyTab
        onDragStart={() => {}}
        onDragEnd={() => {}}
      />,
    );
    const splitTop = screen.getByTitle("Split Pane Top (⇧⌘↑)");
    expect(screen.getByTitle("Move Pane Up (⌃⌘↑)")).toBeTruthy();
    expect(screen.getByTitle("Close Pane")).toBeTruthy();

    // Rebind it the way a keybindings.json entry does
    act(() => {
      const keybindings = getKeybindingRegistry();
      keybindings.unregister(ApplicationCommands.PANE_SPLIT_TOP);
      keybindings.register(
        ApplicationCommands.PANE_SPLIT_TOP,
        { key: "Ctrl+Alt+K" },
        USER_KEYBINDING_WEIGHT,
      );
      publishKeybindings();
    });

    expect(splitTop.title).toBe("Split Pane Top (⌃⌥K)");
  });
});
