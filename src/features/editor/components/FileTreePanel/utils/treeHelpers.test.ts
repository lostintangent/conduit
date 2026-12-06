import { describe, it, expect } from "vitest";
import type { GitFileStatus } from "@features/git/model";
import {
  buildFolderTree,
  buildVisualOrderFromTree,
  expandFoldersToFiles,
  buildFlatVisualOrder,
} from "./treeHelpers";

/** Suffix for unstaged entries in partially staged files */
const UNSTAGED_KEY_SUFFIX = "\0unstaged";

/**
 * Helper to create a mock GitFileStatus object for testing.
 */
function mockStatus(
  path: string,
  status: "modified" | "added" | "deleted" | "untracked" = "modified",
  staged = false,
): GitFileStatus {
  return { path, status, staged };
}

// ============================================================================
// buildFolderTree
// ============================================================================

describe("buildFolderTree", () => {
  it("should create correct folder hierarchy for nested files, keeping their status", () => {
    const files: Array<[string, GitFileStatus]> = [
      ["src/index.ts", mockStatus("src/index.ts", "modified")],
      ["src/utils/helpers.ts", mockStatus("src/utils/helpers.ts", "added")],
    ];

    const tree = buildFolderTree(files);

    // Should have 'src' folder at root
    expect(tree.has("src")).toBe(true);

    const srcFolder = tree.get("src")!;
    expect(srcFolder.name).toBe("src");
    expect(srcFolder.path).toBe("src");
    expect(srcFolder.files).toHaveLength(1);
    expect(srcFolder.files[0].name).toBe("index.ts");
    expect(srcFolder.files[0].status.status).toBe("modified");

    // Should have 'utils' subfolder
    expect(srcFolder.folders.has("utils")).toBe(true);
    const utilsFolder = srcFolder.folders.get("utils")!;
    expect(utilsFolder.files).toHaveLength(1);
    expect(utilsFolder.files[0].name).toBe("helpers.ts");
    expect(utilsFolder.files[0].status.status).toBe("added");
  });

  it("should handle root-level files", () => {
    const files: Array<[string, GitFileStatus]> = [
      ["README.md", mockStatus("README.md", "modified")],
      ["package.json", mockStatus("package.json", "modified")],
    ];

    const tree = buildFolderTree(files);

    // Root-level files go into a virtual "" folder
    expect(tree.has("")).toBe(true);
    const rootFolder = tree.get("")!;
    expect(rootFolder.files).toHaveLength(2);
    expect(rootFolder.files.map((f) => f.name).sort()).toEqual([
      "README.md",
      "package.json",
    ]);
  });

  it("should store separate mapKey and path for partially staged files", () => {
    // For partially staged files, mapKey includes a suffix but path is the actual file path
    const stagedMapKey = "src/index.ts";
    const unstagedMapKey = `src/index.ts${UNSTAGED_KEY_SUFFIX}`;

    const files: Array<[string, GitFileStatus]> = [
      [stagedMapKey, mockStatus("src/index.ts", "modified", true)],
      [unstagedMapKey, mockStatus("src/index.ts", "modified", false)],
    ];

    const tree = buildFolderTree(files);
    const srcFolder = tree.get("src")!;

    // Should have two file entries for the same path
    expect(srcFolder.files).toHaveLength(2);

    const stagedFile = srcFolder.files.find((f) => f.mapKey === stagedMapKey);
    const unstagedFile = srcFolder.files.find(
      (f) => f.mapKey === unstagedMapKey,
    );

    // Both should have the same actual path
    expect(stagedFile?.path).toBe("src/index.ts");
    expect(unstagedFile?.path).toBe("src/index.ts");

    // But different mapKeys
    expect(stagedFile?.mapKey).toBe(stagedMapKey);
    expect(unstagedFile?.mapKey).toBe(unstagedMapKey);
  });
});

// ============================================================================
// buildVisualOrderFromTree
// ============================================================================

describe("buildVisualOrderFromTree", () => {
  it("should return correct order for expanded folders", () => {
    const files: Array<[string, GitFileStatus]> = [
      ["src/index.ts", mockStatus("src/index.ts", "modified")],
      ["src/utils.ts", mockStatus("src/utils.ts", "modified")],
    ];

    const tree = buildFolderTree(files);
    const expandedFolders = new Set(["src"]);

    const order = buildVisualOrderFromTree(tree, expandedFolders);

    expect(order).toEqual([
      { path: "src", type: "folder" },
      { path: "src/index.ts", type: "file" },
      { path: "src/utils.ts", type: "file" },
    ]);
  });

  it("should exclude children of collapsed folders", () => {
    const files: Array<[string, GitFileStatus]> = [
      ["src/index.ts", mockStatus("src/index.ts", "modified")],
      ["src/utils.ts", mockStatus("src/utils.ts", "modified")],
    ];

    const tree = buildFolderTree(files);
    const expandedFolders = new Set<string>(); // Nothing expanded

    const order = buildVisualOrderFromTree(tree, expandedFolders);

    // Should only include folder, not its children
    expect(order).toEqual([{ path: "src", type: "folder" }]);
  });

  it("should order folders alphabetically", () => {
    const files: Array<[string, GitFileStatus]> = [
      ["zebra/file.ts", mockStatus("zebra/file.ts", "modified")],
      ["alpha/file.ts", mockStatus("alpha/file.ts", "modified")],
      ["mike/file.ts", mockStatus("mike/file.ts", "modified")],
    ];

    const tree = buildFolderTree(files);
    const expandedFolders = new Set<string>();

    const order = buildVisualOrderFromTree(tree, expandedFolders);

    expect(order.map((item) => item.path)).toEqual(["alpha", "mike", "zebra"]);
  });

  it("should order files alphabetically within folders", () => {
    const files: Array<[string, GitFileStatus]> = [
      ["src/z-file.ts", mockStatus("src/z-file.ts", "modified")],
      ["src/a-file.ts", mockStatus("src/a-file.ts", "modified")],
      ["src/m-file.ts", mockStatus("src/m-file.ts", "modified")],
    ];

    const tree = buildFolderTree(files);
    const expandedFolders = new Set(["src"]);

    const order = buildVisualOrderFromTree(tree, expandedFolders);

    expect(order).toEqual([
      { path: "src", type: "folder" },
      { path: "src/a-file.ts", type: "file" },
      { path: "src/m-file.ts", type: "file" },
      { path: "src/z-file.ts", type: "file" },
    ]);
  });

  it("should place root-level files after folders", () => {
    const files: Array<[string, GitFileStatus]> = [
      ["README.md", mockStatus("README.md", "modified")],
      ["src/index.ts", mockStatus("src/index.ts", "modified")],
    ];

    const tree = buildFolderTree(files);
    const expandedFolders = new Set<string>();

    const order = buildVisualOrderFromTree(tree, expandedFolders);

    expect(order).toEqual([
      { path: "src", type: "folder" },
      { path: "README.md", type: "file" },
    ]);
  });

  it("should handle nested expanded folders correctly", () => {
    const files: Array<[string, GitFileStatus]> = [
      [
        "src/components/Button.tsx",
        mockStatus("src/components/Button.tsx", "modified"),
      ],
      ["src/index.ts", mockStatus("src/index.ts", "modified")],
    ];

    const tree = buildFolderTree(files);
    const expandedFolders = new Set(["src", "src/components"]);

    const order = buildVisualOrderFromTree(tree, expandedFolders);

    expect(order).toEqual([
      { path: "src", type: "folder" },
      { path: "src/components", type: "folder" },
      { path: "src/components/Button.tsx", type: "file" },
      { path: "src/index.ts", type: "file" },
    ]);
  });

  it("should not show nested folder children if parent is collapsed", () => {
    const files: Array<[string, GitFileStatus]> = [
      [
        "src/components/Button.tsx",
        mockStatus("src/components/Button.tsx", "modified"),
      ],
    ];

    const tree = buildFolderTree(files);
    // Only nested folder expanded, but parent is collapsed
    const expandedFolders = new Set(["src/components"]);

    const order = buildVisualOrderFromTree(tree, expandedFolders);

    // Parent collapsed, so we only see the parent folder
    expect(order).toEqual([{ path: "src", type: "folder" }]);
  });

  it("should use mapKey (with suffix) for partially staged files in visual order", () => {
    // For partially staged files, mapKey has a suffix but path is the actual file path
    const stagedMapKey = "src/index.ts";
    const unstagedMapKey = `src/index.ts${UNSTAGED_KEY_SUFFIX}`;

    const files: Array<[string, GitFileStatus]> = [
      [stagedMapKey, mockStatus("src/index.ts", "modified", true)],
      [unstagedMapKey, mockStatus("src/index.ts", "modified", false)],
    ];

    const tree = buildFolderTree(files);
    const expandedFolders = new Set(["src"]);

    const order = buildVisualOrderFromTree(tree, expandedFolders);

    // Should have folder + 2 file entries
    expect(order).toHaveLength(3);
    expect(order[0]).toEqual({ path: "src", type: "folder" });

    // The files should use mapKey as their path (for multi-select tracking)
    const filePaths = order
      .filter((item) => item.type === "file")
      .map((item) => item.path);
    expect(filePaths).toContain(stagedMapKey);
    expect(filePaths).toContain(unstagedMapKey);
  });
});

// ============================================================================
// expandFoldersToFiles
// ============================================================================

describe("expandFoldersToFiles", () => {
  const allFilePaths = [
    "src/index.ts",
    "src/utils.ts",
    "src/components/Button.tsx",
    "src/components/Input.tsx",
    "README.md",
  ];

  it("should expand parent folder to include nested files", () => {
    const selected = new Set(["src"]);

    const result = expandFoldersToFiles(selected, allFilePaths);

    expect(result.sort()).toEqual([
      "src/components/Button.tsx",
      "src/components/Input.tsx",
      "src/index.ts",
      "src/utils.ts",
    ]);
  });

  it("should handle mixed file and folder selections", () => {
    const selected = new Set(["src/components", "README.md"]);

    const result = expandFoldersToFiles(selected, allFilePaths);

    expect(result.sort()).toEqual([
      "README.md",
      "src/components/Button.tsx",
      "src/components/Input.tsx",
    ]);
  });

  it("should deduplicate when folder and contained file both selected", () => {
    const selected = new Set(["src/components", "src/components/Button.tsx"]);

    const result = expandFoldersToFiles(selected, allFilePaths);

    // Should not have duplicates
    expect(result.sort()).toEqual([
      "src/components/Button.tsx",
      "src/components/Input.tsx",
    ]);
  });
});

// ============================================================================
// buildFlatVisualOrder
// ============================================================================

describe("buildFlatVisualOrder", () => {
  it("should combine staged and unstaged files, keeping their order", () => {
    const stagedFiles: Array<[string, GitFileStatus]> = [
      ["staged2.ts", mockStatus("staged2.ts", "modified", true)],
      ["staged1.ts", mockStatus("staged1.ts", "added", true)],
    ];
    const unstagedFiles: Array<[string, GitFileStatus]> = [
      ["unstaged1.ts", mockStatus("unstaged1.ts", "modified")],
      ["unstaged2.ts", mockStatus("unstaged2.ts", "deleted")],
    ];

    const result = buildFlatVisualOrder(stagedFiles, unstagedFiles);

    expect(result).toEqual([
      { path: "staged2.ts", type: "file" },
      { path: "staged1.ts", type: "file" },
      { path: "unstaged1.ts", type: "file" },
      { path: "unstaged2.ts", type: "file" },
    ]);
  });
});
