import type { ContextKeyService } from "@/commands/contextKeys/ContextKeyServiceImpl";
import { CommandRegistry } from "@/commands/core/CommandRegistryImpl";
import { KeybindingRegistry } from "@/commands/keybindings/KeybindingRegistry";
import { parseKeybinding } from "@/commands/keybindings/parser";
import { formatKeybindingForDisplay } from "@/commands/keybindings/utils";
import { KeybindingsTab } from "./KeybindingsTab";
import { keybindingsAtom } from "@features/workbench/client/atoms";
import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { render } from "../../../../../../tests/renderer/queryRender";

const contextKeys = { getAll: () => ({}) } as unknown as ContextKeyService;
const display = (key: string) =>
  formatKeybindingForDisplay(parseKeybinding(key));

describe("KeybindingsTab", () => {
  afterEach(() => {
    keybindingsAtom.set(new Map());
  });

  it("lists commands by category, keeping registration order within one", () => {
    const keybindingRegistry = new KeybindingRegistry();
    const commandRegistry = new CommandRegistry(
      contextKeys,
      keybindingRegistry,
    );
    for (const [id, category] of [
      ["view.b", "View"],
      ["pane.b", "Pane"],
      ["agent.a", "Agent"],
      ["view.a", "View"],
      ["pane.a", "Pane"],
    ]) {
      commandRegistry.registerCommand({
        id,
        title: id,
        category,
        run: () => {},
      });
    }

    render(
      <KeybindingsTab
        commandRegistry={commandRegistry}
        keybindingRegistry={keybindingRegistry}
      />,
    );

    const titles = screen
      .getAllByText(/^(view|pane|agent)\.[ab]$/)
      .map((element) => element.textContent);
    expect(titles).toEqual(["agent.a", "pane.b", "pane.a", "view.b", "view.a"]);
  });

  it("shows a keybinding change once the keybindings atom updates", async () => {
    const keybindingRegistry = new KeybindingRegistry();
    const commandRegistry = new CommandRegistry(
      contextKeys,
      keybindingRegistry,
    );
    commandRegistry.registerCommand({
      id: "test.command",
      title: "Test Command",
      keybinding: { key: "cmd+k" },
      run: () => {},
    });
    keybindingsAtom.set(keybindingRegistry.getAllKeybindings());

    render(
      <KeybindingsTab
        commandRegistry={commandRegistry}
        keybindingRegistry={keybindingRegistry}
      />,
    );
    expect(screen.getByText(display("cmd+k"))).toBeTruthy();

    await act(async () => {
      keybindingRegistry.unregister("test.command");
      keybindingRegistry.register("test.command", { key: "cmd+j" }, 100);
      keybindingsAtom.set(keybindingRegistry.getAllKeybindings());
    });

    expect(screen.getByText(display("cmd+j"))).toBeTruthy();
    expect(screen.queryByText(display("cmd+k"))).toBeNull();
  });
  it("shows a recorded chord as the list does, by the keys pressed rather than typed", () => {
    const keybindingRegistry = new KeybindingRegistry();
    const commandRegistry = new CommandRegistry(
      contextKeys,
      keybindingRegistry,
    );
    commandRegistry.registerCommand({
      id: "test.command",
      title: "Test Command",
      run: () => {},
    });
    render(
      <KeybindingsTab
        commandRegistry={commandRegistry}
        keybindingRegistry={keybindingRegistry}
      />,
    );
    fireEvent.click(screen.getByTitle("Edit keybinding"));

    // A modifier on its own waits for its key
    fireEvent.keyDown(window, { key: "Meta", code: "MetaLeft", metaKey: true });
    expect(screen.getByText("Press desired key combination...")).toBeTruthy();

    fireEvent.keyDown(window, { key: "Enter", code: "Enter", metaKey: true });
    fireEvent.keyDown(window, { key: "å", code: "KeyA", altKey: true });

    expect(
      [...document.querySelectorAll("kbd")].map((kbd) => kbd.textContent),
    ).toEqual([display("cmd+enter"), display("alt+a")]);
  });
});
