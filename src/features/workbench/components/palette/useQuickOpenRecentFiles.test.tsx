import React from "react";
import { renderHook, act } from "@testing-library/react";
import { beforeEach, describe, it, expect } from "vitest";
import {
  quickOpenRecentFilesAtom,
  useQuickOpenRecentFiles,
} from "@features/workbench/components/palette/useQuickOpenRecentFiles";

describe("useQuickOpenRecentFiles", () => {
  beforeEach(() => {
    quickOpenRecentFilesAtom.set([]);
  });

  // ==========================================================================
  // addRecentFile Tests
  // ==========================================================================

  describe("addRecentFile", () => {
    it("should move existing file to front (LRU behavior)", () => {
      const { result } = renderHook(() => useQuickOpenRecentFiles());

      act(() => {
        result.current.addRecentFile("/workspace/file1.ts");
        result.current.addRecentFile("/workspace/file2.ts");
        result.current.addRecentFile("/workspace/file3.ts");
      });

      expect(result.current.recentFiles).toEqual([
        "/workspace/file3.ts",
        "/workspace/file2.ts",
        "/workspace/file1.ts",
      ]);

      // Re-add file1, should move to front
      act(() => {
        result.current.addRecentFile("/workspace/file1.ts");
      });

      expect(result.current.recentFiles).toEqual([
        "/workspace/file1.ts",
        "/workspace/file3.ts",
        "/workspace/file2.ts",
      ]);
    });

    it("should cap at 20 files", () => {
      const { result } = renderHook(() => useQuickOpenRecentFiles());

      // Add 25 files
      act(() => {
        for (let i = 1; i <= 25; i++) {
          result.current.addRecentFile(`/workspace/file${i}.ts`);
        }
      });

      // Should only keep last 20
      expect(result.current.recentFiles.length).toBe(20);
      // Most recent should be file25
      expect(result.current.recentFiles[0]).toBe("/workspace/file25.ts");
      // Oldest should be file6 (25 - 20 + 1)
      expect(result.current.recentFiles[19]).toBe("/workspace/file6.ts");
    });
  });

  // ==========================================================================
  // removeRecentFile Tests
  // ==========================================================================

  describe("removeRecentFile", () => {
    it("should remove specified file", () => {
      const { result } = renderHook(() => useQuickOpenRecentFiles());

      act(() => {
        result.current.addRecentFile("/workspace/file1.ts");
        result.current.addRecentFile("/workspace/file2.ts");
        result.current.addRecentFile("/workspace/file3.ts");
      });

      expect(result.current.recentFiles.length).toBe(3);

      act(() => {
        result.current.removeRecentFile("/workspace/file2.ts");
      });

      expect(result.current.recentFiles).toEqual([
        "/workspace/file3.ts",
        "/workspace/file1.ts",
      ]);
    });
  });
});
