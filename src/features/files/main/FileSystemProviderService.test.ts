import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// ============================================================================
// Mocks
// ============================================================================

// Mock fs module to allow provider creation with non-existent paths
vi.mock("node:fs", async () => {
  const actual = await vi.importActual("node:fs");
  return {
    ...actual,
    existsSync: vi.fn().mockReturnValue(true),
  };
});

vi.mock("./DiskFileSystemProvider", () => ({
  DiskFileSystemProvider: class MockDiskFileSystemProvider {
    dispose = vi.fn().mockResolvedValue(undefined);
    startWatching = vi.fn().mockResolvedValue(undefined);
    onFileContentChanged = vi.fn().mockReturnValue({ dispose: vi.fn() });
  },
}));

// ============================================================================
// Import after mocks
// ============================================================================

import { FileSystemProviderService } from "./FileSystemProviderService";

// ============================================================================
// Tests
// ============================================================================

describe("FileSystemProviderService", () => {
  // Ref-counting, the grace period and path keys are ProviderPool's, tested in
  // tests/main/ProviderPool.test.ts. These cover what the service adds.
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    // Reset singleton before each test
    FileSystemProviderService.resetInstance();
  });

  afterEach(() => {
    // Clean up singleton after each test
    FileSystemProviderService.resetInstance();
    vi.useRealTimers();
  });

  describe("getProvider()", () => {
    it("should start watching on the new provider", async () => {
      const service = FileSystemProviderService.getInstance();

      const provider = await service.getProvider("/test/project");

      expect(provider.startWatching).toHaveBeenCalled();
    });
  });

  describe("getExistingProvider()", () => {
    it("should return the provider without taking a reference", async () => {
      const service = FileSystemProviderService.getInstance();

      const provider = await service.getProvider("/test/project");
      expect(service.getExistingProvider("/test/project")).toBe(provider);

      // One release is enough to dispose it, so no second reference was taken
      service.releaseProvider("/test/project");
      await vi.advanceTimersByTimeAsync(5000);
      expect(provider.dispose).toHaveBeenCalled();
    });
  });
});
