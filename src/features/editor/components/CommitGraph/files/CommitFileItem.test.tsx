/**
 * Tests for the CommitFileItem component.
 *
 * These tests verify the display and interaction of individual
 * file items in the commit file list.
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { CommitFileItem } from "@features/editor/components/CommitGraph/files/CommitFileItem";
import type { CommitFile } from "@features/editor/components/CommitGraph/types";

// =============================================================================
// Test Data
// =============================================================================

function createFile(overrides: Partial<CommitFile> = {}): CommitFile {
  return {
    path: "src/components/Button.tsx",
    status: "modified",
    additions: 10,
    deletions: 5,
    isBinary: false,
    ...overrides,
  };
}

// =============================================================================
// Tests
// =============================================================================

describe("CommitFileItem", () => {
  describe("rendering", () => {
    it("should render the file name and folder path", () => {
      render(<CommitFileItem file={createFile()} />);
      expect(screen.getByText("Button.tsx")).toBeTruthy();
      expect(screen.getByText("src/components")).toBeTruthy();
    });

    it("should render file at root without folder path", () => {
      render(<CommitFileItem file={createFile({ path: "README.md" })} />);
      expect(screen.getByText("README.md")).toBeTruthy();
      // No folder path should be rendered
      expect(screen.queryByText("src")).toBeNull();
    });
  });

  describe("line statistics", () => {
    // DiffStatsDisplay is used for stats - verify by content
    it("should display additions and deletions", () => {
      render(
        <CommitFileItem file={createFile({ additions: 12, deletions: 3 })} />,
      );
      expect(screen.getByText("+12")).toBeTruthy();
      expect(screen.getByText("-3")).toBeTruthy();
    });

    it("should not display stats when zero values", () => {
      render(
        <CommitFileItem file={createFile({ additions: 0, deletions: 0 })} />,
      );
      // No stats rendered when both are 0
      expect(screen.queryByText(/^\+\d/)).toBeNull();
      expect(screen.queryByText(/^-\d/)).toBeNull();
    });
  });

  describe("renamed files", () => {
    it("should show rename in tooltip", () => {
      const file = createFile({
        path: "src/new-name.ts",
        originalPath: "src/old-name.ts",
        status: "renamed",
      });
      render(<CommitFileItem file={file} />);
      const item = screen.getByTestId("commit-file-item-new-name.ts");
      expect(item.getAttribute("title")).toBe(
        "src/old-name.ts → src/new-name.ts",
      );
    });
  });

  describe("keyboard handling", () => {
    it("should call onClick on Enter key", () => {
      const onClick = vi.fn();
      const file = createFile();
      render(<CommitFileItem file={file} onClick={onClick} />);

      fireEvent.keyDown(screen.getByTestId("commit-file-item-Button.tsx"), {
        key: "Enter",
      });

      expect(onClick).toHaveBeenCalledWith(file);
    });

    it("should call onClick on Space key", () => {
      const onClick = vi.fn();
      const file = createFile();
      render(<CommitFileItem file={file} onClick={onClick} />);

      fireEvent.keyDown(screen.getByTestId("commit-file-item-Button.tsx"), {
        key: " ",
      });

      expect(onClick).toHaveBeenCalledWith(file);
    });
  });

  describe("different statuses", () => {
    // Uses shared GitBadge component
    it("should render added file", () => {
      render(<CommitFileItem file={createFile({ status: "added" })} />);
      const badge = screen.getByTestId("git-badge");
      expect(badge.getAttribute("data-status")).toBe("added");
    });
  });
});
