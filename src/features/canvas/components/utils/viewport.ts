import type { ViewportState } from "@features/canvas/client/canvasStore";
import type { Point } from "./transformUtils";

const MIN_ZOOM = 0.1; // 10%
const MAX_ZOOM = 10; // 1000%
export const ZOOM_STEP = 1.1; // 10% per step

export const RESET_VIEWPORT: ViewportState = { zoom: 1, panX: 0, panY: 0 };

/** The canvas point under a screen (mouse) point */
export function screenToCanvas(
  viewport: ViewportState,
  screenX: number,
  screenY: number,
  canvasRect: DOMRect,
): Point {
  return {
    x: (screenX - canvasRect.left) / viewport.zoom - viewport.panX,
    y: (screenY - canvasRect.top) / viewport.zoom - viewport.panY,
  };
}

/** Zooms so the canvas point under a screen point stays under it */
export function zoomAtPoint(
  viewport: ViewportState,
  newZoom: number,
  screenX: number,
  screenY: number,
  canvasRect: DOMRect,
): ViewportState {
  const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, newZoom));
  const point = screenToCanvas(viewport, screenX, screenY, canvasRect);
  return {
    zoom,
    panX: (screenX - canvasRect.left) / zoom - point.x,
    panY: (screenY - canvasRect.top) / zoom - point.y,
  };
}

/** Zooms around the canvas's center */
export function zoomAtCenter(
  viewport: ViewportState,
  newZoom: number,
  canvasRect: DOMRect,
): ViewportState {
  return zoomAtPoint(
    viewport,
    newZoom,
    canvasRect.left + canvasRect.width / 2,
    canvasRect.top + canvasRect.height / 2,
    canvasRect,
  );
}

/** Fits the content in 90% of the canvas, centered, or resets with none */
export function zoomToFit(
  contentBounds: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
  } | null,
  canvasWidth: number,
  canvasHeight: number,
): ViewportState {
  if (!contentBounds) return RESET_VIEWPORT;

  const contentWidth = contentBounds.maxX - contentBounds.minX;
  const contentHeight = contentBounds.maxY - contentBounds.minY;
  if (contentWidth <= 0 || contentHeight <= 0) return RESET_VIEWPORT;

  const padding = 0.9;
  const zoom = Math.max(
    MIN_ZOOM,
    Math.min(
      (canvasWidth * padding) / contentWidth,
      (canvasHeight * padding) / contentHeight,
      MAX_ZOOM,
    ),
  );

  // Put the content's center at the canvas's center
  return {
    zoom,
    panX:
      canvasWidth / 2 / zoom - (contentBounds.minX + contentBounds.maxX) / 2,
    panY:
      canvasHeight / 2 / zoom - (contentBounds.minY + contentBounds.maxY) / 2,
  };
}

/** Pans by a distance in screen pixels */
export function panBy(
  viewport: ViewportState,
  deltaX: number,
  deltaY: number,
): ViewportState {
  return {
    zoom: viewport.zoom,
    panX: viewport.panX + deltaX / viewport.zoom,
    panY: viewport.panY + deltaY / viewport.zoom,
  };
}
