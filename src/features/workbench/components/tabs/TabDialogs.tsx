import { useSettings } from "@features/settings/client/queries";
import { enqueueNotification } from "@features/workbench/client/actions/notifications";
import {
  duplicateTab,
  generateIncrementedTabTitle,
  getActiveTabCwd,
  updateTabProperty,
} from "@features/workbench/client/actions/tab";
import { tabDialogAtom, tabsAtom } from "@features/workbench/client/atoms";
import { InputDialog } from "@/ui/input-dialog";
import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";
import { DuplicateTabDialog } from "./DuplicateTabDialog";

/** The rename and duplicate-with-cwd dialogs, open on `tabDialogAtom` */
export function TabDialogs() {
  const dialog = useSelector(tabDialogAtom);
  const homeDirectory = useSettings((s) => s.homeDirectory);
  const close = () => tabDialogAtom.set(null);

  // Worked out as a dialog opens, so they don't follow the tab while it's open
  const initial = useMemo(() => {
    const tabs = tabsAtom.get();
    const tab = dialog ? tabs.find((t) => t.id === dialog.tabId) : undefined;
    return {
      name: tab?.name ?? "",
      cwd: getActiveTabCwd(tab, homeDirectory),
      title: generateIncrementedTabTitle(tab?.name, tabs) ?? "",
    };
  }, [dialog, homeDirectory]);

  const rename = (name: string) => {
    if (!dialog) return;
    updateTabProperty(dialog.tabId, {
      name: name.length > 0 ? name : undefined,
    });
    close();
  };

  const duplicate = async (cwd: string, title?: string) => {
    if (!dialog || !tabsAtom.get().some((t) => t.id === dialog.tabId)) {
      return;
    }

    const trimmedCwd = cwd.trim();
    if (trimmedCwd.length === 0) {
      close();
      return;
    }

    try {
      await window.conduit.files.readDirectory(trimmedCwd, trimmedCwd);
    } catch {
      enqueueNotification({
        kind: "error",
        message: `Directory not found: ${trimmedCwd}`,
      });
      return;
    }

    await duplicateTab(dialog.tabId, {
      cwd: trimmedCwd,
      title: title || undefined,
    });
    close();
  };

  return (
    <>
      <InputDialog
        isOpen={dialog?.kind === "rename"}
        initialValue={initial.name}
        onClose={close}
        onSave={rename}
        title="Rename tab"
        placeholder="Enter a name..."
      />

      <DuplicateTabDialog
        isOpen={dialog?.kind === "duplicate"}
        initialCwd={initial.cwd}
        initialTitle={initial.title}
        onClose={close}
        onSave={duplicate}
      />
    </>
  );
}
