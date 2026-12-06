/**
 * Tests for the graph color system.
 */

import { describe, it, expect } from "vitest";
import { getNextColor } from "@features/editor/components/CommitGraph/graph/colors";

describe("Graph Colors", () => {
  describe("getNextColor", () => {
    it("should return colors in sequence", () => {
      expect(getNextColor(0)).toBe("branch-1");
      expect(getNextColor(1)).toBe("branch-2");
      expect(getNextColor(2)).toBe("branch-3");
      expect(getNextColor(3)).toBe("branch-4");
      expect(getNextColor(4)).toBe("branch-5");
    });

    it("should wrap around after exhausting palette", () => {
      expect(getNextColor(5)).toBe("branch-1");
      expect(getNextColor(6)).toBe("branch-2");
      expect(getNextColor(10)).toBe("branch-1");
    });
  });
});
