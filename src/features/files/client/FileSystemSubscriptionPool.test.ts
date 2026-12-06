import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// ============================================================================
// Mocks
// ============================================================================

const { MockFileSystemSubscription } = vi.hoisted(() => {
  // Create a mock class that tracks instances
  class MockAPI {
    readonly cwd: string;
    private _released = false;
    private _suspended = false;

    constructor(cwd: string) {
      this.cwd = cwd;
    }

    suspend(): void {
      this._suspended = true;
    }

    resume(): void {
      this._suspended = false;
    }

    release(): void {
      this._released = true;
    }

    get isReleased(): boolean {
      return this._released;
    }

    get isSuspended(): boolean {
      return this._suspended;
    }
  }

  return {
    MockFileSystemSubscription: MockAPI,
  };
});

// Mock the FileSystemSubscription class
vi.mock("./FileSystemSubscription", () => ({
  FileSystemSubscription: MockFileSystemSubscription,
}));

// Import after mocks are set up
import { FileSystemSubscriptionPool } from "./FileSystemSubscriptionPool";

const isReleased = (api: unknown) =>
  (api as InstanceType<typeof MockFileSystemSubscription>).isReleased;
const isSuspended = (api: unknown) =>
  (api as InstanceType<typeof MockFileSystemSubscription>).isSuspended;

// ============================================================================
// Tests
// ============================================================================

describe("FileSystemSubscriptionPool", () => {
  beforeEach(() => {
    FileSystemSubscriptionPool.resetInstance();
    vi.useFakeTimers();
  });

  afterEach(() => {
    FileSystemSubscriptionPool.resetInstance();
    vi.useRealTimers();
  });

  // ===========================================================================
  // Acquire/Release
  // ===========================================================================

  describe("acquire", () => {
    it("should return the same instance for the same cwd", () => {
      const service = FileSystemSubscriptionPool.getInstance();
      const api1 = service.acquire("/test/project");
      const api2 = service.acquire("/test/project");

      expect(api1).toBe(api2);
    });

    it("should return different instances for different cwds", () => {
      const service = FileSystemSubscriptionPool.getInstance();
      const api1 = service.acquire("/project/a");
      const api2 = service.acquire("/project/b");

      expect(api1).not.toBe(api2);
      expect(api1.cwd).toBe("/project/a");
      expect(api2.cwd).toBe("/project/b");
    });

    it("should count a reference for each acquire, and drop one per release", () => {
      const service = FileSystemSubscriptionPool.getInstance();

      service.acquire("/test/project");
      expect(service.getRefCount("/test/project")).toBe(1);

      service.acquire("/test/project");
      expect(service.getRefCount("/test/project")).toBe(2);

      service.release("/test/project");
      expect(service.getRefCount("/test/project")).toBe(1);

      service.release("/test/project");
      expect(service.getRefCount("/test/project")).toBe(0);
    });

    it("should cancel a pending suspension when re-acquired", () => {
      const service = FileSystemSubscriptionPool.getInstance();
      const api = service.acquire("/test/project");

      // Release to start the suspension timer
      service.release("/test/project");
      expect(service.getRefCount("/test/project")).toBe(0);

      // Re-acquire before it suspends
      const api2 = service.acquire("/test/project");
      expect(api).toBe(api2);
      expect(service.getRefCount("/test/project")).toBe(1);

      // Fast forward past grace period
      vi.advanceTimersByTime(10000);

      expect(isSuspended(api)).toBe(false);
    });
  });

  describe("release", () => {
    it("should handle release of non-existent cwd gracefully", () => {
      const service = FileSystemSubscriptionPool.getInstance();

      // Should not throw
      expect(() => {
        service.release("/non/existent");
      }).not.toThrow();
    });

    it("should suspend the instance once it's gone unheld for the grace period", () => {
      const service = FileSystemSubscriptionPool.getInstance();
      const api = service.acquire("/test/project");

      service.release("/test/project");

      // Still watching during grace period
      expect(isSuspended(api)).toBe(false);

      // Fast forward past grace period (5 seconds)
      vi.advanceTimersByTime(5000);

      // Suspended, but kept rather than released
      expect(service.hasInstance("/test/project")).toBe(true);
      expect(isSuspended(api)).toBe(true);
      expect(isReleased(api)).toBe(false);
    });

    it("should ignore extra releases so a later acquire keeps the instance", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const service = FileSystemSubscriptionPool.getInstance();
      const api = service.acquire("/test/project");

      service.release("/test/project");
      service.release("/test/project");
      expect(warn).toHaveBeenCalledOnce();

      service.acquire("/test/project");
      vi.advanceTimersByTime(5000);

      expect(service.getRefCount("/test/project")).toBe(1);
      expect(isSuspended(api)).toBe(false);
      warn.mockRestore();
    });

    it("should resume the same instance when acquired after it suspends", () => {
      const service = FileSystemSubscriptionPool.getInstance();
      const api = service.acquire("/test/project");

      service.release("/test/project");
      vi.advanceTimersByTime(5000);
      expect(isSuspended(api)).toBe(true);

      expect(service.acquire("/test/project")).toBe(api);
      expect(isSuspended(api)).toBe(false);
    });
  });

  describe("get", () => {
    it("should return the instance without holding it", () => {
      const service = FileSystemSubscriptionPool.getInstance();
      const api = service.acquire("/test/project");

      expect(service.get("/test/project/")).toBe(api);
      expect(service.getRefCount("/test/project")).toBe(1);
    });

    it("should suspend an instance it creates unless something acquires it", () => {
      const service = FileSystemSubscriptionPool.getInstance();
      const unheld = service.get("/project/a");
      const held = service.get("/project/b");
      service.acquire("/project/b");

      vi.advanceTimersByTime(5000);

      expect(isSuspended(unheld)).toBe(true);
      expect(isSuspended(held)).toBe(false);
    });
  });

  // ===========================================================================
  // Path Normalization
  // ===========================================================================

  describe("path normalization", () => {
    it("should normalize paths with one or more trailing slashes", () => {
      const service = FileSystemSubscriptionPool.getInstance();

      const api = service.acquire("/test/project");

      expect(service.acquire("/test/project/")).toBe(api);
      expect(service.acquire("/test/project///")).toBe(api);
    });
  });

  // ===========================================================================
  // Case Sensitivity (macOS)
  // ===========================================================================

  describe("case sensitivity", () => {
    it("should treat paths with different casing as the same instance", () => {
      const service = FileSystemSubscriptionPool.getInstance();

      const api1 = service.acquire("/Test/Project");
      const api2 = service.acquire("/test/project");

      expect(api1).toBe(api2);
    });

    it("should release correctly with different case", () => {
      const service = FileSystemSubscriptionPool.getInstance();

      service.acquire("/Test/Project");
      service.acquire("/TEST/PROJECT");
      expect(service.getRefCount("/test/project")).toBe(2);

      service.release("/tEsT/pRoJeCt");
      expect(service.getRefCount("/Test/Project")).toBe(1);
    });
  });
});
