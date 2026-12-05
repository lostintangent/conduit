import { describe, expect, it, vi } from "vitest";

const getOrCreate = vi.hoisted(() =>
  vi.fn(() => ({
    view: { focus: () => {}, selection: "" },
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

import { TerminalPane } from "@features/terminal/components/TerminalPane";
import { TooltipProvider } from "@/ui/tooltip";
import { queryClient } from "@/query";
import { render, seedSettings } from "../../../../tests/renderer/queryRender";

describe("TerminalPane focus", () => {
  // Rebuilding it on every focus change also sent the shell a resize.
  it("keeps its terminal set up as the pane gains and loses focus", () => {
    seedSettings(queryClient, {});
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
    getOrCreate.mockClear();

    const { rerender } = render(pane(true), { queryClient });
    rerender(pane(false));
    rerender(pane(true));

    expect(getOrCreate).toHaveBeenCalledTimes(1);
  });
});
