/**
 * Tests for the CommitSummary component.
 *
 * These tests verify the compact commit display component that
 * shows subject and author on a single line.
 */

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { TooltipProvider } from "@/ui/tooltip";
import { CommitSummary } from "@features/editor/components/CommitGraph/commit/CommitSummary";
import type { HistoryCommit } from "@features/editor/components/CommitGraph/types";
import type { TrackedBranchInfo } from "@features/git/model";
import { trackedBranch } from "../fixtures";

// =============================================================================
// Test Helpers
// =============================================================================

function TestWrapper({ children }: { children: React.ReactNode }) {
  return <TooltipProvider>{children}</TooltipProvider>;
}

function renderWithProvider(ui: React.ReactElement) {
  return render(ui, { wrapper: TestWrapper });
}

function createCommit(overrides: Partial<HistoryCommit> = {}): HistoryCommit {
  return {
    id: "abc123def456abc123def456abc123def456abc1",
    shortId: "abc123d",
    subject: "Fix authentication bug in login flow",
    message: "Fix authentication bug in login flow",
    author: "John Doe",
    authorEmail: "john@example.com",
    timestamp: Date.now() / 1000 - 3600, // 1 hour ago
    parentIds: ["parent123"],
    ...overrides,
  };
}

// =============================================================================
// Tests
// =============================================================================

describe("CommitSummary", () => {
  describe("Basic Rendering", () => {
    it("should display the author", () => {
      const commit = createCommit({
        author: "Jane Smith",
      });
      renderWithProvider(<CommitSummary commit={commit} />);

      expect(screen.getByTestId("commit-meta-author").textContent).toBe(
        "Jane Smith",
      );
    });
  });

  describe("View All Button", () => {
    it("should not show view all button when onViewAll is not provided", () => {
      const commit = createCommit();
      renderWithProvider(<CommitSummary commit={commit} />);

      expect(screen.queryByTestId("view-all-button")).toBeNull();
    });
  });

  describe("Tracked Branch Badges", () => {
    const headCommitId = "abc123def456abc123def456abc123def456abc1";

    it("should show upstream badge as icon-only when on same commit as current", () => {
      const commit = createCommit({ id: headCommitId });
      const trackedBranches: TrackedBranchInfo = {
        current: trackedBranch("current", "feature-branch", headCommitId),
        upstream: trackedBranch(
          "upstream",
          "origin/feature-branch",
          headCommitId,
        ),
        base: null,
      };

      renderWithProvider(
        <CommitSummary
          commit={commit}
          isHead
          trackedBranches={trackedBranches}
        />,
      );

      // Current badge should show full text
      const headBadge = screen.getByTestId("ref-badge-head");
      expect(headBadge.textContent).toContain("feature-branch");
      expect(headBadge.dataset.iconOnly).toBeUndefined();

      // Upstream badge should be icon-only
      const remoteBadge = screen.getByTestId("ref-badge-remote");
      expect(remoteBadge.dataset.iconOnly).toBe("true");
    });

    it("should show badges on different commits based on commitId", () => {
      const upstreamCommitId = "upstream123456789012345678901234567890";
      const commit = createCommit({ id: upstreamCommitId });

      // This is NOT the HEAD commit, so current badge won't show
      // But upstream points here, so upstream badge should show
      const trackedBranches: TrackedBranchInfo = {
        // Different from this commit
        current: trackedBranch("current", "feature-branch", headCommitId),
        // Same as this commit
        upstream: trackedBranch(
          "upstream",
          "origin/feature-branch",
          upstreamCommitId,
        ),
        base: null,
      };

      renderWithProvider(
        <CommitSummary
          commit={commit}
          isHead={false}
          trackedBranches={trackedBranches}
        />,
      );

      // No current badge (not HEAD)
      expect(screen.queryByTestId("ref-badge-head")).toBeNull();

      // Upstream badge should show with full text (it's the first badge)
      const remoteBadge = screen.getByTestId("ref-badge-remote");
      expect(remoteBadge).toBeTruthy();
      expect(remoteBadge.dataset.iconOnly).toBeUndefined();
    });
  });
});
