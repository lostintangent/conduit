/**
 * Tests for the CommitGraphHeader component.
 *
 * These tests verify the header bar for the commit graph panel.
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { TooltipProvider } from "@/ui/tooltip";
import { CommitGraphHeader } from "@features/editor/components/CommitGraph/CommitGraphHeader";

// =============================================================================
// Test Helpers
// =============================================================================

function TestWrapper({ children }: { children: React.ReactNode }) {
  return <TooltipProvider>{children}</TooltipProvider>;
}

function renderWithProvider(ui: React.ReactElement) {
  return render(ui, { wrapper: TestWrapper });
}

// =============================================================================
// Tests
// =============================================================================

describe("CommitGraphHeader", () => {
  describe("rendering", () => {
    it("should display default title", () => {
      renderWithProvider(<CommitGraphHeader />);
      expect(
        screen.getByRole("heading", { level: 3, name: "Commits" }),
      ).toBeDefined();
    });
  });

  describe("refresh button", () => {
    it("should call onRefresh when button is clicked", () => {
      const onRefresh = vi.fn();
      renderWithProvider(<CommitGraphHeader onRefresh={onRefresh} />);

      fireEvent.click(screen.getByRole("button", { name: "Refresh commits" }));

      expect(onRefresh).toHaveBeenCalledTimes(1);
    });

    it("should not call onRefresh when isRefreshing is true", () => {
      const onRefresh = vi.fn();
      renderWithProvider(
        <CommitGraphHeader onRefresh={onRefresh} isRefreshing={true} />,
      );

      const button = screen.getByTestId("refresh-button");
      expect(button.hasAttribute("disabled")).toBe(true);
      fireEvent.click(button);

      expect(onRefresh).not.toHaveBeenCalled();
    });
  });
});
