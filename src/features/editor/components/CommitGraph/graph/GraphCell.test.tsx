/**
 * Tests for the GraphCell component.
 *
 * These tests verify the SVG rendering of the commit graph visualization.
 */

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { GraphCell } from "@features/editor/components/CommitGraph/graph/GraphCell";
import type {
  CommitGraphNode,
  GraphRenderConfig,
  Swimlane,
  HistoryCommit,
} from "@features/editor/components/CommitGraph/types";

// =============================================================================
// Test Helpers
// =============================================================================

const defaultConfig: GraphRenderConfig = {
  laneWidth: 16,
  rowHeight: 44,
  circleRadius: 5,
  curveRadius: 6,
  strokeWidth: 2,
  lineGap: 0,
};

function createCommit(id: string, parentIds: string[] = []): HistoryCommit {
  return {
    id,
    shortId: id.slice(0, 7),
    subject: `Commit ${id}`,
    message: `Commit ${id}`,
    author: "Test Author",
    authorEmail: "test@example.com",
    timestamp: Date.now(),
    parentIds,
  };
}

function createSwimlane(
  targetId: string,
  color: Swimlane["color"] = "branch-1",
): Swimlane {
  return { targetId, color };
}

function createNode(
  commit: HistoryCommit,
  laneIndex: number,
  inputSwimlanes: Swimlane[],
  outputSwimlanes: Swimlane[],
  options: { isMerge?: boolean; isHead?: boolean } = {},
): CommitGraphNode {
  return {
    commit,
    laneIndex,
    inputSwimlanes,
    outputSwimlanes,
    isMerge: options.isMerge ?? false,
    isHead: options.isHead ?? false,
    segmentType: null,
  };
}

// =============================================================================
// Tests
// =============================================================================

describe("GraphCell", () => {
  describe("SVG Structure", () => {
    it("should set correct SVG dimensions", () => {
      const commit = createCommit("a", ["b"]);
      const node = createNode(
        commit,
        0,
        [createSwimlane("a")],
        [createSwimlane("b")],
      );

      const { container } = render(
        <GraphCell node={node} height={44} config={defaultConfig} />,
      );

      const svg = container.querySelector("svg");
      expect(svg?.getAttribute("width")).toBe("16");
      expect(svg?.getAttribute("height")).toBe("44");
      expect(svg?.getAttribute("aria-hidden")).toBe("true");
    });
  });

  describe("Path Rendering", () => {
    it("should render pass-through paths", () => {
      const commit = createCommit("a", ["b"]);
      const node = createNode(
        commit,
        0,
        [
          createSwimlane("a"),
          createSwimlane("x", "branch-2"), // passes through
        ],
        [createSwimlane("b"), createSwimlane("x", "branch-2")],
      );

      const { container } = render(
        <GraphCell node={node} height={44} config={defaultConfig} />,
      );

      // Should have multiple paths (including pass-through)
      const paths = container.querySelectorAll("path");
      expect(paths.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe("Circle Rendering", () => {
    it("should render hollow circle for HEAD commit", () => {
      const commit = createCommit("a", ["b"]);
      const node = createNode(
        commit,
        0,
        [createSwimlane("a")],
        [createSwimlane("b")],
        { isHead: true },
      );

      const { container } = render(
        <GraphCell node={node} height={24} config={defaultConfig} />,
      );

      // HEAD commits have a single hollow circle (stroke only, no fill)
      const circles = container.querySelectorAll("circle");
      expect(circles.length).toBe(1);
      // Hollow circle has fill="none" and a stroke
      const circle = circles[0];
      expect(circle.getAttribute("fill")).toBe("none");
      expect(circle.getAttribute("stroke")).toBeTruthy();
    });

    it("should position circle at correct coordinates", () => {
      const commit = createCommit("a", ["b"]);
      const node = createNode(
        commit,
        1, // lane index 1
        [createSwimlane("x"), createSwimlane("a")],
        [createSwimlane("b")],
      );

      const { container } = render(
        <GraphCell node={node} height={44} config={defaultConfig} />,
      );

      const circle = container.querySelector("circle");
      expect(circle?.getAttribute("cx")).toBe("24"); // lane 1 x position
      expect(circle?.getAttribute("cy")).toBe("12"); // always at ROW_HEIGHT / 2 = 24 / 2
    });
  });

  describe("Color Application", () => {
    it("should fill a normal commit's single circle with its swimlane color", () => {
      const commit = createCommit("a", ["b"]);
      const node = createNode(
        commit,
        0,
        [createSwimlane("a", "branch-3")],
        [createSwimlane("b")],
      );

      const { container } = render(
        <GraphCell node={node} height={44} config={defaultConfig} />,
      );

      const circles = container.querySelectorAll("circle");
      expect(circles.length).toBe(1);
      expect(circles[0].getAttribute("fill")).toContain(
        "var(--color-graph-branch-3",
      );
    });
  });
});
