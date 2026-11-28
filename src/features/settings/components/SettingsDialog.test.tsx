import { afterEach, describe, expect, it, vi } from "vitest";

// Modules like the dotfiles hook read window.conduit as they load
vi.hoisted(() => {
  (window as any).conduit = {};
});

import { act, screen } from "@testing-library/react";
import { settingsTabAtom } from "../client/atoms";
import { SettingsDialog } from "./SettingsDialog";
import { render } from "../../../../tests/renderer/queryRender";

describe("SettingsDialog", () => {
  afterEach(() => {
    act(() => settingsTabAtom.set(null));
  });

  it("switches to the tab a settings command asks for while it's open", () => {
    const keybindingSearch = () =>
      screen.queryByPlaceholderText(/Search keybindings/);
    settingsTabAtom.set("keybindings");
    render(<SettingsDialog />);
    expect(keybindingSearch()).not.toBeNull();

    act(() => settingsTabAtom.set("paneActions"));

    expect(keybindingSearch()).toBeNull();
    expect(screen.getByRole("columnheader", { name: "Action" })).toBeDefined();
  });
});
