/**
 * Shared constants for EditorPanel components.
 *
 * These constants are used by both RegularEditorWrapper and DiffEditorWrapper
 * to ensure consistent behavior across editor types.
 */

import type * as monaco from "monaco-editor";

/** Options every editor and diff editor starts with. */
export const EDITOR_OPTIONS: monaco.editor.IEditorOptions = {
  minimap: { enabled: false },
  smoothScrolling: true,
  scrollBeyondLastLine: false,
  automaticLayout: true,
  fontSize: 13,
  wordWrap: "on",
  // Scrollbar options for better scroll behavior in lists
  scrollbar: {
    // Allow scroll events to bubble to parent when editor can't scroll
    alwaysConsumeMouseWheel: false,
  },
  // Disable language features that cause issues with file:// URIs
  occurrencesHighlight: "off",
  selectionHighlight: false,
  hover: { enabled: "off" },
  parameterHints: { enabled: false },
  quickSuggestions: false,
  suggestOnTriggerCharacters: false,
  unicodeHighlight: { ambiguousCharacters: false },
};

// ============================================================================
// Auto-Sizing Constants
// ============================================================================

/**
 * Default minimum height for auto-sizing editors (in pixels).
 * Editors will be at least this tall even with minimal content.
 */
export const EDITOR_MIN_HEIGHT = 100;

/**
 * Default maximum height for auto-sizing editors (in pixels).
 * Editors will grow up to this height before enabling internal scrolling.
 */
export const EDITOR_MAX_HEIGHT = 400;
