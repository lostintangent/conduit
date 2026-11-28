/**
 * ViewStateRegistry - Storage for Monaco editor ViewState.
 *
 * This singleton registry stores Monaco ViewState objects (scroll position,
 * cursor position, selections, folded regions) per editor instance. This
 * enables ViewState restoration when switching between files or tabs.
 *
 * Why This Exists:
 *
 * Monaco editors have two types of state:
 * 1. **Model State**: File content, undo history - stored in the model itself
 * 2. **View State**: Scroll position, cursor, selections - stored per editor
 *
 * When you switch files in an editor, the model changes but the editor remains.
 * We need to save the ViewState for the old file and restore it when switching back.
 *
 * The key insight is that ViewState is per (editor, file) pair, not just per file.
 * Two editors showing the same file can have different scroll positions.
 *
 * Memory Management:
 *
 * The registry keeps the 200 most recently saved or restored entries. The
 * map's insertion order is the recency order, so saving or restoring moves an
 * entry to the end and eviction drops the first.
 *
 * Usage:
 * ```typescript
 * const registry = ViewStateRegistry.getInstance();
 *
 * // Save ViewState before switching files
 * registry.save('editor-1', '/path/to/file.ts', editor);
 *
 * // Restore ViewState after switching back
 * registry.restore('editor-1', '/path/to/file.ts', editor);
 *
 * // Follow a file that was deleted or renamed
 * registry.clearFile('/path/to/file.ts');
 * registry.migrateFile('/path/to/old.ts', '/path/to/new.ts', ['editor-1']);
 * ```
 */

import type * as monaco from "monaco-editor";

/**
 * Maximum number of ViewState entries to keep.
 *
 * ViewState objects are relatively small (a few KB each at most), so we can
 * keep more of them than models. 200 entries is a reasonable balance between
 * memory usage and user experience (fewer cache misses).
 */
const MAX_ENTRIES = 200;

/**
 * Create a string key from editorId and filePath.
 */
function makeKey(editorId: string, filePath: string): string {
  return `${editorId}::${filePath}`;
}

// ============================================================================
// ViewStateRegistry
// ============================================================================

/**
 * Singleton registry for Monaco ViewState.
 *
 * Stores and restores ViewState (scroll, cursor, selections, folding)
 * per (editor, file) pair.
 */
export class ViewStateRegistry {
  private static instance: ViewStateRegistry | null = null;

  static getInstance(): ViewStateRegistry {
    ViewStateRegistry.instance ??= new ViewStateRegistry();
    return ViewStateRegistry.instance;
  }

  /** Reset the singleton instance (for testing only). */
  static resetInstance(): void {
    ViewStateRegistry.instance = null;
  }

  /** (editorId::filePath) to ViewState, least recently used first */
  private states = new Map<string, monaco.editor.ICodeEditorViewState>();

  private constructor() {}

  /**
   * Save the current ViewState from an editor.
   *
   * Call this before switching to a different file in the editor.
   */
  save(
    editorId: string,
    filePath: string,
    editor: monaco.editor.IStandaloneCodeEditor,
  ): void {
    const viewState = editor.saveViewState();
    if (viewState) {
      this.use(makeKey(editorId, filePath), viewState);
    }
  }

  /**
   * Restore ViewState to an editor.
   *
   * Call this after switching back to a file in the editor.
   *
   * @returns True if ViewState was restored, false if none was saved
   */
  restore(
    editorId: string,
    filePath: string,
    editor: monaco.editor.IStandaloneCodeEditor,
  ): boolean {
    const key = makeKey(editorId, filePath);
    const viewState = this.states.get(key);
    if (!viewState) return false;

    editor.restoreViewState(viewState);
    this.use(key, viewState);
    return true;
  }

  /**
   * Clear all ViewState for a file path across all editors.
   *
   * Call this when a file is deleted.
   */
  clearFile(filePath: string): void {
    const suffix = `::${filePath}`;
    for (const key of this.states.keys()) {
      if (key.endsWith(suffix)) {
        this.states.delete(key);
      }
    }
  }

  /**
   * Move the given editors' ViewState from one file path to another.
   *
   * Call this when a file is renamed, so scroll position, cursor and the rest
   * follow it.
   */
  migrateFile(
    oldPath: string,
    newPath: string,
    editorIds: Iterable<string>,
  ): void {
    for (const editorId of editorIds) {
      const oldKey = makeKey(editorId, oldPath);
      const viewState = this.states.get(oldKey);
      if (viewState) {
        this.states.delete(oldKey);
        this.use(makeKey(editorId, newPath), viewState);
      }
    }
  }

  /** Store an entry as the most recently used, evicting the least. */
  private use(key: string, viewState: monaco.editor.ICodeEditorViewState) {
    this.states.delete(key);
    this.states.set(key, viewState);
    if (this.states.size > MAX_ENTRIES) {
      const leastRecentlyUsed = this.states.keys().next().value;
      if (leastRecentlyUsed !== undefined) {
        this.states.delete(leastRecentlyUsed);
      }
    }
  }
}
