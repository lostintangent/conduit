import { describe, it, expect } from "vitest";
import { DirectoryCacheImpl } from "./DirectoryCache";

/** Helper to create file entries for testing */
const fileEntry = (name: string) => ({
  name,
  type: "file" as const,
  isSymlink: false,
});

const dirEntry = (name: string) => ({
  name,
  type: "directory" as const,
  isSymlink: false,
});

describe("DirectoryCache", () => {
  describe("get() and set()", () => {
    it("should store and retrieve directory entries", () => {
      const cache = new DirectoryCacheImpl();

      const entries = [fileEntry("file1.ts"), dirEntry("src")];

      cache.set("/project", entries);

      expect(cache.get("/project")).toEqual(entries);
    });

    it("should return undefined for non-existent paths", () => {
      const cache = new DirectoryCacheImpl();

      expect(cache.get("/nonexistent")).toBeUndefined();
    });

    it("should update entries on set", () => {
      const cache = new DirectoryCacheImpl();

      cache.set("/project", [fileEntry("old.ts")]);
      cache.set("/project", [fileEntry("new.ts")]);

      expect(cache.get("/project")).toEqual([fileEntry("new.ts")]);
    });
  });

  describe("has()", () => {
    it("should return true for cached paths", () => {
      const cache = new DirectoryCacheImpl();

      cache.set("/project", []);

      expect(cache.has("/project")).toBe(true);
    });

    it("should return false for non-cached paths", () => {
      const cache = new DirectoryCacheImpl();

      expect(cache.has("/nonexistent")).toBe(false);
    });
  });

  describe("addEntry() and removeEntry()", () => {
    it("keeps a listing in order as entries are added", () => {
      const cache = new DirectoryCacheImpl();

      cache.set("/project", [dirEntry("src"), fileEntry("b.ts")]);
      cache.addEntry("/project", fileEntry("a.ts"));
      cache.addEntry("/project", dirEntry("lib"));

      expect(cache.get("/project")).toEqual([
        dirEntry("lib"),
        dirEntry("src"),
        fileEntry("a.ts"),
        fileEntry("b.ts"),
      ]);
    });

    it("removes an entry", () => {
      const cache = new DirectoryCacheImpl();

      cache.set("/project", [fileEntry("a.ts"), fileEntry("b.ts")]);
      cache.removeEntry("/project", "a.ts");

      expect(cache.get("/project")).toEqual([fileEntry("b.ts")]);
    });

    it("does nothing for a folder that isn't cached", () => {
      const cache = new DirectoryCacheImpl();

      cache.addEntry("/project", fileEntry("a.ts"));
      cache.removeEntry("/project", "a.ts");

      expect(cache.has("/project")).toBe(false);
    });
  });

  describe("delete()", () => {
    it("should remove entry from cache", () => {
      const cache = new DirectoryCacheImpl();

      cache.set("/project", []);
      expect(cache.has("/project")).toBe(true);

      cache.delete("/project");
      expect(cache.has("/project")).toBe(false);
      expect(cache.get("/project")).toBeUndefined();
    });

    it("should do nothing for non-existent paths", () => {
      const cache = new DirectoryCacheImpl();

      expect(() => cache.delete("/nonexistent")).not.toThrow();
    });

    it("should free its place for another folder", () => {
      const cache = new DirectoryCacheImpl(2);

      cache.set("/a", []);
      cache.set("/b", []);
      cache.delete("/a");
      cache.set("/c", []); // Should not evict /b

      expect(cache.has("/b")).toBe(true);
      expect(cache.has("/c")).toBe(true);
    });
  });

  describe("clear()", () => {
    it("should remove all entries", () => {
      const cache = new DirectoryCacheImpl();

      cache.set("/a", []);
      cache.set("/b", []);
      cache.set("/c", []);

      cache.clear();

      expect(cache.has("/a")).toBe(false);
      expect(cache.has("/b")).toBe(false);
      expect(cache.has("/c")).toBe(false);
    });
  });

  describe("LRU eviction", () => {
    it("should evict least recently used entry when at capacity", () => {
      const cache = new DirectoryCacheImpl(3);

      cache.set("/a", [fileEntry("a")]);
      cache.set("/b", [fileEntry("b")]);
      cache.set("/c", [fileEntry("c")]);

      // Cache is full, adding /d should evict /a (oldest)
      cache.set("/d", [fileEntry("d")]);

      expect(cache.has("/a")).toBe(false); // Evicted
      expect(cache.has("/b")).toBe(true);
      expect(cache.has("/c")).toBe(true);
      expect(cache.has("/d")).toBe(true);
    });

    it("should update LRU order on get", () => {
      const cache = new DirectoryCacheImpl(3);

      cache.set("/a", []);
      cache.set("/b", []);
      cache.set("/c", []);

      // Access /a, making it most recently used
      cache.get("/a");

      // Adding /d should now evict /b (oldest after /a was accessed)
      cache.set("/d", []);

      expect(cache.has("/a")).toBe(true); // Kept (was accessed)
      expect(cache.has("/b")).toBe(false); // Evicted
      expect(cache.has("/c")).toBe(true);
      expect(cache.has("/d")).toBe(true);
    });

    it("should update LRU order on set (existing entry)", () => {
      const cache = new DirectoryCacheImpl(3);

      cache.set("/a", []);
      cache.set("/b", []);
      cache.set("/c", []);

      // Update /a, making it most recently used
      cache.set("/a", [fileEntry("updated")]);

      // Adding /d should now evict /b (oldest after /a was updated)
      cache.set("/d", []);

      expect(cache.has("/a")).toBe(true); // Kept (was updated)
      expect(cache.has("/b")).toBe(false); // Evicted
      expect(cache.has("/c")).toBe(true);
      expect(cache.has("/d")).toBe(true);
    });

    it("doesn't count has(), addEntry() or removeEntry() as a use", () => {
      const cache = new DirectoryCacheImpl(3);

      cache.set("/a", []);
      cache.set("/b", []);
      cache.set("/c", []);

      cache.has("/a");
      cache.addEntry("/a", fileEntry("new.ts"));
      cache.removeEntry("/a", "new.ts");

      // /a is still the oldest
      cache.set("/d", []);

      expect(cache.has("/a")).toBe(false);
      expect(cache.has("/b")).toBe(true);
    });
  });

  describe("path normalization", () => {
    it("should treat paths with and without trailing slash as same", () => {
      const cache = new DirectoryCacheImpl();

      cache.set("/project/src/", [fileEntry("file.ts")]);

      expect(cache.has("/project/src")).toBe(true);
      expect(cache.has("/project/src/")).toBe(true);
      expect(cache.get("/project/src")).toEqual([fileEntry("file.ts")]);
    });

    it("should preserve root path as /", () => {
      const cache = new DirectoryCacheImpl();

      cache.set("/", [dirEntry("root")]);

      expect(cache.has("/")).toBe(true);
      expect(cache.get("/")).toEqual([dirEntry("root")]);
    });

    it("should normalize paths for all operations", () => {
      const cache = new DirectoryCacheImpl();

      // Set with trailing slash
      cache.set("/project/", []);

      // All operations should work with both formats
      cache.addEntry("/project", fileEntry("a.ts"));
      expect(cache.get("/project/")).toEqual([fileEntry("a.ts")]);

      cache.removeEntry("/project/", "a.ts");
      expect(cache.get("/project")).toEqual([]);

      cache.delete("/project");
      expect(cache.has("/project/")).toBe(false);
    });
  });

  describe("edge cases", () => {
    it("should handle special characters in paths", () => {
      const cache = new DirectoryCacheImpl();

      const paths = [
        "/path with spaces",
        "/path-with-dashes",
        "/path_with_underscores",
        "/path.with.dots",
        "/path/with/slashes",
      ];

      for (const path of paths) {
        cache.set(path, [fileEntry("file")]);
        expect(cache.has(path)).toBe(true);
        expect(cache.get(path)).toEqual([fileEntry("file")]);
      }
    });
  });
});
