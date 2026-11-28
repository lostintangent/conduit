import type { ContextMenuAction } from "@/commands/menus/types";
import { MonacoModelRegistry } from "@features/editor/client/MonacoModelRegistry";
import {
  getParentPath,
  getRelativePath,
} from "@features/editor/components/utils/pathUtils";
import { getSettings } from "@features/settings/client/queries";

/** What was right-clicked in a file tree */
export type FileTreeMenuEntry = {
  /** Its absolute path */
  path: string;
  isFile: boolean;
  isSymlink?: boolean;
};

/** The tree whose menu it is, and what its items do there */
export type FileTreeMenuTarget = {
  cwd: string;
  beginCreate: (parentPath: string, type: "file" | "folder") => void;
  rename: (path: string) => void;
  delete: (path: string) => void;
  /** Given in the Changes tree: the entry's section, and its git actions */
  changes?: {
    staged: boolean;
    stage: () => void;
    unstage: () => void;
    revert: () => void;
  };
};

/**
 * A file tree's right-click menu for an entry, or for the tree's empty space
 * when there's none. A staged entry can't be renamed, deleted or reverted.
 */
export function fileTreeMenu(
  entry: FileTreeMenuEntry | null,
  tree: FileTreeMenuTarget,
): ContextMenuAction[] {
  const { changes } = tree;
  const copy = (text: string) => window.conduit.workbench.writeClipboard(text);

  // A file's new sibling, a folder's new child, or a new entry at the root
  const parentPath = !entry
    ? tree.cwd
    : entry.isFile
      ? getParentPath(entry.path) || "/"
      : entry.path;
  const actions: ContextMenuAction[] = [
    {
      title: "New File",
      group: "1_new",
      run: () => tree.beginCreate(parentPath, "file"),
    },
    {
      title: "New Folder",
      group: "1_new",
      run: () => tree.beginCreate(parentPath, "folder"),
    },
  ];

  if (entry) {
    const { path } = entry;
    if (!changes?.staged) {
      actions.push(
        { title: "Rename", group: "2_edit", run: () => tree.rename(path) },
        { title: "Delete", group: "2_edit", run: () => tree.delete(path) },
      );
    }
    actions.push(
      { title: "Copy Path", group: "3_copy", run: () => copy(path) },
      {
        title: "Copy Relative Path",
        group: "3_copy",
        run: () => copy(getRelativePath(path, tree.cwd)),
      },
    );
  }

  actions.push({
    title: "Reveal in Finder",
    group: "4_reveal",
    run: () =>
      void window.conduit.workbench.showItemInFolder(entry?.path ?? tree.cwd),
  });

  if (entry?.isFile && !entry.isSymlink && !changes) {
    const { path } = entry;
    const { homeDirectory, dotfilesRepo } = getSettings();
    if (dotfilesRepo && path.startsWith(homeDirectory + "/")) {
      actions.push({
        title: "Add to Dotfiles",
        group: "5_dotfiles",
        run: () => {
          // The file becomes a symlink right away, so its model isn't orphaned
          MonacoModelRegistry.getInstance().suppressOrphanWarning(path);
          void window.conduit.dotfiles.addFile(path);
        },
      });
    }
  }

  if (changes) {
    actions.push(
      ...(changes.staged
        ? [{ title: "Unstage", group: "6_git", run: changes.unstage }]
        : [
            { title: "Stage", group: "6_git", run: changes.stage },
            { title: "Revert", group: "6_git", run: changes.revert },
          ]),
    );
  }

  return actions;
}
