import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { ViewStateRegistry } from "./ViewStateRegistry";

// ============================================================================
// Mock Monaco Editor
// ============================================================================

const createMockViewState = (scrollTop = 0) => ({
  cursorState: [{ position: { lineNumber: 1, column: 1 } }],
  viewState: { scrollTop, scrollLeft: 0 },
  contributionsState: {},
});

const createMockEditor = (scrollTop = 0) => ({
  saveViewState: vi.fn(() => createMockViewState(scrollTop)),
  restoreViewState: vi.fn(),
});

const save = (editorId: string, filePath: string, scrollTop = 0) =>
  ViewStateRegistry.getInstance().save(
    editorId,
    filePath,
    createMockEditor(scrollTop) as any,
  );

/** The scrollTop restored into a fresh editor, or undefined if none was saved. */
const restored = (editorId: string, filePath: string) => {
  const editor = createMockEditor();
  ViewStateRegistry.getInstance().restore(editorId, filePath, editor as any);
  return editor.restoreViewState.mock.calls[0]?.[0]?.viewState.scrollTop as
    number | undefined;
};

// ============================================================================
// Tests
// ============================================================================

describe("ViewStateRegistry", () => {
  beforeEach(() => {
    ViewStateRegistry.resetInstance();
  });

  afterEach(() => {
    ViewStateRegistry.resetInstance();
  });

  describe("singleton", () => {
    it("should return the same instance on multiple calls", () => {
      const instance1 = ViewStateRegistry.getInstance();
      const instance2 = ViewStateRegistry.getInstance();

      expect(instance1).toBe(instance2);
    });

    it("should create new instance after reset", () => {
      const instance1 = ViewStateRegistry.getInstance();
      ViewStateRegistry.resetInstance();
      const instance2 = ViewStateRegistry.getInstance();

      expect(instance1).not.toBe(instance2);
    });
  });

  describe("save and restore", () => {
    it("should restore the saved ViewState to another editor", () => {
      const registry = ViewStateRegistry.getInstance();
      const editor = createMockEditor();
      const viewState = createMockViewState(150);
      editor.saveViewState.mockReturnValue(viewState);

      registry.save("editor-1", "/test/file.ts", editor as any);

      const newEditor = createMockEditor();
      const result = registry.restore(
        "editor-1",
        "/test/file.ts",
        newEditor as any,
      );

      expect(result).toBe(true);
      expect(newEditor.restoreViewState).toHaveBeenCalledWith(viewState);
    });

    it("should return false if no ViewState saved", () => {
      const editor = createMockEditor();

      const result = ViewStateRegistry.getInstance().restore(
        "editor-1",
        "/test/file.ts",
        editor as any,
      );

      expect(result).toBe(false);
      expect(editor.restoreViewState).not.toHaveBeenCalled();
    });

    it("should overwrite existing ViewState", () => {
      save("editor-1", "/test/file.ts", 100);
      save("editor-1", "/test/file.ts", 200);

      expect(restored("editor-1", "/test/file.ts")).toBe(200);
    });

    it("should not save if editor returns null ViewState", () => {
      const editor = createMockEditor();
      editor.saveViewState.mockReturnValue(null as any);

      ViewStateRegistry.getInstance().save(
        "editor-1",
        "/test/file.ts",
        editor as any,
      );

      expect(restored("editor-1", "/test/file.ts")).toBeUndefined();
    });

    it("should keep ViewState per (editor, file) pair", () => {
      save("editor-1", "/test/file.ts", 100);
      save("editor-2", "/test/file.ts", 200);
      save("editor-1", "/test/other.ts", 300);

      expect(restored("editor-1", "/test/file.ts")).toBe(100);
      expect(restored("editor-2", "/test/file.ts")).toBe(200);
      expect(restored("editor-1", "/test/other.ts")).toBe(300);
    });
  });

  describe("clearFile", () => {
    it("should remove all entries for a file across all editors", () => {
      save("editor-1", "/test/file.ts");
      save("editor-2", "/test/file.ts");
      save("editor-1", "/test/other.ts", 300);

      ViewStateRegistry.getInstance().clearFile("/test/file.ts");

      expect(restored("editor-1", "/test/file.ts")).toBeUndefined();
      expect(restored("editor-2", "/test/file.ts")).toBeUndefined();
      expect(restored("editor-1", "/test/other.ts")).toBe(300);
    });
  });

  describe("migrateFile", () => {
    it("should move the given editors' ViewState to the new path", () => {
      save("editor-1", "/test/old.ts", 100);
      save("editor-2", "/test/old.ts", 200);
      save("editor-3", "/test/old.ts", 300);

      ViewStateRegistry.getInstance().migrateFile(
        "/test/old.ts",
        "/test/new.ts",
        ["editor-1", "editor-2"],
      );

      expect(restored("editor-1", "/test/new.ts")).toBe(100);
      expect(restored("editor-2", "/test/new.ts")).toBe(200);
      expect(restored("editor-1", "/test/old.ts")).toBeUndefined();
      expect(restored("editor-2", "/test/old.ts")).toBeUndefined();
      expect(restored("editor-3", "/test/old.ts")).toBe(300);
      expect(restored("editor-3", "/test/new.ts")).toBeUndefined();
    });

    it("should do nothing when no ViewState exists", () => {
      ViewStateRegistry.getInstance().migrateFile(
        "/test/nonexistent.ts",
        "/test/new.ts",
        ["editor-1"],
      );

      expect(restored("editor-1", "/test/new.ts")).toBeUndefined();
    });
  });

  describe("eviction", () => {
    it("should drop the least recently used entry past 200", () => {
      for (let i = 0; i < 200; i++) save("editor-1", `/test/${i}.ts`, i);

      save("editor-1", "/test/200.ts", 200);

      expect(restored("editor-1", "/test/0.ts")).toBeUndefined();
      expect(restored("editor-1", "/test/1.ts")).toBe(1);
      expect(restored("editor-1", "/test/200.ts")).toBe(200);
    });

    it("should count a restore as a use", () => {
      for (let i = 0; i < 200; i++) save("editor-1", `/test/${i}.ts`, i);

      expect(restored("editor-1", "/test/0.ts")).toBe(0);
      save("editor-1", "/test/200.ts", 200);

      expect(restored("editor-1", "/test/0.ts")).toBe(0);
      expect(restored("editor-1", "/test/1.ts")).toBeUndefined();
    });
  });
});
