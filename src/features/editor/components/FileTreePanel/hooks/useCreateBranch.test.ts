/**
 * Tests for useCreateBranch hook.
 *
 * Tests the hook for creating new branches with state management,
 * keyboard handling, and API integration.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { act } from "@testing-library/react";
import { mockGitWrites } from "../../../../../../tests/renderer/git";
import { renderHook } from "../../../../../../tests/renderer/queryRender";
import { useCreateBranch } from "@features/editor/components/FileTreePanel/hooks/useCreateBranch";
import type { GitSubscription } from "@features/git/client/GitSubscription";

// ============================================================================
// Mock Git API
// ============================================================================

const CWD = "/repo";

function createMockGitAPI(): GitSubscription {
  return { cwd: CWD } as GitSubscription;
}

// ============================================================================
// Tests
// ============================================================================

describe("useCreateBranch", () => {
  let writes: ReturnType<typeof mockGitWrites>;

  beforeEach(() => {
    vi.clearAllMocks();
    writes = mockGitWrites();
  });

  describe("submit", () => {
    it("should call createBranch with trimmed name, then reset", async () => {
      const mockGit = createMockGitAPI();
      const onBranchCreated = vi.fn();

      const { result } = renderHook(() =>
        useCreateBranch(mockGit, { isOpen: true, onBranchCreated }),
      );

      act(() => {
        result.current.startCreating();
        result.current.setBranchName("  feature/new-branch  ");
      });

      await act(async () => {
        await result.current.submit();
      });

      expect(writes.createBranch).toHaveBeenCalledWith(
        CWD,
        "feature/new-branch",
      );
      expect(onBranchCreated).toHaveBeenCalledWith("feature/new-branch");
      expect(result.current.isCreating).toBe(false);
      expect(result.current.branchName).toBe("");
    });

    it("should not submit empty branch name", async () => {
      const mockGit = createMockGitAPI();
      const onBranchCreated = vi.fn();

      const { result } = renderHook(() =>
        useCreateBranch(mockGit, { isOpen: true, onBranchCreated }),
      );

      act(() => {
        result.current.startCreating();
        result.current.setBranchName("   ");
      });

      await act(async () => {
        await result.current.submit();
      });

      expect(writes.createBranch).not.toHaveBeenCalled();
      expect(onBranchCreated).not.toHaveBeenCalled();
    });

    it("should set error on failure, until creating starts again", async () => {
      const mockGit = createMockGitAPI();
      writes.createBranch.mockRejectedValue(new Error("Branch already exists"));

      const { result } = renderHook(() =>
        useCreateBranch(mockGit, { isOpen: true }),
      );

      act(() => {
        result.current.startCreating();
        result.current.setBranchName("existing-branch");
      });

      await act(async () => {
        await result.current.submit();
      });

      expect(result.current.error).toBe("Branch already exists");
      expect(result.current.isCreating).toBe(true); // Should stay in create mode

      act(() => {
        result.current.startCreating();
      });

      expect(result.current.error).toBeNull();
    });
  });

  describe("isOpen effect", () => {
    it("should reset state when isOpen becomes false", () => {
      const mockGit = createMockGitAPI();

      const { result, rerender } = renderHook(
        ({ isOpen }) => useCreateBranch(mockGit, { isOpen }),
        { initialProps: { isOpen: true } },
      );

      act(() => {
        result.current.startCreating();
        result.current.setBranchName("my-branch");
      });

      expect(result.current.isCreating).toBe(true);
      expect(result.current.branchName).toBe("my-branch");

      // Close the dropdown
      rerender({ isOpen: false });

      expect(result.current.isCreating).toBe(false);
      expect(result.current.branchName).toBe("");
      expect(result.current.error).toBeNull();
    });
  });

  describe("handleKeyDown", () => {
    it("should call submit on Enter", async () => {
      const mockGit = createMockGitAPI();
      const onBranchCreated = vi.fn();

      const { result } = renderHook(() =>
        useCreateBranch(mockGit, { isOpen: true, onBranchCreated }),
      );

      act(() => {
        result.current.startCreating();
        result.current.setBranchName("new-branch");
      });

      const mockEvent = {
        key: "Enter",
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
      } as unknown as React.KeyboardEvent<HTMLInputElement>;

      await act(async () => {
        result.current.handleKeyDown(mockEvent);
      });

      expect(mockEvent.preventDefault).toHaveBeenCalled();
      expect(mockEvent.stopPropagation).toHaveBeenCalled();
      expect(writes.createBranch).toHaveBeenCalledWith(CWD, "new-branch");
    });

    it("should call cancel on Escape", () => {
      const mockGit = createMockGitAPI();

      const { result } = renderHook(() =>
        useCreateBranch(mockGit, { isOpen: true }),
      );

      act(() => {
        result.current.startCreating();
        result.current.setBranchName("new-branch");
      });

      const mockEvent = {
        key: "Escape",
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
      } as unknown as React.KeyboardEvent<HTMLInputElement>;

      act(() => {
        result.current.handleKeyDown(mockEvent);
      });

      expect(mockEvent.preventDefault).toHaveBeenCalled();
      expect(mockEvent.stopPropagation).toHaveBeenCalled();
      expect(result.current.isCreating).toBe(false);
      expect(result.current.branchName).toBe("");
    });

    it("should stop propagation on all keys to prevent menu navigation", () => {
      const mockGit = createMockGitAPI();

      const { result } = renderHook(() =>
        useCreateBranch(mockGit, { isOpen: true }),
      );

      const mockEvent = {
        key: "a",
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
      } as unknown as React.KeyboardEvent<HTMLInputElement>;

      act(() => {
        result.current.handleKeyDown(mockEvent);
      });

      expect(mockEvent.stopPropagation).toHaveBeenCalled();
      // Should not call preventDefault for regular keys
      expect(mockEvent.preventDefault).not.toHaveBeenCalled();
    });
  });
});
