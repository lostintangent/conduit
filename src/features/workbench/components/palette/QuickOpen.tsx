import { getCommandRegistry, getContextKeyService } from "@/commands";
import { useCommands } from "@/commands/hooks/useCommands";
import { invokeEditorCommand } from "@features/editor/client/editorCommandHandlers";
import { updatePaneProperty } from "@features/workbench/client/actions/pane";
import {
  activeTabAtom,
  commandPaletteAtom,
} from "@features/workbench/client/atoms";
import { sidebarStateAtom } from "@features/workbench/client/sidebarStore";
import { useSelector } from "@tanstack/react-store";
import { useRef } from "react";
import { CommandPalette } from "./CommandPalette";

/** The command palette, open on `commandPaletteAtom`'s text */
export function QuickOpen({ cwd }: { cwd: string }) {
  const initialValue = useSelector(commandPaletteAtom);
  if (initialValue === null) return null;
  return <OpenQuickOpen cwd={cwd} initialValue={initialValue} />;
}

// Lists commands only while it's open, since the list follows every context key
function OpenQuickOpen({
  cwd,
  initialValue,
}: {
  cwd: string;
  initialValue: string;
}) {
  const commands = useCommands(getCommandRegistry(), getContextKeyService());
  const openedInPaneId = useRef<string>(undefined);
  return (
    <CommandPalette
      open
      cwd={cwd}
      onOpenChange={(open) => {
        if (!open) commandPaletteAtom.set(null);
      }}
      initialValue={initialValue}
      commands={commands}
      onSelectFile={(filePath) => {
        openedInPaneId.current = openFile(filePath);
      }}
      onCloseAutoFocus={() => {
        // The picked file takes focus, rather than what had it, like the tree
        if (openedInPaneId.current) {
          invokeEditorCommand(openedInPaneId.current, "focusEditor");
        }
      }}
    />
  );
}

/**
 * Opens a file in the active editor pane, else in an editor pane with the
 * active terminal's cwd, else in the sidebar
 *
 * @returns The active editor pane's ID, when it's the one it opened in
 */
function openFile(filePath: string) {
  const activeTab = activeTabAtom.get();
  if (!activeTab || !activeTab.activePaneId) {
    return;
  }

  const activePane = activeTab.panes[activeTab.activePaneId];
  if (activePane?.type === "editor") {
    updatePaneProperty(activeTab.id, activeTab.activePaneId, {
      file: filePath,
    });
    return activeTab.activePaneId;
  }

  const activePaneCwd = activePane?.type === "terminal" ? activePane.cwd : null;
  const matchingEditorPaneId = activePaneCwd
    ? Object.entries(activeTab.panes).find(
        ([, pane]) => pane.type === "editor" && pane.cwd === activePaneCwd,
      )?.[0]
    : undefined;

  if (matchingEditorPaneId) {
    updatePaneProperty(activeTab.id, matchingEditorPaneId, {
      file: filePath,
    });
  } else {
    sidebarStateAtom.set({
      isOpen: true,
      view: "editor",
      navigation: {
        editorFile: filePath,
        editorTreeMode: "all",
      },
    });
  }
}
