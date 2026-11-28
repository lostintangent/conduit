import { beforeEach, describe, expect, it, vi } from "vitest";

const settings = { homeDirectory: "/Users/tester", dotfilesRepo: "" };
vi.mock("@features/settings/client/queries", () => ({
  getSettings: () => settings,
}));

import {
  type FileTreeMenuEntry,
  type FileTreeMenuTarget,
  fileTreeMenu,
} from "./fileTreeMenu";

const writeClipboard = vi.fn<(text: string) => void>();
const beginCreate = vi.fn<FileTreeMenuTarget["beginCreate"]>();

const tree = (changes?: FileTreeMenuTarget["changes"]): FileTreeMenuTarget => ({
  cwd: "/a/proj",
  beginCreate,
  rename: vi.fn(),
  delete: vi.fn(),
  changes,
});
const changes = (staged: boolean) => ({
  staged,
  stage: vi.fn(),
  unstage: vi.fn(),
  revert: vi.fn(),
});

const titles = (entry: FileTreeMenuEntry | null, target = tree()) =>
  fileTreeMenu(entry, target).map((action) => action.title);
const pick = (
  title: string,
  entry: FileTreeMenuEntry | null,
  target = tree(),
) =>
  fileTreeMenu(entry, target)
    .find((action) => action.title === title)!
    .run();

describe("fileTreeMenu", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    settings.dotfilesRepo = "";
    Object.assign(window, { conduit: { workbench: { writeClipboard } } });
  });

  it("creates and reveals in the tree's folder from its empty space", () => {
    expect(titles(null)).toEqual([
      "New File",
      "New Folder",
      "Reveal in Finder",
    ]);

    pick("New Folder", null);
    expect(beginCreate).toHaveBeenCalledWith("/a/proj", "folder");
  });

  it("creates beside a file, and inside a folder", () => {
    pick("New File", { path: "/a/proj/src/x.ts", isFile: true });
    pick("New File", { path: "/a/proj/lib", isFile: false });

    expect(beginCreate.mock.calls).toEqual([
      ["/a/proj/src", "file"],
      ["/a/proj/lib", "file"],
    ]);
  });

  it.each([
    ["/a/proj/src/x.ts", "src/x.ts"],
    ["/a/proj-2/x.ts", "/a/proj-2/x.ts"],
  ])("copies %s relative to the tree's folder", (path, copied) => {
    pick("Copy Relative Path", { path, isFile: true });
    expect(writeClipboard).toHaveBeenCalledWith(copied);
  });

  it("offers a staged change only Unstage, not Rename, Delete or Revert", () => {
    const entry = { path: "/a/proj/x.ts", isFile: true };

    expect(titles(entry, tree(changes(true)))).toEqual([
      "New File",
      "New Folder",
      "Copy Path",
      "Copy Relative Path",
      "Reveal in Finder",
      "Unstage",
    ]);
    expect(titles(entry, tree(changes(false)))).toEqual([
      "New File",
      "New Folder",
      "Rename",
      "Delete",
      "Copy Path",
      "Copy Relative Path",
      "Reveal in Finder",
      "Stage",
      "Revert",
    ]);
  });

  it("offers Add to Dotfiles for a file in home, once there's a repo", () => {
    const file = { path: "/Users/tester/.zshrc", isFile: true };
    const has = (entry: FileTreeMenuEntry, target = tree()) =>
      titles(entry, target).includes("Add to Dotfiles");

    expect(has(file)).toBe(false);

    settings.dotfilesRepo = "/Users/tester/dotfiles";
    expect(has(file)).toBe(true);
    expect(has({ ...file, isSymlink: true })).toBe(false);
    expect(has({ path: "/Users/tester/.config", isFile: false })).toBe(false);
    expect(has({ path: "/Users/testers/.zshrc", isFile: true })).toBe(false);
    expect(has(file, tree(changes(false)))).toBe(false);
  });
});
