/**
 * useExpandedPaths Hook Tests
 *
 * Tests the hook that manages expanded directory state in file trees.
 * Key features tested:
 * - Basic expand/collapse functionality
 * - Case-insensitive path handling on macOS
 * - expandToFile functionality
 */

import { describe, it, expect } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useExpandedPaths } from "@features/editor/components/hooks/useExpandedPaths";

describe("useExpandedPaths", () => {
  // ==========================================================================
  // Basic Functionality
  // ==========================================================================

  describe("basic functionality", () => {
    it("should reset to custom paths", () => {
      const { result } = renderHook(() =>
        useExpandedPaths({ initialPaths: ["/project"] }),
      );

      act(() => {
        result.current.reset(["/other", "/another"]);
      });
      expect(result.current.expandedPaths.size).toBe(2);
      expect(result.current.isExpanded("/other")).toBe(true);
      expect(result.current.isExpanded("/another")).toBe(true);
    });
  });

  // ==========================================================================
  // Case Sensitivity (macOS)
  // ==========================================================================

  describe("case sensitivity on macOS", () => {
    // These tests verify that paths are compared case-insensitively
    // which is important for macOS where the filesystem is case-insensitive

    it("should treat paths with different casing as equal in isExpanded", () => {
      const { result } = renderHook(() =>
        useExpandedPaths({ initialPaths: ["/Project/Src"] }),
      );

      expect(result.current.isExpanded("/project/src")).toBe(true);
      expect(result.current.isExpanded("/PROJECT/SRC")).toBe(true);
      expect(result.current.isExpanded("/Project/Src")).toBe(true);
      expect(result.current.isExpanded("/project/other")).toBe(false);
    });

    it("should toggle correctly with different casing", () => {
      const { result } = renderHook(() => useExpandedPaths());

      act(() => {
        result.current.toggle("/Project/Src");
      });
      expect(result.current.isExpanded("/project/src")).toBe(true);

      // Toggle off with different casing
      act(() => {
        result.current.toggle("/PROJECT/SRC");
      });
      expect(result.current.isExpanded("/Project/Src")).toBe(false);
    });
  });

  // ==========================================================================
  // expandToFile
  // ==========================================================================

  describe("expandToFile", () => {
    it("should expand all parent directories to reveal a file", () => {
      const { result } = renderHook(() => useExpandedPaths());

      act(() => {
        result.current.expandToFile(
          "/project/src/utils/helpers/file.ts",
          "/project",
        );
      });

      expect(result.current.isExpanded("/project/src")).toBe(true);
      expect(result.current.isExpanded("/project/src/utils")).toBe(true);
      expect(result.current.isExpanded("/project/src/utils/helpers")).toBe(
        true,
      );
      // The file itself should NOT be expanded (it's a file, not a directory)
      expect(
        result.current.isExpanded("/project/src/utils/helpers/file.ts"),
      ).toBe(false);
    });

    it("should not expand paths above rootPath", () => {
      const { result } = renderHook(() => useExpandedPaths());

      act(() => {
        result.current.expandToFile("/project/src/file.ts", "/project/src");
      });

      // Should NOT expand /project (above root)
      expect(result.current.isExpanded("/project")).toBe(false);
      // The root itself should NOT be in parents
      expect(result.current.isExpanded("/project/src")).toBe(false);
    });

    it("should handle case sensitivity in expandToFile", () => {
      const { result } = renderHook(() => useExpandedPaths());

      act(() => {
        result.current.expandToFile("/Project/Src/Utils/file.ts", "/Project");
      });

      // Check with different casing
      expect(result.current.isExpanded("/project/src")).toBe(true);
      expect(result.current.isExpanded("/PROJECT/SRC/UTILS")).toBe(true);
    });

    it("should not re-add already expanded paths", () => {
      const { result } = renderHook(() =>
        useExpandedPaths({ initialPaths: ["/project/src"] }),
      );

      const initialSize = result.current.expandedPaths.size;

      act(() => {
        result.current.expandToFile("/project/src/file.ts", "/project");
      });

      // Should not have increased size since /project/src was already expanded
      expect(result.current.expandedPaths.size).toBe(initialSize);
    });
  });
});
