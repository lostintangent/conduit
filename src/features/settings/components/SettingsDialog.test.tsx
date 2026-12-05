import { afterEach, describe, expect, it, vi } from "vitest";

// Modules like the dotfiles hook read window.conduit as they load
const conduit = vi.hoisted(() => {
  const conduit = {
    settings: {} as Record<string, unknown>,
    dotfiles: {
      on: () => () => {},
      getStatus: () => new Promise(() => {}),
      getPath: () => new Promise(() => {}),
    },
  };
  (window as any).conduit = conduit;
  return conduit;
});

import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { settingsTabAtom } from "../client/atoms";
import { SettingsDialog } from "./SettingsDialog";
import { createQueryClient } from "@/query";
import {
  render,
  seedSettings,
  testSettings,
} from "../../../../tests/renderer/queryRender";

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

  // As settings.json may hold, by hand or from before the range
  it("saves a terminal font size the terminal can't draw as the nearest one it can", async () => {
    const update = vi.fn(async (updates: object) => testSettings(updates));
    conduit.settings.update = update;
    settingsTabAtom.set("general");
    render(<SettingsDialog />, {
      queryClient: seedSettings(createQueryClient(), {
        terminalFontSize: 200,
      }),
    });

    fireEvent.blur(screen.getByLabelText("Font Size"));

    await waitFor(() =>
      expect(update).toHaveBeenCalledExactlyOnceWith({ terminalFontSize: 96 }),
    );
  });
});
