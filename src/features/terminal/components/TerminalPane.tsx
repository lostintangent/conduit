import { ApplicationCommands } from "@shared/commands";
import { useCommand } from "@/commands/hooks/useCommand";
import { isChordPending } from "@/commands/hooks/useKeybindingDispatch";
import { clearPressedKeys } from "@/commands/keybindings/parser";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui/tooltip";
import { useFocusWhenActive } from "@/hooks/useFocusWhenActive";
import { useImageDrop } from "@/hooks/useImageDrop";
import {
  createHyperTerminal,
  isHyperTerminal,
} from "@features/workbench/client/actions/hyperTerminal";
import { splitPane } from "@features/workbench/client/actions/pane";
import type { ApplicationMode } from "@features/workbench/client/atoms";
import { applicationModeAtom } from "@features/workbench/client/atoms";
import { getSettings, useSettings } from "@features/settings/client/queries";
import type { TerminalPane as TerminalPaneType } from "@features/workbench/model";
import { useSelector } from "@tanstack/react-store";
import { Keyboard } from "lucide-react";
import React, { useEffect, useEffectEvent, useRef, useState } from "react";
import { AgentPanel, type AgentPanelHandle } from "./shell/AgentPanel";
import { RepoScriptsMenu } from "./shell/RepoScriptsMenu";
import { SearchWidget, type SearchWidgetHandle } from "./shell/SearchWidget";
import { TerminalGitStats } from "./shell/TerminalGitStats";
import {
  attach,
  getOrCreate,
  type LinkHandler,
  type TerminalEntry,
} from "../client/terminalViews";
import { pasteImage } from "./pasteImage";
import { useRuntimeTimer } from "./useRuntimeTimer";

// The terminal's own keys, which reach it before the terminal sees them
const handleTerminalKeys = (
  entry: TerminalEntry,
  showSearchWidget: () => void,
  togglePromptMode: () => void,
): (() => void) => {
  const onKeyDown = (event: KeyboardEvent) => {
    // While an app chord is pending, its next key goes to the app instead of
    // the shell, as in VS Code. That's how Cmd+K F works from a terminal.
    if (isChordPending()) {
      event.stopPropagation();
      entry.element.parentElement?.dispatchEvent(
        new KeyboardEvent(event.type, event),
      );
      return;
    }

    const isCtrlOrMeta = event.ctrlKey || event.metaKey;

    // Cmd+F or Ctrl+F: Show the search widget
    if (
      isCtrlOrMeta &&
      !event.shiftKey &&
      !event.altKey &&
      event.key.toLowerCase() === "f"
    ) {
      event.preventDefault();
      event.stopPropagation();
      clearPressedKeys();
      showSearchWidget();
      return;
    }

    // Cmd+/ or Cmd+?: Toggle agent prompt mode
    if (
      isCtrlOrMeta &&
      !event.altKey &&
      (event.key === "/" || event.key === "?")
    ) {
      event.preventDefault();
      event.stopPropagation();
      clearPressedKeys();
      togglePromptMode();
      return;
    }

    // Typed like Ctrl+C, so a synchronized tab sends it to every pane.
    if (
      event.metaKey &&
      !event.shiftKey &&
      !event.altKey &&
      event.key.toLowerCase() === "c" &&
      !entry.view.selection
    ) {
      event.preventDefault();
      entry.view.sendKey({ key: "c", ctrlKey: true });
    }
  };

  // A Cmd+click on a link is the link's, so the pane doesn't take it for
  // focus mode. Thrush shows a link's anchor only while it follows a click.
  const onMouseDown = (event: MouseEvent) => {
    if (event.metaKey && (event.target as Element).closest("a[href]")) {
      event.stopPropagation();
    }
  };

  entry.element.addEventListener("keydown", onKeyDown, true);
  entry.element.addEventListener("mousedown", onMouseDown);
  return () => {
    entry.element.removeEventListener("keydown", onKeyDown, true);
    entry.element.removeEventListener("mousedown", onMouseDown);
  };
};

/**
 * Terminal lifecycle overview:
 *
 * 1. React renders <TerminalPane/>.
 * 2. We call getOrCreate(sessionId, paneId) to reuse or construct a Thrush terminal view.
 * 3. attach(paneId, container) mounts the view into the pane.
 * 4. The view fits itself to the pane, and resizes the PTY on its first fit and whenever cols/rows
 *    change. The first resize also tells the main process it can send the PTY output it kept.
 * 5. As the terminal receives data it renders inside the pane; keypresses send input to the PTY via IPC.
 * 6. When the pane's session closes we dispose the view.
 */

type TerminalPaneProps = {
  pane: TerminalPaneType;
  isActive: boolean;
  tabId?: string;
  /**
   * Pre-resolved sessionId for this terminal. For cloned terminals, this should
   * be the source terminal's sessionId. Passing this from the parent avoids
   * TerminalPane needing to subscribe to all tabs just to look up clone sources.
   */
  resolvedSessionId?: string;
  onContextMenu?: (event: React.MouseEvent<HTMLDivElement>) => void;
  onActivate?: (event?: React.MouseEvent<HTMLDivElement>) => void;
  // Without a handler, links open in the default browser.
  onLinkClick?: LinkHandler;
  showDimensions?: boolean;
  isTabSynchronized?: boolean;
  fontSize?: number;
};

export const TerminalPane = ({
  pane,
  isActive,
  tabId,
  resolvedSessionId,
  onContextMenu,
  onActivate,
  onLinkClick,
  showDimensions = true,
  isTabSynchronized = false,
  fontSize,
}: TerminalPaneProps) => {
  const { id: paneId, sessionId: terminalId, cwd } = pane;
  const playButtonTarget = useSettings((s) => s.playButtonTarget);
  const applicationMode = useSelector(applicationModeAtom);

  const toggleSyncCmd = useCommand(ApplicationCommands.TAB_TOGGLE_SYNCHRONIZE);

  const paneRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const terminalRef = useRef<TerminalEntry | null>(null);
  const previousApplicationModeRef = useRef<ApplicationMode>(applicationMode);

  const [dimensions, setDimensions] = useState<{
    width: number;
    height: number;
  } | null>(null);

  const agentPanelRef = useRef<AgentPanelHandle | null>(null);
  const searchWidgetRef = useRef<SearchWidgetHandle | null>(null);

  // Use pre-resolved sessionId from parent (handles clone lookup), fall back to pane's own sessionId
  const sessionId = resolvedSessionId ?? terminalId;

  const { isImageDragOver, dragHandlers: imageDragHandlers } = useImageDrop({
    enabled: applicationMode === "normal",
    onImageDrop: (file) => pasteImage(sessionId, file),
  });

  const { display: runtimeDisplay, isRunning: isRuntimeRunning } =
    useRuntimeTimer({
      sessionId,
      enabled: isTabSynchronized,
    });

  const focusTerminal = () =>
    requestAnimationFrame(() => terminalRef.current?.view.focus());

  const showSearchWidget = (entry: TerminalEntry) => {
    const selection = entry.view.selection.replace(/\s+/g, " ").trim();
    searchWidgetRef.current?.show(entry, selection);
  };

  // The terminal is set up once, and the handler changes with the pane's tab
  const followLink = useEffectEvent((url: string, newPane: boolean) =>
    onLinkClick?.(url, newPane),
  );

  const handleRunScript = async (scriptName: string) => {
    if (!tabId) return;

    const command = `npm i && npm run ${scriptName}`;

    if (playButtonTarget === "hyper") {
      await createHyperTerminal(cwd, command);
    } else {
      await splitPane(tabId, paneId, "row", false, {
        terminalOptions: { cwd: cwd ?? undefined, command },
      });
    }
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const entry = getOrCreate(sessionId, paneId, getSettings(), fontSize);
    terminalRef.current = entry;
    if (fontSize !== undefined) entry.view.fontSize = fontSize;
    attach(paneId, container);

    let overlayTimeout: ReturnType<typeof setTimeout> | undefined;
    entry.onResize = (width, height) => {
      setDimensions({ width, height });
      clearTimeout(overlayTimeout);
      overlayTimeout = setTimeout(() => setDimensions(null), 800);
    };
    entry.onLink = onLinkClick
      ? (url, newPane) => followLink(url, newPane)
      : undefined;
    const stopHandlingKeys = handleTerminalKeys(
      entry,
      () => showSearchWidget(entry),
      () => agentPanelRef.current?.toggle(),
    );

    return () => {
      stopHandlingKeys();
      entry.onResize = undefined;
      entry.onLink = undefined;
      clearTimeout(overlayTimeout);
      setDimensions(null);
      terminalRef.current = null;
    };
  }, [sessionId, fontSize]);

  useFocusWhenActive(isActive, paneRef, () =>
    terminalRef.current?.view.focus(),
  );

  useEffect(() => {
    if (!isActive) {
      previousApplicationModeRef.current = applicationMode;
      return;
    }

    if (applicationMode === previousApplicationModeRef.current) {
      return;
    }

    previousApplicationModeRef.current = applicationMode;

    if (applicationMode === "focus" || applicationMode === "normal") {
      focusTerminal();
    }
  }, [applicationMode, isActive, focusTerminal]);

  return (
    <div
      ref={paneRef}
      className="group w-full h-full flex-1 min-w-0 min-h-0 overflow-hidden relative bg-background"
      onContextMenu={onContextMenu}
      onMouseDown={onActivate}
      {...imageDragHandlers}
    >
      {/* Image drop overlay */}
      {isImageDragOver && (
        <div className="pointer-events-none absolute inset-0 z-[35] bg-accent/40" />
      )}

      <div className="w-full h-full" ref={containerRef} />

      {isTabSynchronized && (
        <div className="absolute top-2 right-3 z-20">
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  toggleSyncCmd.execute();
                }}
                className="flex items-center gap-1.5 rounded-full bg-elevated border-elevated-border border px-2 py-1 text-[0.65rem] hover:bg-accent"
              >
                <Keyboard size={12} />
                {runtimeDisplay && (
                  <span
                    className={`font-mono tabular-nums ${isRuntimeRunning ? "text-foreground" : "text-muted-foreground"}`}
                  >
                    {runtimeDisplay}
                  </span>
                )}
              </button>
            </TooltipTrigger>
            <TooltipContent>Stop synchronizing</TooltipContent>
          </Tooltip>
        </div>
      )}

      {/* Git stats badge (top-right, pinned) - only show when in a tab (not hyper terminal or quick pane) */}
      {tabId && <TerminalGitStats cwd={cwd} />}

      <SearchWidget ref={searchWidgetRef} onClosed={focusTerminal} />

      {showDimensions && dimensions && !isHyperTerminal(terminalId) && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-30">
          <div className="bg-elevated px-6 py-3 rounded-lg text-lg font-semibold border border-elevated-border shadow-lg">
            {dimensions.width} × {dimensions.height}
          </div>
        </div>
      )}

      {/* Repository scripts menu */}
      <div className="pointer-events-auto absolute top-3 right-3 flex flex-col items-end gap-2 text-white z-50">
        <RepoScriptsMenu cwd={cwd} onRunScript={handleRunScript} />
      </div>

      {/* Agent Panel - floats above terminal */}
      <AgentPanel
        ref={agentPanelRef}
        sessionId={sessionId}
        cwd={cwd}
        onClosed={focusTerminal}
      />
    </div>
  );
};
