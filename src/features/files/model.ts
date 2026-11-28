/**
 * Files - Core Type Definitions
 *
 * This module defines the foundational types for the filesystem abstraction layer.
 * These types are used across the main process (providers), IPC layer, and renderer.
 *
 * Design Philosophy:
 * - Simple over clever: Plain strings for paths (not URIs)
 * - Events include data: Reduces IPC roundtrips
 * - Two file types only: 'file' | 'directory' (no symlinks for now)
 */

// ============================================================================
// Constants
// ============================================================================

/**
 * Entries that are always hidden from directory listings.
 * These are filtered before gitignore checks for performance.
 */
export const ALWAYS_HIDDEN = new Set([".git", "node_modules"]);

// ============================================================================
// Core File System Types
// ============================================================================

/**
 * Metadata about a file or directory.
 *
 * Returned by `stat()` operations. Contains essential metadata
 * needed for file tree rendering and modification tracking.
 */
export interface FileStat {
  /** Whether this is a file or directory */
  type: "file" | "directory";

  /** Size in bytes (0 for directories) */
  size: number;

  /** Last modification time (milliseconds since epoch) */
  mtime: number;

  /** Creation time (milliseconds since epoch) */
  ctime: number;

  /** Whether the file is read-only */
  readonly?: boolean;
}

/**
 * An entry in a directory listing.
 *
 * Intentionally minimal - just name and type.
 * Use `stat()` if you need full metadata.
 */
export interface DirectoryEntry {
  /** File or directory name (not full path) */
  name: string;

  /** Whether this is a file or directory */
  type: "file" | "directory";

  /** Whether this entry is a symbolic link */
  isSymlink: boolean;

  /** Whether this entry is ignored by .gitignore */
  isGitignored?: boolean;
}

/** A listing's order: folders first, then by name, ignoring case and accents. */
export function compareEntries(a: DirectoryEntry, b: DirectoryEntry): number {
  if (a.type !== b.type) {
    return a.type === "directory" ? -1 : 1;
  }
  return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
}

// ============================================================================
// Event Types
// ============================================================================

/**
 * Event fired when a directory's contents change.
 *
 * Includes the updated entries for efficiency - the provider
 * already fetched them, so no need for another IPC roundtrip.
 */
export interface DirectoryListingChangedEvent {
  /** Absolute path to the directory that changed */
  path: string;

  /** Updated directory contents (sorted: directories first, then alphabetical) */
  entries: DirectoryEntry[];
}

/**
 * Event fired when a file's contents change externally.
 *
 * Note: Content is NOT included. The consumer should call `readFile()`
 * if they need the updated content. This avoids sending large files
 * over IPC when the consumer might not need them.
 */
export interface FileContentChangedEvent {
  /** Absolute path to the file that changed */
  path: string;
}

/**
 * Event fired when a file or directory is renamed.
 *
 * This is a higher-level abstraction over raw DELETE+CREATE events.
 * The provider correlates these events within a 500ms window to
 * detect renames and moves.
 *
 * Critical for editors: allows updating model URIs without losing
 * editor state (cursor position, undo history, etc.).
 */
export interface FileRenamedEvent {
  /** Original absolute path */
  oldPath: string;

  /** New absolute path after rename/move */
  newPath: string;

  /** Whether a directory was renamed (affects child paths) */
  isDirectory: boolean;
}

/**
 * Event fired when a file or directory is deleted.
 *
 * Used by editors to mark models as "orphaned" and show
 * appropriate UI (e.g., "(deleted)" in tab title).
 */
export interface FileDeletedEvent {
  /** Absolute path to the deleted file/directory */
  path: string;

  /** Whether a directory was deleted */
  isDirectory: boolean;
}

// ============================================================================
// Provider Interface
// ============================================================================

/**
 * Options for delete operations.
 */
export interface DeleteOptions {
  /** If true, recursively delete directory contents */
  recursive?: boolean;
}

// Re-export common event system types from shared
export type { Disposable, Event } from "@shared/EventEmitter";

/**
 * Cleanup function returned by event subscriptions.
 *
 * Call this function to unsubscribe from events.
 * This is a simpler alternative to Disposable for renderer-side callbacks.
 */
export type Cleanup = () => void;

/** An event from a `files.subscribe` watcher, which carries its id. */
type Subscribed<Event> = Event & { subscriptionId: string };

declare module "@shared/rpc" {
  interface Events {
    files: {
      directoryListingChanged: Subscribed<DirectoryListingChangedEvent>;
      fileContentChanged: Subscribed<FileContentChangedEvent>;
      fileDeleted: Subscribed<FileDeletedEvent>;
      fileRenamed: Subscribed<FileRenamedEvent>;
    };
  }
}
