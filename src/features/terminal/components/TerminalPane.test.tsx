import { act } from "@testing-library/react";
import { describe, expect, it, onTestFinished, vi } from "vitest";

const focus = vi.hoisted(() => vi.fn());
const getOrCreate = vi.hoisted(() =>
  vi.fn(() => ({
    view: { focus, selection: "" },
    element: document.createElement("div"),
  })),
);
vi.mock("../client/terminalViews", () => ({
  attach: () => {},
  getOrCreate,
  readSession: () => "",
  setFontSize: () => {},
}));
vi.mock("./shell/RepoScriptsMenu", () => ({ RepoScriptsMenu: () => null }));
vi.mock("./shell/TerminalGitStats", () => ({ TerminalGitStats: () => null }));

import { getCommandRegistry } from "@/commands";
import { TerminalPane } from "@features/terminal/components/TerminalPane";
import { tabsAtom } from "@features/workbench/client/atoms";
import type { Tab } from "@features/workbench/model";
import { TooltipProvider } from "@/ui/tooltip";
import { queryClient } from "@/query";
import { render, seedSettings } from "../../../../tests/renderer/queryRender";

const pane = (isActive: boolean) => (
  <TooltipProvider>
    <TerminalPane
      pane={{
        id: "pane-2",
        type: "terminal",
        sessionId: "session-2",
        cwd: "/repo",
        title: "zsh",
      }}
      isActive={isActive}
      tabId="tab-1"
    />
  </TooltipProvider>
);

describe("TerminalPane focus", () => {
  // Rebuilding it on every focus change also sent the shell a resize.
  it("keeps its terminal set up as the pane gains and loses focus", () => {
    seedSettings(queryClient, {});
    getOrCreate.mockClear();

    const { rerender } = render(pane(true), { queryClient });
    rerender(pane(false));
    rerender(pane(true));

    expect(getOrCreate).toHaveBeenCalledTimes(1);
  });

  // Like the hyper terminal that the quick terminal in front of it moved to
  it("leaves focus that moved elsewhere as the quick pane in front of it closes", async () => {
    seedSettings(queryClient, {});
    const quickTab: Tab = {
      id: "quick",
      name: "quick",
      locked: false,
      quick: true,
      panes: {},
      layout: { id: "leaf-q", type: "pane", paneId: "q" },
      activePaneId: "q",
    };
    tabsAtom.set([quickTab]);
    const { rerender } = render(pane(false), { queryClient });
    focus.mockClear();

    // The pane becomes active as the mode changes, in one render like in a tab
    act(() => {
      tabsAtom.set([]);
      rerender(pane(true));
    });
    const elsewhere = document.createElement("input");
    document.body.append(elsewhere);
    elsewhere.focus();
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
    elsewhere.remove();

    expect(focus).not.toHaveBeenCalled();
  });
});

describe("TerminalPane keys", () => {
  // Thrush takes Cmd+Up and Cmd+Down to jump between commands, which the app
  // binds to move between panes
  it("gives the app a Cmd key it binds before the terminal takes it", () => {
    seedSettings(queryClient, {});
    const command = getCommandRegistry().registerCommand({
      id: "test.paneBelow",
      title: "Pane Below",
      keybinding: { key: "Cmd+Down" },
      run: () => {},
    });
    onTestFinished(() => command.dispose());
    render(pane(true), { queryClient });
    const element: HTMLElement = getOrCreate.mock.results.at(-1)!.value.element;
    const around = document.body.appendChild(document.createElement("div"));
    around.append(element);
    onTestFinished(() => around.remove());
    // Stand in for the view's input, and for the app's dispatcher
    const input = element.appendChild(document.createElement("textarea"));
    const terminalKeys: string[] = [];
    input.addEventListener("keydown", (event) => terminalKeys.push(event.key));
    const dispatch = (event: KeyboardEvent) => {
      if (event.key === "ArrowDown") event.preventDefault();
    };
    window.addEventListener("keydown", dispatch);
    onTestFinished(() => window.removeEventListener("keydown", dispatch));

    const press = (key: string) => {
      const event = new KeyboardEvent("keydown", {
        key,
        metaKey: true,
        bubbles: true,
        cancelable: true,
      });
      input.dispatchEvent(event);
      return event;
    };
    const down = press("ArrowDown");
    const up = press("ArrowUp");

    expect(terminalKeys).toEqual(["ArrowUp"]);
    expect(down.defaultPrevented).toBe(true);
    expect(up.defaultPrevented).toBe(false);
  });
});
