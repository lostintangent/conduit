import {
  openWorkspace,
  saveWorkspaceAs,
} from "@features/workspaces/client/actions";
import { workspaceDialogAtom } from "@features/workspaces/client/atoms";
import {
  useCurrentWorkspace,
  workspaceMutations,
} from "@features/workspaces/client/queries";
import { InputDialog } from "@/ui/input-dialog";
import { useMutation } from "@tanstack/react-query";
import { useSelector } from "@tanstack/react-store";
import { useEffect, useState } from "react";
import { timestampedName } from "../model";
import { WorkspacePicker } from "./WorkspacePicker";

/** The workspace picker and the save and rename dialogs, open on `workspaceDialogAtom` */
export function WorkspaceDialogs() {
  const dialog = useSelector(workspaceDialogAtom);
  const workspaceName = useCurrentWorkspace();
  const { mutate: rename } = useMutation(workspaceMutations.rename());
  const close = () => workspaceDialogAtom.set(null);

  // Save and Duplicate share a dialog, and its title stays while it closes
  const isSaving = dialog === "save" || dialog === "duplicate";
  const [saveTitle, setSaveTitle] = useState("Save workspace");
  const title =
    dialog === "duplicate" ? "Duplicate workspace" : "Save workspace";
  if (isSaving && title !== saveTitle) setSaveTitle(title);

  useEffect(
    () =>
      window.conduit.workspaces.on("openRequested", (name) => {
        void openWorkspace(name);
      }),
    [],
  );

  /** Saves the window's tabs as a new workspace and opens it. */
  const saveWorkspace = (customName: string) => {
    let name = customName.trim();
    if (name.length === 0) name = timestampedName("Layout");

    // A failed save has already said so, and leaves the dialog open
    void saveWorkspaceAs(name).then(
      (saved) => {
        if (saved) close();
      },
      () => {},
    );
  };

  const renameWorkspace = (newName: string) => {
    const trimmedName = newName.trim();
    if (
      !workspaceName ||
      trimmedName.length === 0 ||
      trimmedName === workspaceName
    ) {
      close();
      return;
    }

    rename({ from: workspaceName, to: trimmedName }, { onSuccess: close });
  };

  return (
    <>
      <InputDialog
        isOpen={isSaving}
        initialValue=""
        onClose={close}
        onSave={saveWorkspace}
        title={saveTitle}
        placeholder="e.g., Frontend Dev, API Testing..."
      />

      <InputDialog
        isOpen={dialog === "rename"}
        initialValue={workspaceName ?? ""}
        onClose={close}
        onSave={renameWorkspace}
        title="Rename workspace"
        placeholder="Enter new worspace name..."
      />

      <WorkspacePicker isOpen={dialog === "open"} onClose={close} />
    </>
  );
}
