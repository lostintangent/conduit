import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { mockFiles } from "../../../../../tests/renderer/files";
import {
  useImagePreview,
  isBinaryImage,
  isSvg,
  getMimeType,
  uint8ArrayToBase64,
} from "./useImagePreview";

// ============================================================================
// Helper Function Tests
// ============================================================================

describe("isBinaryImage", () => {
  it("should return true for raster image files, in any case", () => {
    for (const ext of ["png", "jpg", "jpeg", "gif", "webp", "bmp", "ico"]) {
      expect(isBinaryImage(`/path/to/image.${ext}`)).toBe(true);
    }
    expect(isBinaryImage("/path/to/IMAGE.PNG")).toBe(true);
    expect(isBinaryImage("/path/to/IMAGE.JPEG")).toBe(true);
  });

  it("should return false for SVG files", () => {
    expect(isBinaryImage("/path/to/image.svg")).toBe(false);
  });

  it("should return false for non-image files", () => {
    expect(isBinaryImage("/path/to/file.txt")).toBe(false);
    expect(isBinaryImage("/path/to/file.ts")).toBe(false);
  });
});

describe("isSvg", () => {
  it("should return true for SVG files", () => {
    expect(isSvg("/path/to/image.svg")).toBe(true);
    expect(isSvg("/path/to/IMAGE.SVG")).toBe(true);
  });

  it("should return false for non-SVG files", () => {
    expect(isSvg("/path/to/image.png")).toBe(false);
    expect(isSvg("/path/to/file.txt")).toBe(false);
  });
});

describe("getMimeType", () => {
  it("should return correct MIME type for JPG/JPEG", () => {
    expect(getMimeType("/path/to/image.jpg")).toBe("image/jpeg");
    expect(getMimeType("/path/to/image.jpeg")).toBe("image/jpeg");
  });

  it("should return octet-stream for unknown types", () => {
    expect(getMimeType("/path/to/file.unknown")).toBe(
      "application/octet-stream",
    );
  });
});

describe("uint8ArrayToBase64", () => {
  it("should convert Uint8Array to base64 string", () => {
    // "Hello" in ASCII
    const bytes = new Uint8Array([72, 101, 108, 108, 111]);
    expect(uint8ArrayToBase64(bytes)).toBe("SGVsbG8=");
  });

  it("should keep every bit of binary data", () => {
    const bytes = new Uint8Array([0, 255, 128, 64]);
    expect(uint8ArrayToBase64(bytes)).toBe("AP+AQA==");
  });
});

// ============================================================================
// Hook Tests
// ============================================================================

describe("useImagePreview", () => {
  let mockFs: ReturnType<typeof mockFiles>;

  beforeEach(() => {
    mockFs = mockFiles();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  // ===========================================================================
  // Initial State
  // ===========================================================================

  describe("initial state", () => {
    it("should start with loading state", () => {
      mockFs.readFile.mockReturnValue(new Promise(() => {})); // Never resolves

      const { result } = renderHook(() =>
        useImagePreview("/path/to/image.png"),
      );

      expect(result.current.isLoading).toBe(true);
      expect(result.current.imageUrl).toBe(null);
      expect(result.current.error).toBe(null);
    });
  });

  // ===========================================================================
  // Binary Image Loading
  // ===========================================================================

  describe("binary image loading", () => {
    it("should load PNG file and return data URL", async () => {
      // Simple PNG-like data
      const pngData = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
      mockFs.readFile.mockResolvedValue(pngData);

      const { result } = renderHook(() =>
        useImagePreview("/path/to/image.png"),
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.error).toBe(null);
      expect(result.current.imageUrl).toMatch(/^data:image\/png;base64,/);
      expect(mockFs.readFile).toHaveBeenCalledWith("/path/to/image.png");
    });
  });

  // ===========================================================================
  // SVG Loading
  // ===========================================================================

  describe("SVG loading", () => {
    it("should load SVG file as text and return data URL", async () => {
      const svgContent =
        '<svg xmlns="http://www.w3.org/2000/svg"><circle r="50"/></svg>';
      mockFs.readTextFile.mockResolvedValue(svgContent);

      const { result } = renderHook(() => useImagePreview("/path/to/icon.svg"));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.error).toBe(null);
      expect(result.current.imageUrl).toMatch(/^data:image\/svg\+xml;base64,/);
      expect(mockFs.readTextFile).toHaveBeenCalledWith("/path/to/icon.svg");
      expect(mockFs.readFile).not.toHaveBeenCalled();
    });

    it("should handle SVG with unicode characters", async () => {
      const svgContent =
        '<svg xmlns="http://www.w3.org/2000/svg"><text>日本語</text></svg>';
      mockFs.readTextFile.mockResolvedValue(svgContent);

      const { result } = renderHook(() =>
        useImagePreview("/path/to/unicode.svg"),
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.error).toBe(null);
      expect(result.current.imageUrl).toMatch(/^data:image\/svg\+xml;base64,/);
    });
  });

  // ===========================================================================
  // Error Handling
  // ===========================================================================

  describe("error handling", () => {
    it("should handle file read error", async () => {
      mockFs.readFile.mockRejectedValue(new Error("File not found"));

      const { result } = renderHook(() =>
        useImagePreview("/path/to/missing.png"),
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.error).toBe("File not found");
      expect(result.current.imageUrl).toBe(null);
    });

    it("should handle unsupported image format", async () => {
      const { result } = renderHook(() => useImagePreview("/path/to/file.txt"));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.error).toBe("Unsupported image format");
      expect(result.current.imageUrl).toBe(null);
    });

    it("should handle non-Error exceptions", async () => {
      mockFs.readFile.mockRejectedValue("String error");

      const { result } = renderHook(() =>
        useImagePreview("/path/to/image.png"),
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.error).toBe("Failed to load image");
    });
  });

  // ===========================================================================
  // File Path Changes
  // ===========================================================================

  describe("file path changes", () => {
    it("should reload when file path changes", async () => {
      const pngData = new Uint8Array([137, 80, 78, 71]);
      const gifData = new Uint8Array([71, 73, 70, 56]);

      mockFs.readFile
        .mockResolvedValueOnce(pngData)
        .mockResolvedValueOnce(gifData);

      const { result, rerender } = renderHook(
        ({ filePath }) => useImagePreview(filePath),
        { initialProps: { filePath: "/path/to/image.png" } },
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.imageUrl).toMatch(/^data:image\/png;base64,/);

      // Change file path
      rerender({ filePath: "/path/to/other.gif" });

      await waitFor(() => {
        expect(result.current.imageUrl).toMatch(/^data:image\/gif;base64,/);
      });

      expect(mockFs.readFile).toHaveBeenCalledTimes(2);
    });

    it("should reset state when switching between files", async () => {
      mockFs.readFile.mockResolvedValue(new Uint8Array([137, 80, 78, 71]));

      const { result, rerender } = renderHook(
        ({ filePath }) => useImagePreview(filePath),
        { initialProps: { filePath: "/path/to/first.png" } },
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      // Clear mock and make next call slower
      mockFs.readFile.mockClear();
      mockFs.readFile.mockReturnValue(new Promise(() => {})); // Never resolves

      // Change file path - should show loading state
      rerender({ filePath: "/path/to/second.png" });

      // Should be loading while fetching new image
      expect(result.current.isLoading).toBe(true);
    });
  });
});
