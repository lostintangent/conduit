/**
 * The sidebar's canvas. It shows one drawing for the whole app, which stays
 * put as you switch folders.
 */

import { CanvasPane } from "@features/canvas/components/CanvasPane";
import { sidebarPaneIds } from "@features/workbench/client/sidebarStore";
import { noop } from "@/utils";

export function CanvasView() {
  return <CanvasPane paneId={sidebarPaneIds.canvas()} onContextMenu={noop} />;
}
