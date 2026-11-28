import { act, fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

let keyHandler: (event: KeyboardEvent) => boolean;
let linkHandler: ((url: string, newPane: boolean) => void) | null;
const search = vi.hoisted(() => ({
  findNext: vi.fn(),
  clearActiveDecoration: () => {},
  clearDecorations: () => {},
  onDidChangeResults: () => ({ dispose: () => {} }),
}));
vi.mock("../client/xtermCache", () => {
  const terminal = {
    options: {},
    focus: () => {},
    hasSelection: () => false,
    attachCustomKeyEventHandler: (handler: typeof keyHandler) => {
      keyHandler = handler;
    },
  };
  return {
    attach: () => {},
    getOrCreate: () => ({
      terminal,
      search,
      setLinkHandler: (handler: typeof linkHandler) => {
        linkHandler = handler;
      },
    }),
    serializeSession: () => "",
    showRuler: () => {},
  };
});
const createFitController = vi.hoisted(() =>
  vi.fn(() => ({ dispose: () => {} })),
);
vi.mock("../client/fitController", () => ({ createFitController }));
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
    createFitController.mockClear();

    const { rerender } = render(pane(true), { queryClient });
    rerender(pane(false));
    rerender(pane(true));

    expect(createFitController).toHaveBeenCalledTimes(1);
  });
});

describe("TerminalPane search", () => {
  // Nothing re-renders a pane that mounts at its terminal's size, like a
  // floating terminal that's restored, so search can't wait for a render.
  it("searches its terminal right after it mounts", () => {
    seedSettings(queryClient, {});
    render(
      <TooltipProvider>
        <TerminalPane
          pane={{
            id: "pane-3",
            type: "terminal",
            sessionId: "session-3",
            cwd: "/repo",
            title: "zsh",
          }}
          isActive
          tabId="tab-1"
        />
      </TooltipProvider>,
      { queryClient },
    );

    act(() => {
      keyHandler(new KeyboardEvent("keydown", { metaKey: true, key: "f" }));
    });
    fireEvent.change(screen.getByPlaceholderText("Find..."), {
      target: { value: "needle" },
    });

    expect(search.findNext).toHaveBeenCalledWith("needle", expect.anything());
  });
});

describe("TerminalPane links", () => {
  it("follows a link with the pane's latest link handler", () => {
    seedSettings(queryClient, {});
    const pane = (onLinkClick: (url: string, newPane: boolean) => void) => (
      <TooltipProvider>
        <TerminalPane
          pane={{
            id: "pane-4",
            type: "terminal",
            sessionId: "session-4",
            cwd: "/repo",
            title: "zsh",
          }}
          isActive
          tabId="tab-1"
          onLinkClick={onLinkClick}
        />
      </TooltipProvider>
    );
    const first = vi.fn();
    const latest = vi.fn();

    const { rerender } = render(pane(first), { queryClient });
    rerender(pane(latest));
    linkHandler!("https://example.com", true);

    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledWith("https://example.com", true);
  });
});
