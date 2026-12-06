import { describe, it, expect } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useExpandedFiles } from "./useExpandedFiles";

// ============================================================================
// Tests
// ============================================================================

describe("useExpandedFiles", () => {
  // ===========================================================================
  // Initial State
  // ===========================================================================

  describe("initial state", () => {
    it("should auto-expand all files by default", () => {
      const files = ["file1.ts", "file2.ts", "file3.ts"];
      const { result } = renderHook(() => useExpandedFiles(files));

      expect(result.current.expandedFiles.has("file1.ts")).toBe(true);
      expect(result.current.expandedFiles.has("file2.ts")).toBe(true);
      expect(result.current.expandedFiles.has("file3.ts")).toBe(true);
    });
  });

  // ===========================================================================
  // Toggle File
  // ===========================================================================

  describe("toggleFile", () => {
    it("should collapse an expanded file", () => {
      const files = ["file1.ts", "file2.ts"];
      const { result } = renderHook(() => useExpandedFiles(files));

      act(() => {
        result.current.toggleFile("file1.ts");
      });

      expect(result.current.expandedFiles.has("file1.ts")).toBe(false);
      expect(result.current.expandedFiles.has("file2.ts")).toBe(true);
    });

    it("should expand a collapsed file", () => {
      const files = ["file1.ts"];
      const { result } = renderHook(() => useExpandedFiles(files, false));

      act(() => {
        result.current.toggleFile("file1.ts");
      });

      expect(result.current.expandedFiles.has("file1.ts")).toBe(true);
    });
  });

  // ===========================================================================
  // Expand File
  // ===========================================================================

  describe("expandFile", () => {
    it("should expand a collapsed file", () => {
      const files = ["file1.ts", "file2.ts"];
      const { result } = renderHook(() => useExpandedFiles(files, false));

      act(() => {
        result.current.expandFile("file1.ts");
      });

      expect(result.current.expandedFiles.has("file1.ts")).toBe(true);
      expect(result.current.expandedFiles.has("file2.ts")).toBe(false);
    });
  });
});
