import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useEditorSaveKeybinding } from "./useEditorSaveKeybinding";

// ============================================================================
// Mocks
// ============================================================================

// Mock monaco-editor
vi.mock("monaco-editor", () => ({
  KeyMod: {
    CtrlCmd: 2048,
  },
  KeyCode: {
    KeyS: 49,
  },
}));

/**
 * Creates a mock Monaco editor.
 */
function createMockEditor() {
  const disposeMock = vi.fn();
  const addActionMock = vi.fn().mockReturnValue({ dispose: disposeMock });

  return {
    addAction: addActionMock,
    _disposeMock: disposeMock,
  };
}

// ============================================================================
// Tests
// ============================================================================

describe("useEditorSaveKeybinding", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  // ===========================================================================
  // Basic Functionality
  // ===========================================================================

  describe("basic functionality", () => {
    it("should register keybinding on editor when called", () => {
      const onSave = vi.fn();
      const mockEditor = createMockEditor();

      const { result } = renderHook(() =>
        useEditorSaveKeybinding(onSave, "test-editor"),
      );

      act(() => {
        result.current.registerSaveKeybinding(mockEditor as any);
      });

      expect(mockEditor.addAction).toHaveBeenCalledWith({
        id: "conduit.save.test-editor",
        label: "Save",
        keybindings: [2048 | 49], // CtrlCmd | KeyS
        run: expect.any(Function),
      });
    });

    it("should call onSave when keybinding is triggered", () => {
      const onSave = vi.fn();
      const mockEditor = createMockEditor();

      const { result } = renderHook(() =>
        useEditorSaveKeybinding(onSave, "test-editor"),
      );

      act(() => {
        result.current.registerSaveKeybinding(mockEditor as any);
      });

      // Get the run function and call it
      const actionConfig = mockEditor.addAction.mock.calls[0][0];
      actionConfig.run();

      expect(onSave).toHaveBeenCalled();
    });
  });

  // ===========================================================================
  // Cleanup
  // ===========================================================================

  describe("cleanup", () => {
    it("should dispose previous keybinding when registering new one", () => {
      const onSave = vi.fn();
      const mockEditor1 = createMockEditor();
      const mockEditor2 = createMockEditor();

      const { result } = renderHook(() =>
        useEditorSaveKeybinding(onSave, "test-editor"),
      );

      // Register first keybinding
      act(() => {
        result.current.registerSaveKeybinding(mockEditor1 as any);
      });

      // Register second keybinding (should dispose first)
      act(() => {
        result.current.registerSaveKeybinding(mockEditor2 as any);
      });

      expect(mockEditor1._disposeMock).toHaveBeenCalled();
    });

    it("should dispose keybinding on unmount", () => {
      const onSave = vi.fn();
      const mockEditor = createMockEditor();

      const { result, unmount } = renderHook(() =>
        useEditorSaveKeybinding(onSave, "test-editor"),
      );

      act(() => {
        result.current.registerSaveKeybinding(mockEditor as any);
      });

      unmount();

      expect(mockEditor._disposeMock).toHaveBeenCalled();
    });
  });

  // ===========================================================================
  // Callback Updates
  // ===========================================================================

  describe("callback updates", () => {
    it("should use latest onSave callback (avoids stale closure)", () => {
      const onSave1 = vi.fn();
      const onSave2 = vi.fn();
      const mockEditor = createMockEditor();

      const { result, rerender } = renderHook(
        ({ onSave }) => useEditorSaveKeybinding(onSave, "test-editor"),
        { initialProps: { onSave: onSave1 } },
      );

      // Register keybinding with first callback
      act(() => {
        result.current.registerSaveKeybinding(mockEditor as any);
      });

      // Update callback
      rerender({ onSave: onSave2 });

      // Trigger the keybinding
      const actionConfig = mockEditor.addAction.mock.calls[0][0];
      actionConfig.run();

      // Should call the updated callback, not the original
      expect(onSave1).not.toHaveBeenCalled();
      expect(onSave2).toHaveBeenCalled();
    });
  });
});
