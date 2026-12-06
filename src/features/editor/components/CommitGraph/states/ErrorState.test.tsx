/**
 * Tests for the ErrorState component.
 *
 * These tests verify the error state display for the commit graph.
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ErrorState } from "@features/editor/components/CommitGraph/states/ErrorState";

// =============================================================================
// Tests
// =============================================================================

describe("ErrorState", () => {
  describe("rendering", () => {
    it("should announce the error message", () => {
      render(<ErrorState error="Network error" />);
      expect(screen.getByRole("alert")).toBe(
        screen.getByTestId("commit-graph-error"),
      );
      expect(screen.getByTestId("error-message").textContent).toBe(
        "Network error",
      );
    });
  });

  describe("retry button", () => {
    it("should call onRetry when clicked", () => {
      const onRetry = vi.fn();
      render(<ErrorState error="Error" onRetry={onRetry} />);

      fireEvent.click(screen.getByTestId("retry-button"));

      expect(onRetry).toHaveBeenCalledTimes(1);
    });
  });
});
