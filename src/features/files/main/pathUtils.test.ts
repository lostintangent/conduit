/**
 * Path Utilities Tests
 *
 * Tests for case-insensitive path handling on macOS.
 */

import { describe, expect, it } from "vitest";
import {
  isPathOutside,
  pathEquals,
  pathStartsWith,
  safeRelativePath,
} from "./pathUtils";

describe("pathUtils", () => {
  describe("pathEquals", () => {
    it("should match paths with different case on case-insensitive systems", () => {
      expect(pathEquals("/Users/Foo/Project", "/users/foo/project")).toBe(true);
      expect(pathEquals("/users/foo/project", "/Users/Foo/Project")).toBe(true);
      expect(pathEquals("/USERS/FOO/PROJECT", "/users/foo/project")).toBe(true);
    });

    it("should not match different paths", () => {
      expect(pathEquals("/users/foo/project", "/users/bar/project")).toBe(
        false,
      );
    });
  });

  describe("pathStartsWith", () => {
    it("should match exact paths regardless of case on case-insensitive systems", () => {
      expect(pathStartsWith("/Users/Foo/Project", "/users/foo/project")).toBe(
        true,
      );
      expect(pathStartsWith("/users/foo/project", "/Users/Foo/Project")).toBe(
        true,
      );
    });

    it("should match child paths", () => {
      expect(
        pathStartsWith("/Users/Foo/Project/src", "/users/foo/project"),
      ).toBe(true);
    });

    it("should not match partial directory names", () => {
      // /project-old should not match prefix /project
      expect(
        pathStartsWith("/users/foo/project-old", "/users/foo/project"),
      ).toBe(false);
    });
  });

  describe("safeRelativePath", () => {
    it("should return relative path for child directories", () => {
      // Case difference should not matter
      const result = safeRelativePath(
        "/Users/Foo/Project",
        "/users/foo/project/src",
      );
      expect(result).toBe("src");
    });
  });

  describe("isPathOutside", () => {
    it("should be true only for paths starting with '..'", () => {
      expect(isPathOutside("..")).toBe(true);
      expect(isPathOutside("../foo")).toBe(true);
      expect(isPathOutside("")).toBe(false);
      expect(isPathOutside("foo")).toBe(false);
      expect(isPathOutside("./foo")).toBe(false);
    });
  });
});
