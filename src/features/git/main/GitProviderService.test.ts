import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import * as path from "node:path";
import * as fs from "node:fs";

// ============================================================================
// Mocks
// ============================================================================

// Track created provider instances
interface MockProviderInstance {
  gitRoot: string;
  dispose: ReturnType<typeof vi.fn>;
  startWatching: ReturnType<typeof vi.fn>;
}

const createdInstances: MockProviderInstance[] = [];

vi.mock("./DiskGitProvider", () => {
  return {
    DiskGitProvider: class MockDiskGitProvider {
      gitRoot: string;
      dispose = vi.fn();
      startWatching = vi.fn().mockResolvedValue(undefined);

      constructor(gitRoot: string) {
        this.gitRoot = gitRoot;
        createdInstances.push(this as MockProviderInstance);
      }
    },
  };
});

// Mock fs.promises.access for git root detection
// Note: findGitRoot imports "node:fs" and uses fs.promises.access
vi.mock("node:fs", async () => {
  const actual = await vi.importActual<typeof import("node:fs")>("node:fs");
  return {
    ...actual,
    promises: {
      ...actual.promises,
      access: vi.fn(),
    },
  };
});

// ============================================================================
// Import after mocks
// ============================================================================

import { GitProviderService } from "./GitProviderService";

// ============================================================================
// Tests
// ============================================================================

// Helper to create a mock that finds .git in specified directories
function setupGitRootMock(gitRoots: string[]) {
  const normalizedRoots = gitRoots.map((r) => path.resolve(r));

  vi.mocked(fs.promises.access).mockImplementation(async (filePath) => {
    const pathStr = path.resolve(filePath.toString());
    const comparePath = pathStr.toLowerCase();

    for (const root of normalizedRoots) {
      const gitPath = path.join(root, ".git");
      if (comparePath === gitPath.toLowerCase()) {
        return undefined;
      }
    }
    throw new Error("ENOENT");
  });
}

describe("GitProviderService", () => {
  // Ref-counting, the grace period and path keys are ProviderPool's, tested in
  // tests/main/ProviderPool.test.ts. These cover what the service adds.
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    // Clear tracked instances
    createdInstances.length = 0;
    // Reset singleton before each test
    GitProviderService.resetInstance();

    // Default: /test/repo has .git
    setupGitRootMock(["/test/repo"]);
  });

  afterEach(() => {
    GitProviderService.resetInstance();
    vi.useRealTimers();
  });

  // ===========================================================================
  // getExistingProviderByCwd
  // ===========================================================================

  describe("getExistingProviderByCwd()", () => {
    it("should return null for paths not in a git repo", async () => {
      vi.mocked(fs.promises.access).mockRejectedValue(new Error("ENOENT"));

      const service = GitProviderService.getInstance();
      const result = await service.getExistingProviderByCwd("/not/a/repo");

      expect(result).toBeNull();
    });

    it("should return provider and git root without taking a reference", async () => {
      setupGitRootMock(["/test/repo"]);
      const service = GitProviderService.getInstance();
      const gitRoot = path.resolve("/test/repo");

      // Create a provider first
      const { provider: originalProvider } =
        await service.getProvider("/test/repo");

      // Get existing provider via cwd
      const result = await service.getExistingProviderByCwd(
        "/test/repo/src/components",
      );

      expect(result).not.toBeNull();
      expect(result!.provider).toBe(originalProvider);
      expect(result!.gitRoot).toBe(gitRoot);

      // One release is enough to dispose it, so no second reference was taken
      service.releaseProvider(gitRoot);
      await vi.advanceTimersByTimeAsync(5000);
      expect(originalProvider.dispose).toHaveBeenCalled();
    });
  });

  describe("path normalization", () => {
    it("keeps the git root's case, which a case-sensitive volume needs", async () => {
      setupGitRootMock(["/Volumes/Code/Repo"]);
      const service = GitProviderService.getInstance();

      const result = await service.getProvider("/Volumes/Code/Repo/src");

      expect(result.gitRoot).toBe("/Volumes/Code/Repo");
      expect(createdInstances[0].gitRoot).toBe("/Volumes/Code/Repo");
    });
  });
});
