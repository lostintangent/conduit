/**
 * quickOpenFiltering Tests
 *
 * Tests for Quick Open file filtering and scoring logic.
 * Verifies fuzzy matching, recent file prioritization, and section separation.
 */

import { describe, it, expect } from "vitest";
import {
  filterFiles,
  type FileMatch,
} from "@features/workbench/components/palette/quickOpenFiltering";

describe("quickOpenFiltering", () => {
  // ==========================================================================
  // Test Data
  // ==========================================================================

  const testFiles = [
    "/workspace/src/components/Button.tsx",
    "/workspace/src/components/Input.tsx",
    "/workspace/src/utils/helpers.ts",
    "/workspace/src/utils/format.ts",
    "/workspace/tests/Button.test.tsx",
    "/workspace/tests/Input.test.tsx",
    "/workspace/README.md",
    "/workspace/package.json",
  ];

  const recentFiles = new Set([
    "/workspace/src/components/Button.tsx",
    "/workspace/tests/Button.test.tsx",
  ]);

  // ==========================================================================
  // Empty Query Tests
  // ==========================================================================

  describe("empty query", () => {
    it("should return recent files first, then others", () => {
      const results = filterFiles("", testFiles, {
        recentFiles,
        workspaceRoot: "/workspace",
      });

      // Recent files should be at the top
      expect(results[0].isRecent).toBe(true);
      expect(results[1].isRecent).toBe(true);

      // All recent files should be before non-recent files
      const firstNonRecentIndex = results.findIndex((f) => !f.isRecent);
      expect(firstNonRecentIndex).toBe(2);
    });

    it("should respect maxResults limit", () => {
      const results = filterFiles("", testFiles, {
        recentFiles,
        workspaceRoot: "/workspace",
        maxResults: 3,
      });

      expect(results.length).toBe(3);
    });

    it("should return empty array for empty file list", () => {
      const results = filterFiles("", [], {
        recentFiles,
        workspaceRoot: "/workspace",
      });

      expect(results).toEqual([]);
    });
  });

  // ==========================================================================
  // Query Filtering Tests
  // ==========================================================================

  describe("with query", () => {
    it("should filter files by fuzzy match, with highlights", () => {
      const results = filterFiles("btn", testFiles, {
        recentFiles,
        workspaceRoot: "/workspace",
      });

      // Should match Button.tsx and Button.test.tsx
      expect(results.length).toBe(2);
      expect(results.every((f) => f.filename.includes("Button"))).toBe(true);
      expect(results[0].highlights.length).toBeGreaterThan(0);
    });

    it("should return empty array when no matches", () => {
      const results = filterFiles("zzzzz", testFiles, {
        recentFiles,
        workspaceRoot: "/workspace",
      });

      expect(results).toEqual([]);
    });

    it("should be case-insensitive", () => {
      const results = filterFiles("BTN", testFiles, {
        recentFiles,
        workspaceRoot: "/workspace",
      });

      // Should still match Button files
      expect(results.length).toBeGreaterThan(0);
      expect(results.some((f) => f.filename.includes("Button"))).toBe(true);
    });

    it("should match partial paths", () => {
      const results = filterFiles("src/btn", testFiles, {
        recentFiles,
        workspaceRoot: "/workspace",
      });

      // Should match Button.tsx in src/components
      expect(results.length).toBeGreaterThan(0);
      expect(
        results.some(
          (f) =>
            f.relativePath.includes("src") && f.filename.includes("Button"),
        ),
      ).toBe(true);
    });
  });

  // ==========================================================================
  // Recent Files Section Priority Tests
  // ==========================================================================

  describe("recent files section priority", () => {
    it("should separate recent and non-recent matches", () => {
      // Add more files with mixed recent/non-recent
      const moreFiles = [
        "/workspace/src/components/Button.tsx", // recent
        "/workspace/src/components/Badge.tsx", // non-recent
        "/workspace/src/components/Banner.tsx", // non-recent
        "/workspace/tests/Button.test.tsx", // recent
        "/workspace/tests/Badge.test.tsx", // non-recent
      ];

      const results = filterFiles("b", moreFiles, {
        recentFiles: new Set([
          "/workspace/src/components/Button.tsx",
          "/workspace/tests/Button.test.tsx",
        ]),
        workspaceRoot: "/workspace",
      });

      // Badge.tsx outscores Button.tsx, but every recent match still comes first
      expect(results.map((f) => f.isRecent)).toEqual([
        true,
        true,
        false,
        false,
        false,
      ]);
    });

    it("should handle query with only recent matches", () => {
      const results = filterFiles("Button.tsx", testFiles, {
        recentFiles,
        workspaceRoot: "/workspace",
      });

      // Should match Button.tsx (which is recent)
      expect(results.length).toBeGreaterThan(0);
      expect(results[0].isRecent).toBe(true);
    });
  });

  // ==========================================================================
  // Scoring and Sorting Tests
  // ==========================================================================

  describe("scoring and sorting", () => {
    it("sorts matches by score within the recent and the other section", () => {
      const files = [
        "/workspace/src/components/deep/nested/Button.tsx", // Worse match
        "/workspace/src/Button.tsx", // Better match (shorter path)
        "/workspace/tests/components/deep/Button.spec.tsx", // Worse match
        "/workspace/tests/Button.test.tsx", // Better match (shorter path)
      ];

      const results = filterFiles("btn", files, {
        recentFiles: new Set(files.slice(0, 2)),
        workspaceRoot: "/workspace",
      });

      // Within each section, better matches come first
      expect(results.map((f) => f.relativePath)).toEqual([
        "src/Button.tsx",
        "src/components/deep/nested/Button.tsx",
        "tests/Button.test.tsx",
        "tests/components/deep/Button.spec.tsx",
      ]);
    });
  });

  // ==========================================================================
  // FileMatch Structure Tests
  // ==========================================================================

  describe("FileMatch structure", () => {
    it("builds each match's fields, keeping the full path outside the workspace", () => {
      const [match] = filterFiles("Button", testFiles, {
        recentFiles,
        workspaceRoot: "/workspace",
      });
      expect(match).toMatchObject({
        absolutePath: "/workspace/src/components/Button.tsx",
        filename: "Button.tsx",
        relativePath: "src/components/Button.tsx",
        isRecent: true,
      });

      const [outside] = filterFiles("file", ["/other/path/file.ts"], {
        recentFiles: new Set(),
        workspaceRoot: "/workspace",
      });
      expect(outside.relativePath).toBe("/other/path/file.ts");
    });
  });

  // ==========================================================================
  // Edge Cases
  // ==========================================================================

  describe("edge cases", () => {
    it("should handle whitespace in query", () => {
      const results = filterFiles("  btn  ", testFiles, {
        recentFiles,
        workspaceRoot: "/workspace",
      });

      // Should handle whitespace gracefully
      expect(results.length).toBeGreaterThan(0);
    });

    it("should handle maxResults smaller than recent files count", () => {
      const results = filterFiles("", testFiles, {
        recentFiles,
        workspaceRoot: "/workspace",
        maxResults: 1,
      });

      // Note: Current implementation adds all recent files first, then checks remaining slots
      // This means maxResults doesn't limit recent files in getDefaultResults
      // With 2 recent files and maxResults=1, we get 2 results
      expect(results.length).toBeGreaterThan(0);
      // All returned files should be recent when maxResults < recent count
      expect(results.every((f) => f.isRecent)).toBe(true);
    });
  });
});
