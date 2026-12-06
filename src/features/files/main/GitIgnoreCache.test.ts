import { beforeEach, describe, expect, it, vi } from "vitest";

// Create hoisted mock functions
const mockFindGitRoot = vi.hoisted(() => vi.fn());
const mockExistsSync = vi.hoisted(() => vi.fn());
const mockReadFileSync = vi.hoisted(() => vi.fn());

// Mock fs module
vi.mock("node:fs", () => ({
  existsSync: mockExistsSync,
  readFileSync: mockReadFileSync,
  default: {
    existsSync: mockExistsSync,
    readFileSync: mockReadFileSync,
  },
}));

vi.mock("@features/git/main/findGitRoot", () => ({
  findGitRoot: mockFindGitRoot,
}));

// Import after mocking
import { GitIgnoreCache } from "./GitIgnoreCache";

/** Helper to create file entries for testing */
const files = (...names: string[]) =>
  names.map((name) => ({ name, isDirectory: false }));

/** Helper to create directory entries for testing */
const dirs = (...names: string[]) =>
  names.map((name) => ({ name, isDirectory: true }));

/** Helper to create mixed entries for testing */
const entries = (...items: Array<{ name: string; isDirectory: boolean }>) =>
  items;

describe("GitIgnoreCache", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    GitIgnoreCache.clear();
  });

  describe("getGitRoot()", () => {
    it("should return cached git root on subsequent calls", async () => {
      const cache = GitIgnoreCache;
      mockFindGitRoot.mockResolvedValue("/Users/me/project");

      await cache.getGitRoot("/Users/me/project/src");
      const result = await cache.getGitRoot("/Users/me/project/src");

      expect(result).toBe("/Users/me/project");
      expect(mockFindGitRoot).toHaveBeenCalledTimes(1);
    });

    it("should cache parent directories up to git root", async () => {
      const cache = GitIgnoreCache;
      mockFindGitRoot.mockResolvedValue("/Users/me/project");

      await cache.getGitRoot("/Users/me/project/src/components");

      // Subsequent calls to parent dirs should hit cache
      const result1 = await cache.getGitRoot("/Users/me/project/src");
      const result2 = await cache.getGitRoot("/Users/me/project");

      expect(result1).toBe("/Users/me/project");
      expect(result2).toBe("/Users/me/project");
      expect(mockFindGitRoot).toHaveBeenCalledTimes(1);
    });

    it("should cache null result for non-git directories", async () => {
      const cache = GitIgnoreCache;
      mockFindGitRoot.mockResolvedValue(null);

      await cache.getGitRoot("/tmp/not-a-repo");
      const result = await cache.getGitRoot("/tmp/not-a-repo");

      expect(result).toBeNull();
      expect(mockFindGitRoot).toHaveBeenCalledTimes(1);
    });
  });

  describe("getIgnoredEntries()", () => {
    it("should return empty set when not in a git repo", async () => {
      const cache = GitIgnoreCache;
      mockFindGitRoot.mockResolvedValue(null);

      const result = await cache.getIgnoredEntries(
        "/tmp/not-a-repo",
        files("file.txt"),
      );

      expect(result.size).toBe(0);
    });

    it("should return empty set when no .gitignore exists", async () => {
      const cache = GitIgnoreCache;
      mockFindGitRoot.mockResolvedValue("/Users/me/project");
      mockExistsSync.mockReturnValue(false);

      const result = await cache.getIgnoredEntries(
        "/Users/me/project",
        files("file.txt"),
      );

      expect(result.size).toBe(0);
    });

    it("should identify ignored files and directories based on .gitignore", async () => {
      const cache = GitIgnoreCache;
      mockFindGitRoot.mockResolvedValue("/Users/me/project");
      mockExistsSync.mockReturnValue(true);
      // Using "dist/" pattern - requires trailing slash in PATH for directories
      mockReadFileSync.mockReturnValue("*.log\ndist/\n");

      const result = await cache.getIgnoredEntries("/Users/me/project", [
        { name: "src", isDirectory: true },
        { name: "dist", isDirectory: true },
        { name: "debug.log", isDirectory: false },
        { name: "README.md", isDirectory: false },
      ]);

      expect(result.has("dist")).toBe(true);
      expect(result.has("debug.log")).toBe(true);
      expect(result.has("src")).toBe(false);
      expect(result.has("README.md")).toBe(false);
    });

    it("should use provided gitRoot without lookup", async () => {
      const cache = GitIgnoreCache;
      mockExistsSync.mockReturnValue(true);
      mockReadFileSync.mockReturnValue("*.log\n");

      const result = await cache.getIgnoredEntries(
        "/Users/me/project/src",
        files("debug.log", "index.ts"),
        "/Users/me/project",
      );

      expect(result.has("debug.log")).toBe(true);
      expect(result.has("index.ts")).toBe(false);
      expect(mockFindGitRoot).not.toHaveBeenCalled();
    });

    it("should handle subdirectory paths correctly", async () => {
      const cache = GitIgnoreCache;
      mockFindGitRoot.mockResolvedValue("/Users/me/project");
      mockExistsSync.mockReturnValue(true);
      mockReadFileSync.mockReturnValue("src/*.test.ts\n");

      const result = await cache.getIgnoredEntries(
        "/Users/me/project/src",
        files("index.ts", "index.test.ts", "utils.test.ts"),
      );

      expect(result.has("index.test.ts")).toBe(true);
      expect(result.has("utils.test.ts")).toBe(true);
      expect(result.has("index.ts")).toBe(false);
    });
  });

  describe("nested .gitignore files", () => {
    it("should load nested .gitignore when reading subdirectory", async () => {
      const cache = GitIgnoreCache;
      mockFindGitRoot.mockResolvedValue("/Users/me/project");
      mockExistsSync.mockImplementation((path: string) => {
        return (
          path === "/Users/me/project/.gitignore" ||
          path === "/Users/me/project/src/.gitignore"
        );
      });
      mockReadFileSync.mockImplementation((path: string) => {
        if (path === "/Users/me/project/.gitignore") {
          return "*.log\n";
        }
        if (path === "/Users/me/project/src/.gitignore") {
          return "*.generated.ts\n";
        }
        return "";
      });

      // First read root to load root .gitignore
      await cache.getIgnoredEntries("/Users/me/project", files("debug.log"));

      // Then read src to load nested .gitignore
      const result = await cache.getIgnoredEntries(
        "/Users/me/project/src",
        files("index.ts", "types.generated.ts", "debug.log"),
      );

      expect(result.has("types.generated.ts")).toBe(true);
      expect(result.has("debug.log")).toBe(true); // From root .gitignore
      expect(result.has("index.ts")).toBe(false);
    });

    it("should prefix nested .gitignore rules with relative path", async () => {
      const cache = GitIgnoreCache;
      mockFindGitRoot.mockResolvedValue("/Users/me/project");
      mockExistsSync.mockImplementation((path: string) => {
        return (
          path === "/Users/me/project/.gitignore" ||
          path === "/Users/me/project/packages/app/.gitignore"
        );
      });
      mockReadFileSync.mockImplementation((path: string) => {
        if (path === "/Users/me/project/packages/app/.gitignore") {
          return "build/\n";
        }
        return "";
      });

      // Read the nested directory - build is a directory
      await cache.getIgnoredEntries("/Users/me/project/packages/app", [
        { name: "build", isDirectory: true },
        { name: "src", isDirectory: true },
      ]);

      // The "build" pattern from packages/app/.gitignore should only match
      // files under packages/app, not at the root
      const rootResult = await cache.getIgnoredEntries("/Users/me/project", [
        { name: "build", isDirectory: true },
        { name: "packages", isDirectory: true },
      ]);

      expect(rootResult.has("build")).toBe(false); // Not ignored at root level
    });
  });

  describe("isIgnored()", () => {
    it("should return false for paths outside git root", async () => {
      const cache = GitIgnoreCache;
      mockExistsSync.mockReturnValue(true);
      mockReadFileSync.mockReturnValue("*.log\n");

      const result = cache.isIgnored(
        "/Users/me/project",
        "/Users/me/other/file.log",
      );

      expect(result).toBe(false);
    });

    it("should check if path is ignored synchronously", async () => {
      const cache = GitIgnoreCache;
      mockExistsSync.mockReturnValue(true);
      mockReadFileSync.mockReturnValue("*.log\ndist\n");

      // Trigger matcher creation
      cache.isIgnored("/Users/me/project", "/Users/me/project/debug.log");

      expect(
        cache.isIgnored("/Users/me/project", "/Users/me/project/debug.log"),
      ).toBe(true);
      expect(
        cache.isIgnored("/Users/me/project", "/Users/me/project/dist"),
      ).toBe(true);
      expect(
        cache.isIgnored("/Users/me/project", "/Users/me/project/src/index.ts"),
      ).toBe(false);
    });
  });

  describe("invalidateForGitignore()", () => {
    it("should clear matcher cache for affected git root", async () => {
      const cache = GitIgnoreCache;
      mockFindGitRoot.mockResolvedValue("/Users/me/project");
      mockExistsSync.mockReturnValue(true);
      mockReadFileSync
        .mockReturnValueOnce("*.log\n") // First read
        .mockReturnValueOnce("*.log\n*.tmp\n"); // After invalidation

      // Initial read
      const result1 = await cache.getIgnoredEntries(
        "/Users/me/project",
        files("debug.log", "cache.tmp"),
      );
      expect(result1.has("cache.tmp")).toBe(false);

      // Invalidate
      cache.invalidateForGitignore("/Users/me/project/.gitignore");

      // Read again - should reload .gitignore
      const result2 = await cache.getIgnoredEntries(
        "/Users/me/project",
        files("debug.log", "cache.tmp"),
      );
      expect(result2.has("cache.tmp")).toBe(true);
    });

    it("should clear all matchers if git root unknown", async () => {
      const cache = GitIgnoreCache;
      mockExistsSync.mockReturnValue(true);
      mockReadFileSync.mockReturnValue("*.log\n");

      // Create a matcher
      cache.isIgnored("/Users/me/project", "/Users/me/project/test.log");

      // Invalidate with unknown git root
      cache.invalidateForGitignore("/unknown/path/.gitignore");

      // Stats should show 0 matchers
      const stats = cache.getStats();
      expect(stats.matcherCount).toBe(0);
    });
  });
});
