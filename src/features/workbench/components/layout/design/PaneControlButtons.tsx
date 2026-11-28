import {
  getCommandDisplayTitle,
  useCommand,
} from "@/commands/hooks/useCommand";
import {
  closePane,
  movePane,
  splitPane,
} from "@features/workbench/client/actions/pane";
import { movePaneToTab } from "@features/workbench/client/actions/tab";
import type { PaneDirection } from "@features/workbench/client/layout";
import { ApplicationCommands } from "@shared/commands";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CornerUpRight,
  Grip,
  SplitSquareHorizontal,
  SplitSquareVertical,
  X,
} from "lucide-react";
import { useRef, useState } from "react";
import {
  PaneControlFanButtons,
  type SplitButtonPosition,
} from "./PaneControlFanButtons";

/**
 * Custom hook to manage fan menu visibility with timeout-based hiding
 */
function useFanMenuState() {
  const [hoveredPosition, setHoveredPosition] =
    useState<SplitButtonPosition | null>(null);
  const hideTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const clearHideTimeout = () => {
    if (hideTimeoutRef.current) {
      clearTimeout(hideTimeoutRef.current);
      hideTimeoutRef.current = null;
    }
  };

  const handleVisibilityChange = (
    position: SplitButtonPosition,
    visible: boolean,
  ) => {
    if (!visible) {
      // Clear any existing timeout and set a new one
      clearHideTimeout();
      hideTimeoutRef.current = setTimeout(() => {
        setHoveredPosition((current) => {
          // Only clear if we're still showing this position
          return current === position ? null : current;
        });
      }, 350);
    } else {
      // Cancel any pending hide and immediately switch to this position
      clearHideTimeout();
      setHoveredPosition(position);
    }
  };

  return {
    hoveredPosition,
    handleVisibilityChange,
  };
}

const groupBaseClass =
  "bg-elevated border border-accent border-dashed rounded-lg backdrop-blur-sm overflow-hidden pointer-events-auto";

const dividerColorClass = "divide-accent";

const groupClasses = {
  center: `${groupBaseClass} flex divide-x ${dividerColorClass} divide-dashed`,
  top: `${groupBaseClass} flex divide-x ${dividerColorClass} divide-dashed rounded-t-none border-t-0`,
  bottom: `${groupBaseClass} flex divide-x ${dividerColorClass} rounded-b-none divide-dashed border-b-0`,
  left: `${groupBaseClass} flex flex-col divide-y ${dividerColorClass} rounded-l-none divide-dashed border-l-0`,
  right: `${groupBaseClass} flex flex-col divide-y ${dividerColorClass} rounded-r-none divide-dashed border-r-0`,
} as const;

const buttonClass =
  "flex items-center justify-center w-8 h-8 rounded-none hover:bg-accent hover:text-background transition-all duration-200 hover:scale-110 hover:shadow-[0_0_20px_rgba(59,130,246,0.6)] active:scale-95";

const iconClass = "w-5 h-5 pointer-events-none";

const edges = [
  {
    position: "top",
    placement: "top-0 left-1/2 -translate-x-1/2",
    direction: "column",
    insertBefore: true,
    move: "up",
    splitCommand: ApplicationCommands.PANE_SPLIT_TOP,
    moveCommand: ApplicationCommands.PANE_MOVE_UP,
    SplitIcon: SplitSquareVertical,
    MoveIcon: ArrowUp,
  },
  {
    position: "bottom",
    placement: "bottom-0 left-1/2 -translate-x-1/2",
    direction: "column",
    insertBefore: false,
    move: "down",
    splitCommand: ApplicationCommands.PANE_SPLIT_BOTTOM,
    moveCommand: ApplicationCommands.PANE_MOVE_DOWN,
    SplitIcon: SplitSquareVertical,
    MoveIcon: ArrowDown,
  },
  {
    position: "left",
    placement: "left-0 top-1/2 -translate-y-1/2",
    direction: "row",
    insertBefore: true,
    move: "left",
    splitCommand: ApplicationCommands.PANE_SPLIT_LEFT,
    moveCommand: ApplicationCommands.PANE_MOVE_LEFT,
    SplitIcon: SplitSquareHorizontal,
    MoveIcon: ArrowLeft,
  },
  {
    position: "right",
    placement: "right-0 top-1/2 -translate-y-1/2",
    direction: "row",
    insertBefore: false,
    move: "right",
    splitCommand: ApplicationCommands.PANE_SPLIT_RIGHT,
    moveCommand: ApplicationCommands.PANE_MOVE_RIGHT,
    SplitIcon: SplitSquareHorizontal,
    MoveIcon: ArrowRight,
  },
] as const;

interface PaneControlButtonsProps {
  tabId: string;
  paneId: string;
  canMoveLeft: boolean;
  canMoveRight: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  isOnlyPane: boolean;
  isOnlyTab: boolean;
  onDragStart: (e: React.DragEvent) => void;
  onDragEnd: () => void;
  onOpenPaneActions?: () => void;
}

export function PaneControlButtons({
  tabId,
  paneId,
  canMoveLeft,
  canMoveRight,
  canMoveUp,
  canMoveDown,
  isOnlyPane,
  isOnlyTab,
  onDragStart,
  onDragEnd,
  onOpenPaneActions,
}: PaneControlButtonsProps) {
  const { hoveredPosition: hoveredSplitButton, handleVisibilityChange } =
    useFanMenuState();
  const moveToTabCmd = useCommand(ApplicationCommands.PANE_MOVE_TO_TAB);
  const closeCmd = useCommand(ApplicationCommands.PANE_CLOSE);

  const canMove: Record<PaneDirection, boolean> = {
    up: canMoveUp,
    down: canMoveDown,
    left: canMoveLeft,
    right: canMoveRight,
  };

  // Show move to new tab button if there are multiple panes in the tab
  const showMoveToNewTab = !isOnlyPane;

  // Show close button if there are multiple panes OR multiple tabs
  const showClose = !isOnlyPane || !isOnlyTab;

  return (
    <div
      className="absolute inset-0"
      onMouseLeave={() => {
        if (hoveredSplitButton) {
          handleVisibilityChange(hoveredSplitButton, false);
        }
      }}
      style={{ pointerEvents: "none" }}
    >
      {/* Center buttons (Drag grip, Move to new tab, and Close) */}
      {(showMoveToNewTab || showClose) && (
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[32] flex flex-col items-center gap-2 pointer-events-none">
          <div className={groupClasses.center}>
            {showMoveToNewTab && (
              <button
                className={buttonClass}
                onClick={() => movePaneToTab(tabId, paneId)}
                title={getCommandDisplayTitle(moveToTabCmd)}
              >
                <CornerUpRight className={iconClass} />
              </button>
            )}
            <button
              draggable
              onDragStart={onDragStart}
              onDragEnd={onDragEnd}
              className={`${buttonClass} cursor-grab active:cursor-grabbing`}
              title="Drag to move pane"
              type="button"
            >
              <Grip className={iconClass} />
            </button>
            {showClose && (
              <button
                className={buttonClass}
                onClick={() => closePane(tabId, paneId)}
                title={getCommandDisplayTitle(closeCmd)}
              >
                <X className={iconClass} />
              </button>
            )}
          </div>
        </div>
      )}

      {edges.map((edge) => (
        <PaneControlEdge
          key={edge.position}
          edge={edge}
          tabId={tabId}
          paneId={paneId}
          canMove={canMove[edge.move]}
          isHovered={hoveredSplitButton === edge.position}
          onVisibilityChange={(visible) =>
            handleVisibilityChange(edge.position, visible)
          }
          onOpenPaneActions={onOpenPaneActions}
        />
      ))}
    </div>
  );
}

interface PaneControlEdgeProps {
  edge: (typeof edges)[number];
  tabId: string;
  paneId: string;
  canMove: boolean;
  isHovered: boolean;
  onVisibilityChange: (visible: boolean) => void;
  onOpenPaneActions?: () => void;
}

/** One edge's split and move buttons, and the fan-out menu its split opens */
function PaneControlEdge({
  edge,
  tabId,
  paneId,
  canMove,
  isHovered,
  onVisibilityChange,
  onOpenPaneActions,
}: PaneControlEdgeProps) {
  const splitCmd = useCommand(edge.splitCommand);
  const moveCmd = useCommand(edge.moveCommand);

  return (
    <>
      <div
        className={`absolute ${edge.placement} z-[32] ${groupClasses[edge.position]}`}
      >
        <button
          className={buttonClass}
          onClick={() =>
            void splitPane(tabId, paneId, edge.direction, edge.insertBefore)
          }
          onMouseEnter={() => onVisibilityChange(true)}
          onMouseLeave={() => onVisibilityChange(false)}
          title={getCommandDisplayTitle(splitCmd)}
        >
          <edge.SplitIcon className={iconClass} />
        </button>

        {canMove && (
          <button
            className={buttonClass}
            onClick={() => movePane(tabId, paneId, edge.move)}
            title={getCommandDisplayTitle(moveCmd)}
          >
            <edge.MoveIcon className={iconClass} />
          </button>
        )}
      </div>

      <PaneControlFanButtons
        tabId={tabId}
        paneId={paneId}
        position={edge.position}
        direction={edge.direction}
        insertBefore={edge.insertBefore}
        hasMoveButton={canMove}
        isHovered={isHovered}
        onVisibilityChange={onVisibilityChange}
        onOpenPaneActions={onOpenPaneActions}
      />
    </>
  );
}
