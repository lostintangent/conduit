/**
 * PanelResizer - Draggable divider that sizes the panel beside it.
 *
 * Its axis picks the panel and its size:
 * - "x": a vertical divider for the width of the panel on its left, like the
 *   file tree in an editor pane
 * - "y": a horizontal divider for the height of the panel below it, like the
 *   commit graph under the file tree
 *
 * The size comes from the pointer's position in the closest `container`, so
 * every pane's divider measures its own pane. An always-visible 1px border
 * sits under a wider handle that highlights on hover and during a drag.
 *
 * @example
 * ```tsx
 * <PanelResizer
 *   axis="x"
 *   container='[data-testid="editor-pane"]'
 *   onResize={setTreeWidth}
 *   min={150}
 *   max={500}
 * />
 * ```
 */

import { useOnHide } from "@/hooks/useOnHide";
import { useEffect, useRef, useState } from "react";

export interface PanelResizerProps {
  axis: "x" | "y";

  /** Selector for the ancestor the size is measured in */
  container: string;

  /** Called with the clamped size during a drag */
  onResize: (size: number) => void;

  min: number;
  max: number;

  "data-testid"?: string;
}

const AXES = {
  x: {
    size: (rect: DOMRect, e: MouseEvent) => e.clientX - rect.left,
    cursor: "col-resize",
    divider: "w-px",
    border: "w-px h-full",
    handle: "w-1 h-full cursor-col-resize",
  },
  y: {
    size: (rect: DOMRect, e: MouseEvent) => rect.bottom - e.clientY,
    cursor: "row-resize",
    divider: "h-px shrink-0",
    border: "h-px w-full",
    handle: "h-1 w-full cursor-row-resize",
  },
};

export function PanelResizer({
  axis,
  container: containerSelector,
  onResize,
  min,
  max,
  "data-testid": testId,
}: PanelResizerProps) {
  const [isResizing, setIsResizing] = useState(false);
  const resizerRef = useRef<HTMLDivElement>(null);
  const { size, cursor, divider, border, handle } = AXES[axis];

  // A hidden tab gets no mouseup, so end the resize when it hides.
  useOnHide(() => setIsResizing(false));

  // Document-level listeners keep the drag going when the pointer leaves the
  // handle.
  useEffect(() => {
    if (!isResizing) return;

    const container = resizerRef.current?.closest(containerSelector);
    if (!container) return;

    const handleMouseMove = (e: MouseEvent) => {
      const newSize = size(container.getBoundingClientRect(), e);
      onResize(Math.min(Math.max(newSize, min), max));
    };
    const endResize = () => setIsResizing(false);

    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", endResize);

    // Set cursor on body during resize for consistent feedback
    document.body.style.cursor = cursor;
    document.body.style.userSelect = "none";

    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", endResize);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
  }, [isResizing, containerSelector, size, cursor, min, max, onResize]);

  return (
    <div
      ref={resizerRef}
      className={`relative flex items-center justify-center ${divider}`}
      data-testid={testId}
    >
      <div className={`absolute bg-border ${border}`} />
      <div
        className={`absolute transition-colors z-10 ${handle} ${
          isResizing ? "bg-accent" : "bg-transparent hover:bg-accent"
        }`}
        onMouseDown={(e) => {
          e.preventDefault();
          setIsResizing(true);
        }}
      />
    </div>
  );
}
