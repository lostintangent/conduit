/**
 * Global store for canvas pane states.
 * State is stored outside the component, keyed by pane ID, so it survives
 * unmount/remount cycles (e.g., switching tabs, rearranging panes).
 */

import { clearImageCache } from "@features/canvas/components/render/elements";
import type { CanvasElement, FillStyle } from "@features/canvas/model";
import { createAtom } from "@/createAtom";
import type { Atom } from "@tanstack/react-store";

// =============================================================================
// Types
// =============================================================================

export interface ViewportState {
  zoom: number; // 1.0 = 100%
  panX: number; // Horizontal pan offset in canvas coordinates
  panY: number; // Vertical pan offset in canvas coordinates
}

/**
 * The elements as they were before each edit, most recent last. Elements
 * are never changed in place, so snapshots share the ones an edit left alone.
 */
export interface CanvasHistoryState {
  readonly undoStack: readonly CanvasElement[][];
  readonly redoStack: readonly CanvasElement[][];
}

export const EMPTY_HISTORY: CanvasHistoryState = {
  undoStack: [],
  redoStack: [],
};

const MAX_HISTORY_SIZE = 50;

export interface CanvasState {
  backgroundColor: string;
  elements: CanvasElement[];
  selectedIds: string[];
  viewport: ViewportState;
  history: CanvasHistoryState;
  showDotGrid: boolean;
}

// =============================================================================
// Constants
// =============================================================================

export const DEFAULT_CANVAS_STATE: CanvasState = {
  backgroundColor: "#1a1a1a",
  elements: [],
  selectedIds: [],
  viewport: {
    zoom: 1,
    panX: 0,
    panY: 0,
  },
  history: EMPTY_HISTORY,
  showDotGrid: true,
};

// =============================================================================
// Atom
// =============================================================================

/**
 * Per-pane canvas state atoms. Each pane subscribes only to its own atom,
 * so updates to one canvas don't trigger re-renders in other canvases.
 */
const canvasStateAtoms = new Map<string, Atom<CanvasState>>();

export function canvasStateAtomFamily(paneId: string): Atom<CanvasState> {
  let canvasStateAtom = canvasStateAtoms.get(paneId);
  if (!canvasStateAtom) {
    canvasStateAtom = createAtom<CanvasState>({ ...DEFAULT_CANVAS_STATE });
    canvasStateAtoms.set(paneId, canvasStateAtom);
  }
  return canvasStateAtom;
}

// =============================================================================
// Store Access
// =============================================================================

/**
 * Get the canvas state for a specific pane.
 */
export function getCanvasState(paneId: string): CanvasState {
  return canvasStateAtomFamily(paneId).get();
}

/**
 * Set the canvas state for a specific pane.
 */
export function setCanvasState(paneId: string, state: CanvasState): void {
  canvasStateAtomFamily(paneId).set(state);
}

/**
 * Update the canvas state for a specific pane using an updater function.
 */
export function updateCanvasState(
  paneId: string,
  updater: (state: CanvasState) => CanvasState,
): void {
  canvasStateAtomFamily(paneId).set(updater);
}

/**
 * Delete the canvas state for a specific pane.
 * Should be called when a canvas pane is closed.
 */
export function deleteCanvasState(paneId: string): void {
  // Clear image cache for all image elements in this pane
  const state = canvasStateAtomFamily(paneId).get();
  for (const element of state.elements) {
    if (element.type === "image") {
      clearImageCache(element.id);
    }
  }

  // Reset to default state and remove from family
  canvasStateAtoms.delete(paneId);
}

// =============================================================================
// Element Operations
// =============================================================================

/**
 * Put elements on a pane with the history that goes with them. Only selected
 * elements still there stay selected, and images that left let go of their
 * decoded copy, which is decoded again if they come back.
 */
function setElements(
  paneId: string,
  elements: CanvasElement[],
  history: CanvasHistoryState,
): void {
  const state = getCanvasState(paneId);
  const ids = new Set(elements.map((el) => el.id));
  for (const el of state.elements) {
    if (el.type === "image" && !ids.has(el.id)) clearImageCache(el.id);
  }
  setCanvasState(paneId, {
    ...state,
    elements,
    selectedIds: state.selectedIds.filter((id) => ids.has(id)),
    history,
  });
}

function pushUndo(
  history: CanvasHistoryState,
  before: CanvasElement[],
): CanvasHistoryState {
  return {
    undoStack: [...history.undoStack, before].slice(-MAX_HISTORY_SIZE),
    redoStack: [],
  };
}

/**
 * Whether an edit left every element as it was, like a drag that ended where
 * it started. Elements are plain data, so a copy compares by its JSON.
 */
function unchanged(before: CanvasElement[], after: CanvasElement[]): boolean {
  return (
    before.length === after.length &&
    before.every(
      (el, i) =>
        el === after[i] || JSON.stringify(el) === JSON.stringify(after[i]),
    )
  );
}

/** Make a change to a pane's elements one undo step, unless it changed none */
function edit(
  paneId: string,
  change: (elements: CanvasElement[]) => CanvasElement[],
): void {
  const { elements, history } = getCanvasState(paneId);
  const next = change(elements);
  if (unchanged(elements, next)) return;
  setElements(paneId, next, pushUndo(history, elements));
}

/**
 * Record an edit made live, like a drag, as one undo step back to the
 * elements it started from.
 */
export function recordEdit(paneId: string, before: CanvasElement[]): void {
  const state = getCanvasState(paneId);
  if (unchanged(before, state.elements)) return;
  setCanvasState(paneId, {
    ...state,
    history: pushUndo(state.history, before),
  });
}

export function undoCanvas(paneId: string): void {
  const { elements, history } = getCanvasState(paneId);
  const previous = history.undoStack.at(-1);
  if (!previous) return;
  setElements(paneId, previous, {
    undoStack: history.undoStack.slice(0, -1),
    redoStack: [...history.redoStack, elements],
  });
}

export function redoCanvas(paneId: string): void {
  const { elements, history } = getCanvasState(paneId);
  const next = history.redoStack.at(-1);
  if (!next) return;
  setElements(paneId, next, {
    undoStack: [...history.undoStack, elements],
    redoStack: history.redoStack.slice(0, -1),
  });
}

/**
 * Add elements to a canvas pane, in front of the rest.
 */
export function addElements(paneId: string, added: CanvasElement[]): void {
  edit(paneId, (elements) => [...elements, ...added]);
}

/**
 * Update an element in a canvas pane.
 */
export function updateElement(
  paneId: string,
  elementId: string,
  updates: Partial<CanvasElement>,
): void {
  updateCanvasState(paneId, (state) => ({
    ...state,
    elements: state.elements.map((el) =>
      el.id === elementId ? ({ ...el, ...updates } as CanvasElement) : el,
    ),
  }));
}

/**
 * Delete elements from a canvas pane.
 */
export function deleteElements(paneId: string, elementIds: string[]): void {
  edit(paneId, (elements) =>
    elements.filter((el) => !elementIds.includes(el.id)),
  );
}

/**
 * Move an element, keeping its rotation and scale.
 */
export function updateElementPosition(
  paneId: string,
  elementId: string,
  x: number,
  y: number,
): void {
  updateCanvasState(paneId, (s) => ({
    ...s,
    elements: s.elements.map((el) =>
      el.id === elementId
        ? { ...el, transform: { ...el.transform, x, y } }
        : el,
    ),
  }));
}

export type StylePatch = {
  color?: string;
  width?: number;
  fill?: FillStyle;
};

/**
 * Apply a style patch to elements. Each takes only what it has: strokes a
 * color and width, shapes a fill too, text a color and images nothing. A
 * `fill` key set to undefined removes the fill.
 */
export function restyleElements(
  paneId: string,
  elementIds: string[],
  patch: StylePatch,
): void {
  const color = patch.color !== undefined && { color: patch.color };
  const width = patch.width !== undefined && { width: patch.width };
  const fill = "fill" in patch && { fill: patch.fill };

  edit(paneId, (elements) =>
    elements.map((el): CanvasElement => {
      if (!elementIds.includes(el.id)) return el;
      switch (el.type) {
        case "stroke":
          return { ...el, style: { ...el.style, ...color, ...width } };
        case "shape":
          return { ...el, style: { ...el.style, ...color, ...width, ...fill } };
        case "text":
          return color ? { ...el, style: { ...el.style, ...color } } : el;
        default:
          return el;
      }
    }),
  );
}

export function setBackgroundColor(paneId: string, color: string): void {
  updateCanvasState(paneId, (s) => ({ ...s, backgroundColor: color }));
}

export function toggleDotGrid(paneId: string): void {
  updateCanvasState(paneId, (s) => ({ ...s, showDotGrid: !s.showDotGrid }));
}

/**
 * Set the selected element IDs for a canvas pane.
 */
export function setSelectedIds(paneId: string, ids: string[]): void {
  updateCanvasState(paneId, (state) => ({
    ...state,
    selectedIds: ids,
  }));
}

/**
 * Clear all elements from a canvas pane.
 */
export function clearCanvas(paneId: string): void {
  edit(paneId, () => []);
}

/**
 * Update the viewport state for a canvas pane.
 */
export function setViewport(paneId: string, viewport: ViewportState): void {
  updateCanvasState(paneId, (state) => ({
    ...state,
    viewport,
  }));
}

/**
 * Migrate canvas state from one pane ID to another.
 * Used when locking/unlocking the sidebar to transfer content between
 * CWD-specific and global pane IDs.
 *
 * @param fromPaneId - Source pane ID to copy state from
 * @param toPaneId - Destination pane ID to copy state to
 * @param deleteSource - If true, delete the source state after copying
 */
export function migrateCanvasState(
  fromPaneId: string,
  toPaneId: string,
  deleteSource = false,
): void {
  const sourceState = canvasStateAtomFamily(fromPaneId).get();
  // Only migrate if source has content (not default state)
  if (
    sourceState.elements.length > 0 ||
    sourceState.history.undoStack.length > 0
  ) {
    setCanvasState(toPaneId, { ...sourceState });
    if (deleteSource) {
      // Don't use deleteCanvasState here as we don't want to clear image cache
      // (the images are still in use by the destination)
      canvasStateAtoms.delete(fromPaneId);
    }
  }
}
