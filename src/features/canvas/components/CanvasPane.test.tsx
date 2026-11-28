import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { Activity } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CanvasPane } from "@features/canvas/components/CanvasPane";
import { TooltipProvider } from "@/ui/tooltip";
import {
  deleteCanvasState,
  getCanvasState,
  setSelectedIds,
  updateCanvasState,
} from "@features/canvas/client/canvasStore";
import type { CanvasElement, ShapeElement } from "@features/canvas/model";

type Mode = "visible" | "hidden";

const paneId = "canvas-pane";

const renderInTab = ({ quick = false } = {}) => {
  const tab = (mode: Mode) => (
    <TooltipProvider>
      <Activity mode={mode}>
        <div data-quick-pane={quick ? "" : undefined}>
          <CanvasPane paneId={paneId} onContextMenu={() => {}} />
        </div>
      </Activity>
    </TooltipProvider>
  );
  const result = render(tab("visible"));
  const canvas = document.getElementById(`canvas-${paneId}`)!;
  const hideAndShow = () => {
    result.rerender(tab("hidden"));
    result.rerender(tab("visible"));
  };
  return {
    ...result,
    canvas,
    pane: result.container.firstElementChild!.firstElementChild!,
    hideAndShow,
  };
};

describe("CanvasPane", () => {
  afterEach(() => deleteCanvasState(paneId));

  it("drops a stroke in progress when its tab hides", () => {
    const { canvas, hideAndShow } = renderInTab();
    fireEvent.mouseDown(canvas, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.mouseMove(canvas, { clientX: 20, clientY: 20 });
    fireEvent.mouseMove(canvas, { clientX: 30, clientY: 30 });

    hideAndShow();
    fireEvent.mouseMove(canvas, { clientX: 200, clientY: 200 });
    fireEvent.mouseUp(canvas, { button: 0, clientX: 200, clientY: 200 });

    expect(getCanvasState(paneId).elements).toEqual([]);
  });

  it("ends a Space pan when its tab hides", () => {
    const { canvas, pane, hideAndShow } = renderInTab();
    fireEvent.keyDown(pane, { code: "Space", key: " " });
    fireEvent.mouseDown(canvas, { button: 0, clientX: 10, clientY: 10 });
    expect(canvas.style.cursor).toBe("grabbing");
    const viewport = getCanvasState(paneId).viewport;

    hideAndShow();
    fireEvent.mouseMove(canvas, { clientX: 200, clientY: 200 });

    expect(canvas.style.cursor).toBe("none");
    expect(getCanvasState(paneId).viewport).toEqual(viewport);
  });

  it("releases Space when focus leaves the canvas", () => {
    const { canvas, pane } = renderInTab();
    const elsewhere = document.body.appendChild(
      document.createElement("input"),
    );
    act(() => (pane as HTMLElement).focus());
    fireEvent.keyDown(pane, { code: "Space", key: " " });
    expect(canvas.style.cursor).toBe("grab");

    act(() => elsewhere.focus());

    expect(canvas.style.cursor).toBe("none");
    elsewhere.remove();
  });

  // A quick pane closes on an Escape that reaches it
  describe("keeps an Escape it uses from the pane around it", () => {
    const reached = vi.fn();
    afterEach(() => {
      document.body.removeEventListener("keydown", reached);
      reached.mockReset();
    });

    const drawStroke = (canvas: HTMLElement) => {
      fireEvent.mouseDown(canvas, { button: 0, clientX: 10, clientY: 10 });
      fireEvent.mouseMove(canvas, { clientX: 30, clientY: 30 });
      fireEvent.mouseUp(canvas, { button: 0, clientX: 30, clientY: 30 });
    };

    it("to clear the selection", () => {
      const { canvas, pane } = renderInTab();
      drawStroke(canvas);
      const [stroke] = getCanvasState(paneId).elements;
      act(() => setSelectedIds(paneId, [stroke.id]));
      document.body.addEventListener("keydown", reached);

      fireEvent.keyDown(pane, { key: "Escape" });
      expect(getCanvasState(paneId).selectedIds).toEqual([]);
      expect(reached).not.toHaveBeenCalled();

      fireEvent.keyDown(pane, { key: "Escape" });
      expect(reached).toHaveBeenCalledTimes(1);
    });

    it("to cancel the text it's adding", () => {
      const { canvas, pane } = renderInTab();
      // The tool buttons are named only by their tooltips
      fireEvent.click(pane.querySelector(".lucide-type")!.closest("button")!);
      fireEvent.mouseDown(canvas, { button: 0, clientX: 10, clientY: 10 });
      const input = pane.querySelector("input")!;
      document.body.addEventListener("keydown", reached);

      fireEvent.keyDown(input, { key: "Escape" });
      expect(pane.querySelector("input")).toBeNull();
      expect(reached).not.toHaveBeenCalled();

      fireEvent.keyDown(pane, { key: "Escape" });
      expect(reached).toHaveBeenCalledTimes(1);
    });

    // A quick canvas's drawing goes when it closes
    it("to keep a quick pane with a drawing open", () => {
      const { canvas, pane } = renderInTab({ quick: true });
      document.body.addEventListener("keydown", reached);
      fireEvent.keyDown(pane, { key: "Escape" });
      expect(reached).toHaveBeenCalledTimes(1);

      drawStroke(canvas);
      fireEvent.keyDown(pane, { key: "Escape" });
      fireEvent.keyDown(pane, { key: "Escape" });

      expect(reached).toHaveBeenCalledTimes(1);
      expect(getCanvasState(paneId).elements).toHaveLength(1);
    });
  });

  describe("undoes and redoes", () => {
    const shape = (
      id: string,
      shapeType: ShapeElement["shapeType"],
      x: number,
    ): ShapeElement => ({
      id,
      type: "shape",
      shapeType,
      transform: { x, y: 100, rotation: 0, scaleX: 1, scaleY: 1 },
      size: { width: 40, height: 40 },
      style: { color: "#000000", width: 2 },
    });
    const elements = () => getCanvasState(paneId).elements;
    const seed = (...seeded: CanvasElement[]) =>
      act(() =>
        updateCanvasState(paneId, (state) => ({ ...state, elements: seeded })),
      );
    const select = (...ids: string[]) => act(() => setSelectedIds(paneId, ids));
    const drag = (
      canvas: HTMLElement,
      [fromX, fromY]: [number, number],
      [toX, toY]: [number, number],
    ) => {
      fireEvent.mouseDown(canvas, {
        button: 0,
        clientX: fromX,
        clientY: fromY,
      });
      fireEvent.mouseMove(canvas, { clientX: toX, clientY: toY });
      fireEvent.mouseUp(canvas, { button: 0, clientX: toX, clientY: toY });
    };
    // The tool buttons are named only by their tooltips
    const useSelectTool = (pane: Element) =>
      fireEvent.click(
        pane
          .querySelector("[class*='lucide-mouse-pointer']")!
          .closest("button")!,
      );
    const chooseFromMenu = (trigger: Element, item: string) => {
      fireEvent.keyDown(trigger, { key: "Enter" });
      fireEvent.click(screen.getByRole("menuitem", { name: item }));
    };

    const undo = (pane: Element) =>
      fireEvent.keyDown(pane, { key: "z", metaKey: true });
    const redo = (pane: Element) =>
      fireEvent.keyDown(pane, { key: "z", metaKey: true, shiftKey: true });
    /** The drawing after ⌘Z, then after ⌘⇧Z */
    const undoThenRedo = (pane: Element) => {
      undo(pane);
      const undone = elements();
      redo(pane);
      return [undone, elements()];
    };

    it("a stroke, and a new one drops what was undone", () => {
      const { canvas, pane } = renderInTab();
      drag(canvas, [10, 10], [30, 30]);
      const drawn = elements();
      expect(drawn).toHaveLength(1);
      expect(undoThenRedo(pane)).toEqual([[], drawn]);

      undo(pane);
      drag(canvas, [50, 50], [70, 70]);
      const redrawn = elements();
      redo(pane);

      expect(elements()).toEqual(redrawn);
      expect(redrawn[0].transform).toMatchObject({ x: 60, y: 60 });
    });

    it("a move", () => {
      const { canvas, pane } = renderInTab();
      const rect = shape("rect", "rectangle", 100);
      seed(rect);
      useSelectTool(pane);

      drag(canvas, [100, 100], [130, 150]);

      const moved = {
        ...rect,
        transform: { ...rect.transform, x: 130, y: 150 },
      };
      expect(elements()).toEqual([moved]);
      expect(undoThenRedo(pane)).toEqual([[rect], [moved]]);
    });

    it("a resize", () => {
      const { canvas, pane } = renderInTab();
      const rect = shape("rect", "rectangle", 100);
      seed(rect);
      useSelectTool(pane);
      select("rect");

      // From the bottom-right corner, twice as far from the center
      drag(canvas, [120, 120], [140, 140]);

      const resized = elements();
      expect(resized[0].transform.scaleX).toBeCloseTo(2);
      expect(undoThenRedo(pane)).toEqual([[rect], resized]);
    });

    it("a line's end being dragged", () => {
      const { canvas, pane } = renderInTab();
      const line = shape("line", "line", 100);
      seed(line);
      useSelectTool(pane);
      select("line");

      drag(canvas, [120, 100], [120, 140]);

      const [moved] = elements() as ShapeElement[];
      expect(moved.transform).toMatchObject({ x: 100, y: 120, rotation: 45 });
      expect(moved.size.width).toBeCloseTo(Math.hypot(40, 40));
      expect(undoThenRedo(pane)).toEqual([[line], [moved]]);
    });

    it("nothing for a drag that ends where it started", () => {
      const { canvas, pane } = renderInTab();
      drag(canvas, [10, 10], [30, 30]);
      useSelectTool(pane);

      drag(canvas, [20, 20], [20, 20]);

      undo(pane);
      expect(elements()).toEqual([]);
    });

    it("a restyle", () => {
      const { pane } = renderInTab();
      const rect = shape("rect", "rectangle", 100);
      seed(rect);
      useSelectTool(pane);
      select("rect");

      chooseFromMenu(
        within(pane as HTMLElement).getByRole("button", { name: "2" }),
        "Size 16px",
      );

      const restyled = { ...rect, style: { ...rect.style, width: 16 } };
      expect(elements()).toEqual([restyled]);
      expect(undoThenRedo(pane)).toEqual([[rect], [restyled]]);
    });

    it("a delete, back in its place", () => {
      const { pane } = renderInTab();
      const [back, middle, front] = [
        shape("back", "rectangle", 100),
        shape("middle", "ellipse", 200),
        shape("front", "rectangle", 300),
      ];
      seed(back, middle, front);
      select("middle");

      fireEvent.keyDown(pane, { key: "Backspace" });

      expect(elements()).toEqual([back, front]);
      expect(undoThenRedo(pane)).toEqual([
        [back, middle, front],
        [back, front],
      ]);
    });

    it("clearing the canvas", () => {
      const { pane } = renderInTab();
      const drawing = [
        shape("rect", "rectangle", 100),
        shape("line", "line", 200),
      ];
      seed(...drawing);

      chooseFromMenu(
        pane.querySelector("[class*='lucide-ellipsis']")!.closest("button")!,
        "Clear canvas",
      );

      expect(elements()).toEqual([]);
      expect(undoThenRedo(pane)).toEqual([drawing, []]);
    });

    it("the last 50 edits", () => {
      const { canvas, pane } = renderInTab();
      for (let i = 0; i < 51; i++) drag(canvas, [i, 10], [i, 30]);

      for (let i = 0; i < 51; i++) undo(pane);
      expect(elements()).toHaveLength(1);
      for (let i = 0; i < 51; i++) redo(pane);
      expect(elements()).toHaveLength(51);
    });
  });

  describe("while a shape is dragged out", () => {
    afterEach(() => vi.restoreAllMocks());

    it("draws it at the size it'll be once dropped", () => {
      // happy-dom has no 2D context, so record what the canvas is told to draw
      const drawn: unknown[][] = [];
      const context = new Proxy({} as Record<PropertyKey, unknown>, {
        get: (target, key) =>
          key in target
            ? target[key]
            : (...args: unknown[]) => drawn.push([key, ...args]),
      });
      vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
        context as never,
      );
      const { canvas, pane } = renderInTab();
      fireEvent.click(
        pane.querySelector("[class~='lucide-square']")!.closest("button")!,
      );

      fireEvent.mouseDown(canvas, { button: 0, clientX: 10, clientY: 10 });
      drawn.length = 0;
      fireEvent.mouseMove(canvas, { clientX: 50, clientY: 40 });

      expect(drawn).toContainEqual(["translate", 30, 25]);
      expect(drawn).toContainEqual(["strokeRect", -20, -15, 40, 30]);

      // A release over the canvas reaches the window too, and real input
      // re-renders between the two, which a synthetic event doesn't
      fireEvent.mouseUp(window, { button: 0, clientX: 50, clientY: 40 });
      expect(getCanvasState(paneId).elements).toMatchObject([
        { transform: { x: 30, y: 25 }, size: { width: 40, height: 30 } },
      ]);
    });
  });
});
