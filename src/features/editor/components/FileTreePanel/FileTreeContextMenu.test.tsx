import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { queryClient } from "@/query";
import type { DirectoryEntry } from "@features/files/model";
import type { GitSubscription } from "@features/git/client/GitSubscription";
import type { GitFileStatus } from "@features/git/model";
import type { ContextMenuOptions } from "@shared/commands";
import {
  render,
  seedSettings,
} from "../../../../../tests/renderer/queryRender";
import { mockFiles } from "../../../../../tests/renderer/files";
import { mockGitWrites } from "../../../../../tests/renderer/git";

// Main's side of a native menu: it shows the items, and a pick comes back to
// every listener with the options the menu was shown with. Set before the
// imports, since the app's menu handler reads it as it loads.
const { shownMenus, pickListeners } = vi.hoisted(() => {
  const shownMenus: ContextMenuOptions[] = [];
  const pickListeners = new Set<(payload: object) => void>();
  Object.assign(window, {
    conduit: {
      git: { isGitAvailable: async () => true },
      workbench: {
        showContextMenu: (options: ContextMenuOptions) =>
          shownMenus.push(options),
        on: (event: string, listener: (payload: object) => void) => {
          if (event !== "contextMenuCommand") return () => {};
          pickListeners.add(listener);
          return () => pickListeners.delete(listener);
        },
      },
    },
  });
  return { shownMenus, pickListeners };
});

import { useContextMenu } from "@/commands/hooks/useContextMenu";
import { FileTreeChanges } from "./FileTreeChanges";
import { FileTreeNormal } from "./FileTreeNormal";

/** The app's handler for menu picks */
function MenuHandler() {
  useContextMenu({ canChangeTitle: () => false });
  return null;
}

/** Pick an item from the last menu shown. */
function pick(title: string) {
  const menu = shownMenus.at(-1)!;
  const item = menu.menuItems.find((item) => item.title === title);
  if (!item || !("commandId" in item)) throw new Error(`No ${title} item`);
  act(() => {
    for (const listener of pickListeners) {
      listener({ commandId: item.commandId, ...menu });
    }
  });
}

const file = (name: string): DirectoryEntry => ({
  name,
  type: "file",
  isSymlink: false,
});

const changed = (path: string) =>
  new Map<string, GitFileStatus>([
    [path, { path, status: "modified", staged: false }],
  ]);

describe("file tree context menu", () => {
  // The Files tree's menu reads settings outside React
  beforeAll(() => seedSettings(queryClient));

  let files: ReturnType<typeof mockFiles>;
  let git: ReturnType<typeof mockGitWrites>;
  beforeEach(() => {
    shownMenus.length = 0;
    files = mockFiles();
    git = mockGitWrites();
  });

  it("reverts only in the Changes tree whose menu was picked", async () => {
    render(
      <>
        <MenuHandler />
        {[
          ["/one", "x.ts"],
          ["/two", "y.ts"],
        ].map(([cwd, path]) => (
          <FileTreeChanges
            key={cwd}
            paneId={cwd}
            cwd={cwd}
            git={{ cwd } as GitSubscription}
            viewMode="flat"
            selectedFile={null}
            onFileSelect={vi.fn()}
            gitStatus={changed(path)}
          />
        ))}
      </>,
    );

    // Right-click x.ts in one repo and dismiss its menu, then revert y.ts in
    // the other
    fireEvent.contextMenu(screen.getByTestId("change-item-x.ts"));
    fireEvent.contextMenu(screen.getByTestId("change-item-y.ts"));
    pick("Revert");

    await waitFor(() => {
      expect(git.revert).toHaveBeenCalledWith("/two", ["y.ts"]);
    });
    expect(git.revert).toHaveBeenCalledTimes(1);
  });

  it("asks to delete only in the Files tree whose menu was picked", async () => {
    files.readDirectory.mockImplementation(async (cwd: string) => [
      file(cwd === "/one" ? "x.ts" : "y.ts"),
    ]);
    render(
      <>
        <MenuHandler />
        {["/one", "/two"].map((cwd) => (
          <FileTreeNormal
            key={cwd}
            paneId={cwd}
            cwd={cwd}
            gitStatus={null}
            selectedFile={null}
            onFileSelect={vi.fn()}
          />
        ))}
      </>,
    );

    fireEvent.contextMenu(await screen.findByTestId("tree-item-x.ts"));
    fireEvent.contextMenu(await screen.findByTestId("tree-item-y.ts"));
    pick("Delete");

    expect(await screen.findByText(/delete "y\.ts"/)).toBeDefined();
    expect(screen.queryByText(/delete "x\.ts"/)).toBeNull();
  });
});
