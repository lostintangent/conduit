import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  selectNextAvailableFile,
  relativePathToFileNode,
} from "./fileSelectionHelpers";
import { mockGitReads } from "../../../../../tests/renderer/git";

describe("fileSelectionHelpers", () => {
  describe("relativePathToFileNode", () => {
    it("should convert relative path to FileNode with trailing slash in cwd", () => {
      const result = relativePathToFileNode("src/index.ts", "/project/");

      expect(result).toEqual({
        path: "/project/src/index.ts",
        name: "index.ts",
        type: "file",
      });
    });

    it("should convert relative path to FileNode without trailing slash in cwd", () => {
      const result = relativePathToFileNode("src/index.ts", "/project");

      expect(result).toEqual({
        path: "/project/src/index.ts",
        name: "index.ts",
        type: "file",
      });
    });
  });

  describe("selectNextAvailableFile", () => {
    let reads: ReturnType<typeof mockGitReads>;

    beforeEach(() => {
      vi.clearAllMocks();
      reads = mockGitReads();
    });

    it("should return dirty file when available", async () => {
      reads.getMostRecentDirtyFile.mockResolvedValue("src/dirty.ts");

      const result = await selectNextAvailableFile("/project");

      expect(result).toEqual({
        file: {
          path: "/project/src/dirty.ts",
          name: "dirty.ts",
          type: "file",
        },
        relativePath: "src/dirty.ts",
      });
      expect(reads.getMostRecentDirtyFile).toHaveBeenCalledWith("/project");
      expect(reads.getMostRecentCommittedFile).not.toHaveBeenCalled();
    });

    it("should fall back to committed file when no dirty files and fallbackToCommitted is true", async () => {
      reads.getMostRecentDirtyFile.mockResolvedValue(null);
      reads.getMostRecentCommittedFile.mockResolvedValue("src/committed.ts");

      const result = await selectNextAvailableFile("/project", {
        fallbackToCommitted: true,
      });

      expect(result).toEqual({
        file: {
          path: "/project/src/committed.ts",
          name: "committed.ts",
          type: "file",
        },
        relativePath: "src/committed.ts",
      });
      expect(reads.getMostRecentDirtyFile).toHaveBeenCalledWith("/project");
      expect(reads.getMostRecentCommittedFile).toHaveBeenCalledWith(
        "/project",
        10,
      );
    });

    it("should not fall back to committed file when fallbackToCommitted is false", async () => {
      reads.getMostRecentDirtyFile.mockResolvedValue(null);
      reads.getMostRecentCommittedFile.mockResolvedValue("src/committed.ts");

      const result = await selectNextAvailableFile("/project", {
        fallbackToCommitted: false,
      });

      expect(result).toEqual({
        file: null,
        relativePath: null,
      });
      expect(reads.getMostRecentDirtyFile).toHaveBeenCalledWith("/project");
      expect(reads.getMostRecentCommittedFile).not.toHaveBeenCalled();
    });

    it("should return null when no files available", async () => {
      reads.getMostRecentDirtyFile.mockResolvedValue(null);
      reads.getMostRecentCommittedFile.mockResolvedValue(null);

      const result = await selectNextAvailableFile("/project");

      expect(result).toEqual({
        file: null,
        relativePath: null,
      });
    });
  });
});
