/**
 * useScrollPersistence Hook Tests
 *
 * Tests the scroll persistence hook that registers scroll containers
 * with EditorPaneRegistry and tracks scroll positions in real-time.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createElement } from "react";
import { render, renderHook } from "@testing-library/react";
import { useScrollPersistence } from "@features/editor/components/hooks/useScrollPersistence";
import { EditorPaneRegistry } from "@features/editor/client/EditorPaneRegistry";

// ============================================================================
// Test Setup
// ============================================================================

describe("useScrollPersistence", () => {
  let registry: EditorPaneRegistry;
  let mockScrollElement: HTMLElement;

  beforeEach(() => {
    // Reset registry
    EditorPaneRegistry.resetInstance();
    registry = EditorPaneRegistry.getInstance();

    // Create mock scroll element
    mockScrollElement = document.createElement("div");
    mockScrollElement.style.overflow = "auto";
    mockScrollElement.style.height = "100px";
    mockScrollElement.innerHTML = '<div style="height: 1000px"></div>';
    document.body.appendChild(mockScrollElement);

    // Create pane in registry
    registry.getOrCreate("test-pane", {
      pane: { id: "test-pane", type: "editor", cwd: "/test" },
    });
  });

  afterEach(() => {
    document.body.innerHTML = "";
    EditorPaneRegistry.resetInstance();
  });

  // ==========================================================================
  // Callback Ref Pattern
  // ==========================================================================

  describe("Callback Ref Pattern", () => {
    it("should return stable callback ref across re-renders", () => {
      const { result, rerender } = renderHook(() =>
        useScrollPersistence("test-pane", "testScroll"),
      );

      const firstRef = result.current;
      rerender();

      expect(result.current).toBe(firstRef);
    });

    it("should register element when ref callback is called with element", () => {
      const { result } = renderHook(() =>
        useScrollPersistence("test-pane", "testScroll"),
      );

      const callbackRef = result.current;
      callbackRef(mockScrollElement);

      const entry = registry.get("test-pane")!;
      expect(entry.scrollContainers.has("testScroll")).toBe(true);
    });

    it("should handle element changes (conditional rendering)", () => {
      const { result, rerender } = renderHook(() =>
        useScrollPersistence("test-pane", "testScroll"),
      );

      const callbackRef = result.current;

      // Register first element
      callbackRef(mockScrollElement);

      // Create new element
      const newElement = document.createElement("div");
      newElement.style.overflow = "auto";
      document.body.appendChild(newElement);

      // Register new element (simulates conditional rendering)
      callbackRef(newElement);

      const entry = registry.get("test-pane")!;
      const scrollEntry = entry.scrollContainers.get("testScroll")!;
      expect(scrollEntry.element).toBe(newElement);
    });
  });

  // ==========================================================================
  // Scroll Event Listener
  // ==========================================================================

  describe("Scroll Event Listener", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("should throttle scroll position updates (100ms)", () => {
      const { result } = renderHook(() =>
        useScrollPersistence("test-pane", "testScroll"),
      );

      const callbackRef = result.current;
      callbackRef(mockScrollElement);

      const updateSpy = vi.spyOn(registry, "updateScrollPosition");

      // Simulate rapid scrolling
      mockScrollElement.scrollTop = 100;
      mockScrollElement.dispatchEvent(new Event("scroll"));

      mockScrollElement.scrollTop = 200;
      mockScrollElement.dispatchEvent(new Event("scroll"));

      mockScrollElement.scrollTop = 300;
      mockScrollElement.dispatchEvent(new Event("scroll"));

      // Should only call once for rapid events (throttled)
      expect(updateSpy).toHaveBeenCalledTimes(1);

      // Fast-forward past throttle delay
      vi.advanceTimersByTime(150);

      // Trigger another scroll after throttle window
      mockScrollElement.scrollTop = 400;
      mockScrollElement.dispatchEvent(new Event("scroll"));

      // Should now have been called twice total
      expect(updateSpy).toHaveBeenCalledTimes(2);
    });
  });

  // ==========================================================================
  // Cleanup
  // ==========================================================================

  describe("Cleanup", () => {
    it("should remove scroll event listener on element change", () => {
      const { result } = renderHook(() =>
        useScrollPersistence("test-pane", "testScroll"),
      );

      const removeEventListenerSpy = vi.spyOn(
        mockScrollElement,
        "removeEventListener",
      );
      const callbackRef = result.current;

      callbackRef(mockScrollElement);

      // Change to new element
      const newElement = document.createElement("div");
      callbackRef(newElement);

      expect(removeEventListenerSpy).toHaveBeenCalledWith(
        "scroll",
        expect.any(Function),
      );
    });

    it("should cleanup on unmount", () => {
      // React calls the callback ref with null when the element unmounts
      const ScrollBox = () =>
        createElement("div", {
          ref: useScrollPersistence("test-pane", "testScroll"),
        });
      const { container, unmount } = render(createElement(ScrollBox));
      const element = container.firstChild as HTMLElement;
      const removeEventListenerSpy = vi.spyOn(element, "removeEventListener");

      expect(
        registry.get("test-pane")!.scrollContainers.get("testScroll")?.element,
      ).toBe(element);

      unmount();

      expect(removeEventListenerSpy).toHaveBeenCalledWith(
        "scroll",
        expect.any(Function),
      );
      expect(
        registry.get("test-pane")!.scrollContainers.get("testScroll")?.element,
      ).toBeNull();
    });
  });

  // ==========================================================================
  // Scroll Position Preservation
  // ==========================================================================

  describe("Scroll Position Preservation", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("should preserve scroll position when element is re-registered", () => {
      const { result } = renderHook(() =>
        useScrollPersistence("test-pane", "testScroll"),
      );

      const callbackRef = result.current;

      // Register and scroll
      callbackRef(mockScrollElement);
      mockScrollElement.scrollTop = 250;
      mockScrollElement.dispatchEvent(new Event("scroll"));

      vi.advanceTimersByTime(150);

      // Verify position was saved to registry
      const entry = registry.get("test-pane")!;
      const scrollEntry = entry.scrollContainers.get("testScroll")!;
      expect(scrollEntry.savedScrollTop).toBe(250);

      // Unregister
      callbackRef(null);

      // Verify entry still exists with saved position
      const entryAfter = registry.get("test-pane")!;
      const scrollEntryAfter = entryAfter.scrollContainers.get("testScroll")!;
      expect(scrollEntryAfter.savedScrollTop).toBe(250);
    });
  });
});
