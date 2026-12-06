import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "@testing-library/react";
import { useMarkdownPreview } from "./useMarkdownPreview";
import React from "react";
import { createQueryClient } from "@/query";
import type { QueryClient } from "@tanstack/react-query";
import {
  renderHook as renderQueryHook,
  seedSettings,
} from "../../../../../tests/renderer/queryRender";

// ============================================================================
// Mocks
// ============================================================================

let queryClient: QueryClient;

const setTheme = (theme: "dark" | "light" | "system") =>
  seedSettings(queryClient, { theme });

const renderHook = <Result>(callback: () => Result) =>
  renderQueryHook(callback, { queryClient });

vi.mock("@/utils/theme", () => ({
  resolveTheme: (theme: string) => theme,
}));

// ============================================================================
// Tests
// ============================================================================

describe("useMarkdownPreview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = createQueryClient();
    setTheme("dark");
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  // ===========================================================================
  // Mermaid Configuration
  // ===========================================================================

  describe("mermaid configuration", () => {
    it("should return dark theme config when theme is dark", () => {
      setTheme("dark");

      const { result } = renderHook(() => useMarkdownPreview());

      expect(result.current.mermaidConfig).toEqual({
        config: {
          theme: "dark",
        },
      });
    });

    it("should return default theme config when theme is light", () => {
      setTheme("light");

      const { result } = renderHook(() => useMarkdownPreview());

      expect(result.current.mermaidConfig).toEqual({
        config: {
          theme: "default",
        },
      });
    });
  });

  // ===========================================================================
  // Click Handler
  // ===========================================================================

  describe("click handler", () => {
    it("should do nothing when target is not an anchor", () => {
      const { result } = renderHook(() => useMarkdownPreview());

      const mockEvent = {
        target: document.createElement("div"),
        preventDefault: vi.fn(),
      } as unknown as React.MouseEvent<HTMLDivElement>;

      act(() => {
        result.current.handleClick(mockEvent);
      });

      expect(mockEvent.preventDefault).not.toHaveBeenCalled();
    });

    it("should do nothing when anchor href does not start with #", () => {
      const { result } = renderHook(() => useMarkdownPreview());

      const anchor = document.createElement("a");
      anchor.href = "https://example.com";

      const mockEvent = {
        target: anchor,
        preventDefault: vi.fn(),
      } as unknown as React.MouseEvent<HTMLDivElement>;

      act(() => {
        result.current.handleClick(mockEvent);
      });

      expect(mockEvent.preventDefault).not.toHaveBeenCalled();
    });

    it("should prevent default and scroll to element for anchor links", () => {
      const { result } = renderHook(() => useMarkdownPreview());

      // Create a container with the ref
      const container = document.createElement("div");
      const targetElement = document.createElement("h2");
      targetElement.id = "test-heading";
      targetElement.scrollIntoView = vi.fn();
      container.appendChild(targetElement);

      // Set the ref
      (
        result.current.containerRef as React.MutableRefObject<HTMLDivElement>
      ).current = container;

      // Create anchor element
      const anchor = document.createElement("a");
      anchor.setAttribute("href", "#test-heading");

      const mockEvent = {
        target: anchor,
        preventDefault: vi.fn(),
      } as unknown as React.MouseEvent<HTMLDivElement>;

      act(() => {
        result.current.handleClick(mockEvent);
      });

      expect(mockEvent.preventDefault).toHaveBeenCalled();
      expect(targetElement.scrollIntoView).toHaveBeenCalledWith({
        behavior: "smooth",
        block: "center",
      });
    });

    it("should handle anchor within nested element", () => {
      const { result } = renderHook(() => useMarkdownPreview());

      // Create a container with the ref
      const container = document.createElement("div");
      const targetElement = document.createElement("h2");
      targetElement.id = "nested-heading";
      targetElement.scrollIntoView = vi.fn();
      container.appendChild(targetElement);

      // Set the ref
      (
        result.current.containerRef as React.MutableRefObject<HTMLDivElement>
      ).current = container;

      // Create nested structure: span inside anchor
      const anchor = document.createElement("a");
      anchor.setAttribute("href", "#nested-heading");
      const span = document.createElement("span");
      span.textContent = "Link text";
      anchor.appendChild(span);

      const mockEvent = {
        target: span, // Click on span, not anchor
        preventDefault: vi.fn(),
      } as unknown as React.MouseEvent<HTMLDivElement>;

      act(() => {
        result.current.handleClick(mockEvent);
      });

      expect(mockEvent.preventDefault).toHaveBeenCalled();
      expect(targetElement.scrollIntoView).toHaveBeenCalled();
    });
  });
});
