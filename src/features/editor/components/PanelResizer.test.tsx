import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { Activity } from "react";
import { PanelResizer } from "@features/editor/components/PanelResizer";

const renderResizer = (axis: "x" | "y", onResize = vi.fn()) => {
  render(
    <div data-testid="pane">
      <PanelResizer
        axis={axis}
        container='[data-testid="pane"]'
        onResize={onResize}
        min={100}
        max={600}
        data-testid="resizer"
      />
    </div>,
  );
  screen.getByTestId("pane").getBoundingClientRect = () =>
    ({ left: 200, bottom: 1000 }) as DOMRect;
  fireEvent.mouseDown(screen.getByTestId("resizer").lastElementChild!);
  return onResize;
};

describe("PanelResizer", () => {
  it("reports clamped widths from the container's left edge", () => {
    const onResize = renderResizer("x");

    fireEvent.mouseMove(document, { clientX: 500 });
    fireEvent.mouseMove(document, { clientX: 1000 });
    fireEvent.mouseMove(document, { clientX: 250 });

    expect(onResize.mock.calls).toEqual([[300], [600], [100]]);
    expect(document.body.style.cursor).toBe("col-resize");
  });

  it("reports clamped heights from the container's bottom edge", () => {
    const onResize = renderResizer("y");

    fireEvent.mouseMove(document, { clientY: 700 });
    fireEvent.mouseMove(document, { clientY: 0 });
    fireEvent.mouseMove(document, { clientY: 950 });

    expect(onResize.mock.calls).toEqual([[300], [600], [100]]);
    expect(document.body.style.cursor).toBe("row-resize");
  });

  it("stops after mouseup", () => {
    const onResize = renderResizer("y");

    fireEvent.mouseUp(document);
    fireEvent.mouseMove(document, { clientY: 700 });

    expect(onResize).not.toHaveBeenCalled();
    expect(document.body.style.cursor).toBe("");
    expect(document.body.style.userSelect).toBe("");
  });

  it("ends a resize when its tab hides", () => {
    const onResize = vi.fn();
    const tab = (mode: "visible" | "hidden") => (
      <Activity mode={mode}>
        <div data-testid="editor-pane">
          <PanelResizer
            axis="x"
            container='[data-testid="editor-pane"]'
            onResize={onResize}
            min={100}
            max={600}
            data-testid="tree-resizer"
          />
        </div>
      </Activity>
    );
    const { rerender } = render(tab("visible"));
    fireEvent.mouseDown(screen.getByTestId("tree-resizer").lastElementChild!);

    rerender(tab("hidden"));
    rerender(tab("visible"));
    fireEvent.mouseMove(document, { clientX: 300 });

    expect(onResize).not.toHaveBeenCalled();
    expect(document.body.style.cursor).toBe("");
  });
});
