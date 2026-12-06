import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { usePreventFocusScroll } from "./usePreventFocusScroll";

// ============================================================================
// Tests
// ============================================================================

describe("usePreventFocusScroll", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  // ===========================================================================
  // Basic Setup
  // ===========================================================================

  describe("basic setup", () => {
    it("should not throw when containerRef is null", () => {
      const containerRef = { current: null as HTMLElement | null };

      expect(() => {
        renderHook(() => usePreventFocusScroll(containerRef));
      }).not.toThrow();
    });
  });

  // ===========================================================================
  // Focus Patching
  // ===========================================================================

  describe("focus patching", () => {
    /** Records the options each focus() call reaches the browser with. */
    function trackFocusOptions() {
      const originalFocus = HTMLElement.prototype.focus;
      let focusOptions: FocusOptions | undefined;
      vi.spyOn(HTMLElement.prototype, "focus").mockImplementation(function (
        this: HTMLElement,
        options?: FocusOptions,
      ) {
        focusOptions = options;
        originalFocus.call(this, options);
      });
      return () => focusOptions;
    }

    it("should patch focus on input elements to use preventScroll", () => {
      const container = document.createElement("div");
      const input = document.createElement("input");
      container.appendChild(input);
      document.body.appendChild(container);

      const containerRef = { current: container };

      const focusOptions = trackFocusOptions();

      renderHook(() => usePreventFocusScroll(containerRef));

      input.focus();

      expect(focusOptions()?.preventScroll).toBe(true);
    });

    it("should patch elements added after mount, and only once", async () => {
      const container = document.createElement("div");
      const input = document.createElement("input");
      container.appendChild(input);
      document.body.appendChild(container);

      const containerRef = { current: container };

      renderHook(() => usePreventFocusScroll(containerRef));
      const patchedFocus = input.focus;
      const focusOptions = trackFocusOptions();

      // Monaco adds its textarea after the editor mounts, and moving an
      // element re-adds it
      const textarea = document.createElement("textarea");
      container.append(textarea, input);
      // The observer's callback is a microtask queued by the append
      await new Promise<void>((resolve) => queueMicrotask(resolve));

      textarea.focus();
      expect(focusOptions()?.preventScroll).toBe(true);
      expect(input.focus).toBe(patchedFocus);
    });
  });

  // ===========================================================================
  // Cleanup
  // ===========================================================================

  describe("cleanup", () => {
    it("should disconnect MutationObserver on unmount", () => {
      const container = document.createElement("div");
      document.body.appendChild(container);
      const containerRef = { current: container };

      const disconnectSpy = vi.spyOn(MutationObserver.prototype, "disconnect");

      const { unmount } = renderHook(() => usePreventFocusScroll(containerRef));

      unmount();

      expect(disconnectSpy).toHaveBeenCalled();
    });

    it("should restore original focus methods on unmount", () => {
      const container = document.createElement("div");
      const input = document.createElement("input");
      container.appendChild(input);
      document.body.appendChild(container);

      const containerRef = { current: container };

      const { unmount } = renderHook(() => usePreventFocusScroll(containerRef));

      const patchedFocus = input.focus;

      unmount();

      // Focus should be different (restored to original)
      expect(input.focus).not.toBe(patchedFocus);
    });
  });
});
