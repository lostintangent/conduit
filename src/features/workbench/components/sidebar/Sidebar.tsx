/**
 * Sidebar - A persistent panel that overlays from the right side
 *
 * Features:
 * - Slides in/out with animation (toggled via Cmd+E)
 * - Resizable width with drag handle (persisted to localStorage)
 * - Activity bar for switching between editor, browser, and canvas views
 * - CWD synced to active terminal/editor pane
 */

import { ErrorBoundary } from "@/ui/error-boundary";
import { applicationModeAtom } from "@features/workbench/client/atoms";
import {
  sidebarStateAtom,
  type SidebarView,
} from "@features/workbench/client/sidebarStore";
import { useAtom, useSelector } from "@tanstack/react-store";
import { Activity, useEffect, useRef, useState } from "react";
import { ResizablePanel } from "./ResizablePanel";
import { SidebarActivityBar } from "./SidebarActivityBar";
import { BrowserView } from "@features/browser/components/BrowserView";
import { CanvasView } from "@features/canvas/components/CanvasView";
import { EditorView } from "@features/editor/components/EditorView";

// =============================================================================
// Constants
// =============================================================================

const SIDEBAR_WIDTH_STORAGE_KEY = "sidebar-width-percent";

// =============================================================================
// Types
// =============================================================================

interface SidebarProps {
  cwd: string;
}

// =============================================================================
// Main Component
// =============================================================================

export function Sidebar({ cwd }: SidebarProps) {
  const [sidebarState, setSidebarState] = useAtom(sidebarStateAtom);
  const { isOpen, view } = sidebarState;

  const applicationMode = useSelector(applicationModeAtom);

  // Maximized state (full width) - not persisted, resets on close
  const [isMaximized, setIsMaximized] = useState(false);

  // Close sidebar when application mode changes (skip initial mount)
  const prevApplicationModeRef = useRef(applicationMode);
  useEffect(() => {
    if (prevApplicationModeRef.current !== applicationMode) {
      setSidebarState((prev) => ({ ...prev, isOpen: false }));
      prevApplicationModeRef.current = applicationMode;
    }
  }, [applicationMode, setSidebarState]);

  // Reset maximized state when sidebar closes
  useEffect(() => {
    if (!isOpen) {
      setIsMaximized(false);
    }
  }, [isOpen]);

  const setView = (newView: SidebarView) =>
    setSidebarState((prev) => ({ ...prev, view: newView }));

  const closeSidebar = () =>
    setSidebarState((prev) => ({ ...prev, isOpen: false }));

  const toggleMaximized = () => setIsMaximized((prev) => !prev);

  // Content visibility for Activity - coordinates with slide animation:
  // - Opening: show content immediately (visible during slide-in)
  // - Closing: keep content visible until slide-out completes, then hide
  const [isContentVisible, setIsContentVisible] = useState(false);

  useEffect(() => {
    if (isOpen) setIsContentVisible(true);
  }, [isOpen]);

  const handleTransitionEnd = () => {
    if (!isOpen) setIsContentVisible(false);
  };

  return (
    <ResizablePanel
      storageKey={SIDEBAR_WIDTH_STORAGE_KEY}
      isOpen={isOpen}
      isMaximized={isMaximized}
      defaultWidthPercent={0.5}
      onTransitionEnd={handleTransitionEnd}
    >
      <Activity mode={isContentVisible ? "visible" : "hidden"}>
        <div className="flex h-full">
          {/* Activity Bar */}
          <SidebarActivityBar
            view={view}
            onViewChange={setView}
            isMaximized={isMaximized}
            onMaximizeToggle={toggleMaximized}
            onClose={closeSidebar}
          />

          {/* Content */}
          <div className="flex-1 min-w-0 min-h-0 flex flex-col">
            <ErrorBoundary resetKey={view}>
              {view === "editor" ? (
                <EditorView cwd={cwd} />
              ) : view === "browser" ? (
                <BrowserView />
              ) : (
                <CanvasView cwd={cwd} isLocked={true} />
              )}
            </ErrorBoundary>
          </div>
        </div>
      </Activity>
    </ResizablePanel>
  );
}
