import { CanvasView } from "@features/canvas/components/CanvasView";
import { deleteCanvasState } from "@features/canvas/client/canvasStore";
import {
  sidebarPaneIds,
  sidebarStateAtom,
} from "@features/workbench/client/sidebarStore";
import type { Tab } from "@features/workbench/model";
import { TooltipProvider } from "@/ui/tooltip";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const writeTempFile = vi.fn(async (data: Uint8Array) =>
  new TextDecoder().decode(data),
);
Object.assign(window, { conduit: { files: { writeTempFile } } });
// The handler reads window.conduit when it loads
const { default: handlers } = await import("./handler");

afterEach(() => {
  cleanup();
  deleteCanvasState(sidebarPaneIds.canvas());
  sidebarStateAtom.set({ isOpen: false, view: "editor" });
  vi.restoreAllMocks();
});

it("captures the sidebar's canvas while the sidebar shows it", async () => {
  // A capture's bytes are its canvas's id, so the path says which was taken
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (
    this: HTMLCanvasElement,
    done: BlobCallback,
  ) {
    done(new Blob([this.id]));
  });
  const tab = {
    id: "tab-1",
    panes: { drawing: { id: "drawing", type: "canvas" } },
    layout: { id: "node-drawing", type: "pane", paneId: "drawing" },
    activePaneId: "drawing",
  } as Tab;
  const context = {
    sessionId: "shell",
    activeTab: tab,
    activeCwd: "/repo",
    findCallingTerminalTab: () => tab,
  };
  render(
    <TooltipProvider>
      <canvas id="canvas-drawing" />
      <CanvasView />
    </TooltipProvider>,
  );
  const capture = () => handlers["canvas-capture"]({}, context);

  expect(await capture()).toBe("canvas-drawing");

  sidebarStateAtom.set({ isOpen: true, view: "canvas" });
  expect(await capture()).toBe(`canvas-${sidebarPaneIds.canvas()}`);
});
