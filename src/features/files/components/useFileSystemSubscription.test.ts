import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// ============================================================================
// Mocks
// ============================================================================

// Use vi.hoisted to define mocks before imports
const { MockFileSystemSubscription, mockService, mockServiceInstance } =
  vi.hoisted(() => {
    class MockAPI {
      constructor(readonly cwd: string) {}
    }

    const instances = new Map<string, MockAPI>();

    // Mock service instance
    const serviceInstance = {
      get: vi.fn((cwd: string) => {
        let api = instances.get(cwd);
        if (!api) {
          api = new MockAPI(cwd);
          instances.set(cwd, api);
        }
        return api;
      }),
      acquire: vi.fn(),
      release: vi.fn(),
    };

    // Mock service class
    const service = {
      getInstance: vi.fn(() => serviceInstance),
      resetInstance: vi.fn(() => {
        instances.clear();
      }),
    };

    return {
      MockFileSystemSubscription: MockAPI,
      mockService: service,
      mockServiceInstance: serviceInstance,
    };
  });

// Mock the FileSystemSubscription class
vi.mock("../client/FileSystemSubscription", () => ({
  FileSystemSubscription: MockFileSystemSubscription,
}));

// Mock the FileSystemSubscriptionPool
vi.mock("../client/FileSystemSubscriptionPool", () => ({
  FileSystemSubscriptionPool: mockService,
}));

// Import after mocks are set up
import { useFileSystemSubscription } from "./useFileSystemSubscription";

// ============================================================================
// Tests
// ============================================================================

describe("useFileSystemSubscription", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockService.resetInstance();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ===========================================================================
  // Basic Functionality
  // ===========================================================================

  describe("basic functionality", () => {
    it("should acquire instance from service", () => {
      renderHook(() => useFileSystemSubscription("/test/project"));

      expect(mockServiceInstance.acquire).toHaveBeenCalledWith("/test/project");
    });

    it("should return the same instance on re-renders with same cwd", () => {
      const { result, rerender } = renderHook(() =>
        useFileSystemSubscription("/test/project"),
      );

      const firstInstance = result.current;
      rerender();
      const secondInstance = result.current;

      expect(firstInstance).toBe(secondInstance);
      // Should only acquire once, and not release
      expect(mockServiceInstance.acquire).toHaveBeenCalledTimes(1);
      expect(mockServiceInstance.release).not.toHaveBeenCalled();
    });
  });

  // ===========================================================================
  // CWD Changes
  // ===========================================================================

  describe("cwd changes", () => {
    it("should create new instance when cwd changes", () => {
      const { result, rerender } = renderHook(
        ({ cwd }) => useFileSystemSubscription(cwd),
        {
          initialProps: { cwd: "/project/a" },
        },
      );

      const firstInstance = result.current;
      expect(firstInstance.cwd).toBe("/project/a");

      rerender({ cwd: "/project/b" });

      const secondInstance = result.current;
      expect(secondInstance.cwd).toBe("/project/b");
      expect(firstInstance).not.toBe(secondInstance);
    });

    it("should release old cwd via service when cwd changes", () => {
      const { rerender } = renderHook(
        ({ cwd }) => useFileSystemSubscription(cwd),
        {
          initialProps: { cwd: "/project/a" },
        },
      );

      rerender({ cwd: "/project/b" });

      // Service should have been called to release the old cwd
      expect(mockServiceInstance.release).toHaveBeenCalledWith("/project/a");
      // And acquire the new cwd
      expect(mockServiceInstance.acquire).toHaveBeenCalledWith("/project/b");
    });
  });

  // ===========================================================================
  // Unmount Cleanup
  // ===========================================================================

  describe("unmount cleanup", () => {
    it("should release via service on unmount", () => {
      const { unmount } = renderHook(() =>
        useFileSystemSubscription("/test/project"),
      );

      unmount();

      expect(mockServiceInstance.release).toHaveBeenCalledWith("/test/project");
    });
  });

  // ===========================================================================
  // Edge Cases
  // ===========================================================================

  describe("edge cases", () => {
    it("should normalize paths with multiple trailing slashes", () => {
      const { result, rerender } = renderHook(
        ({ cwd }) => useFileSystemSubscription(cwd),
        {
          initialProps: { cwd: "/project/foo///" },
        },
      );

      const firstInstance = result.current;

      // Rerender with normalized path
      rerender({ cwd: "/project/foo" });

      // Should be the same instance (no release/acquire)
      expect(result.current).toBe(firstInstance);
      expect(mockServiceInstance.release).not.toHaveBeenCalled();
      expect(mockServiceInstance.acquire).toHaveBeenCalledTimes(1);
    });
  });
});
