import {
  openWorkspace,
  saveWorkspaceAs,
} from "@features/workspaces/client/actions";
import {
  useCurrentWorkspace,
  workspaceMutations,
} from "@features/workspaces/client/queries";
import { useMutation } from "@tanstack/react-query";
import { timestampedName } from "../model";
import { useCallback, useEffect, useState } from "react";

export function useWorkspaces() {
  const workspaceName = useCurrentWorkspace();
  const { mutate: rename } = useMutation(workspaceMutations.rename());

  const [showWorkspacePicker, setShowWorkspacePicker] = useState(false);
  // Save and Duplicate share a dialog, and its title stays while it closes
  const [saveDialog, setSaveDialog] = useState({ isOpen: false, title: "" });
  const [showRenameWorkspaceDialog, setShowRenameWorkspaceDialog] =
    useState(false);

  useEffect(
    () =>
      window.conduit.workspaces.on("openRequested", (name) => {
        void openWorkspace(name);
      }),
    [],
  );

  const setShowSaveWorkspaceDialog = useCallback(
    (title: string) => setSaveDialog({ isOpen: true, title }),
    [],
  );
  const closeSaveWorkspaceDialog = useCallback(
    () => setSaveDialog((dialog) => ({ ...dialog, isOpen: false })),
    [],
  );

  /** Saves the window's tabs as a new workspace and opens it. */
  const saveWorkspace = useCallback(
    (customName: string) => {
      let name = customName.trim();
      if (name.length === 0) name = timestampedName("Layout");

      // A failed save has already said so, and leaves the dialog open
      void saveWorkspaceAs(name).then(
        (saved) => {
          if (saved) closeSaveWorkspaceDialog();
        },
        () => {},
      );
    },
    [closeSaveWorkspaceDialog],
  );

  const renameWorkspace = useCallback(
    (newName: string) => {
      const trimmedName = newName.trim();
      if (
        !workspaceName ||
        trimmedName.length === 0 ||
        trimmedName === workspaceName
      ) {
        setShowRenameWorkspaceDialog(false);
        return;
      }

      rename(
        { from: workspaceName, to: trimmedName },
        { onSuccess: () => setShowRenameWorkspaceDialog(false) },
      );
    },
    [workspaceName, rename],
  );

  return {
    workspaceName,

    showWorkspacePicker,
    setShowWorkspacePicker,
    saveDialog,
    setShowSaveWorkspaceDialog,
    closeSaveWorkspaceDialog,
    showRenameWorkspaceDialog,
    setShowRenameWorkspaceDialog,

    saveWorkspace,
    renameWorkspace,
  };
}
