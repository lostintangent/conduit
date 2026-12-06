/**
 * Tests for useBranches hook.
 *
 * Tests the shared hook for fetching and managing branch data.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { waitFor } from "@testing-library/react";
import { mockGitReads } from "../../../../../../tests/renderer/git";
import { renderHook } from "../../../../../../tests/renderer/queryRender";
import {
  useBranches,
  filterBranchesByQuery,
} from "@features/editor/components/FileTreePanel/hooks/useBranches";
import type { GitSubscription } from "@features/git/client/GitSubscription";
import type { GitBranch } from "@features/git/model";

// ============================================================================
// Test Data
// ============================================================================

const mockBranches: GitBranch[] = [
  {
    name: "main",
    isCurrent: true,
    isRemote: false,
    commit: "abc123",
    lastCommitDate: new Date("2025-01-15"),
  },
  {
    name: "develop",
    isCurrent: false,
    isRemote: false,
    commit: "def456",
    lastCommitDate: new Date("2025-01-16"),
  },
  {
    name: "feature/old",
    isCurrent: false,
    isRemote: false,
    commit: "ghi789",
    lastCommitDate: new Date("2025-01-10"),
  },
  {
    name: "origin/main",
    isCurrent: false,
    isRemote: true,
    commit: "abc123",
    lastCommitDate: new Date("2025-01-15"),
  },
];

// ============================================================================
// Mock Git API
// ============================================================================

function createMockGitAPI(): GitSubscription {
  return {
    cwd: "/project",
    whenReady: vi.fn().mockResolvedValue(undefined),
  } as unknown as GitSubscription;
}

// ============================================================================
// Tests
// ============================================================================

describe("useBranches", () => {
  let reads: ReturnType<typeof mockGitReads>;

  beforeEach(() => {
    vi.clearAllMocks();
    reads = mockGitReads();
    reads.getBranches.mockResolvedValue(mockBranches);
  });

  describe("filtering", () => {
    it("should include remote branches when requested", async () => {
      const mockGit = createMockGitAPI();

      const { result } = renderHook(() =>
        useBranches(mockGit, { enabled: true, includeRemote: true }),
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      const branchNames = result.current.branches.map((b) => b.name);
      expect(branchNames).toContain("origin/main");
    });
  });

  describe("sorting", () => {
    it("should sort by last commit date (most recent first)", async () => {
      const mockGit = createMockGitAPI();

      const { result } = renderHook(() =>
        useBranches(mockGit, {
          enabled: true,
          currentBranchFirst: false,
        }),
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      const localBranches = result.current.branches.filter((b) => !b.isRemote);
      // develop (Jan 16) should come before main (Jan 15) which should come before feature/old (Jan 10)
      expect(localBranches[0].name).toBe("develop");
      expect(localBranches[1].name).toBe("main");
      expect(localBranches[2].name).toBe("feature/old");
    });
  });
});

describe("filterBranchesByQuery", () => {
  it("should be case-insensitive", () => {
    const filtered = filterBranchesByQuery(mockBranches, "MAIN");
    expect(filtered.some((b) => b.name === "main")).toBe(true);
  });

  it("should exclude HEAD by default", () => {
    const branchesWithHead: GitBranch[] = [
      ...mockBranches,
      { name: "HEAD", isCurrent: false, isRemote: false, commit: "xyz" },
    ];
    const filtered = filterBranchesByQuery(branchesWithHead, "");
    expect(filtered.some((b) => b.name === "HEAD")).toBe(false);
  });

  it("should respect limit", () => {
    const filtered = filterBranchesByQuery(mockBranches, "", { limit: 2 });
    expect(filtered.length).toBe(2);
  });
});
