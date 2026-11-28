/**
 * useUnseenTracking Hook
 *
 * Tracks which changed files the user hasn't looked at yet.
 *
 * - A file becomes unseen, with a fresh timestamp, when git status adds it or
 *   the watcher sees its content change while it's in git status
 * - The currently open file never becomes unseen, since the user is on it
 * - Any interaction with a file (collapse, stage, click) marks it as seen
 * - Files sort by when they last changed, most recent first
 *
 * @example
 * ```tsx
 * function EditorPane({ git, cwd }) {
 *   const [selectedFile, setSelectedFile] = useState(null);
 *
 *   const unseenTracking = useUnseenTracking({
 *     git,
 *     cwd,
 *     enabled: true,
 *     currentlyOpenFile: selectedFile?.path,
 *     gitChangedFiles,
 *   });
 *
 *   // Mark file as seen when selected
 *   const handleSelect = (file) => {
 *     setSelectedFile(file);
 *     unseenTracking.markSeen(file.path);
 *   };
 *
 *   // Pass to child components
 *   return (
 *     <FileTree
 *       isFileUnseen={unseenTracking.isUnseen}
 *       markSeen={unseenTracking.markSeen}
 *     />
 *   );
 * }
 * ```
 */

import type { GitSubscription } from "@features/git/client/GitSubscription";
import { FileSystemSubscriptionPool } from "@features/files/client/FileSystemSubscriptionPool";
import { normalizePathForKey } from "@/utils/pathUtils";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export interface UseUnseenTrackingOptions {
  /** Git subscription */
  git: GitSubscription;

  /** Working directory (absolute path) */
  cwd: string;

  /** Whether unseen tracking is enabled (from user settings) */
  enabled: boolean;

  /**
   * Currently open file path (relative to cwd).
   * This file will be excluded from being marked as unseen,
   * since the user is already looking at it.
   */
  currentlyOpenFile: string | null;

  /**
   * Set of file paths currently in git status (relative to cwd).
   * Used to filter filesystem changes to only tracked files.
   */
  gitChangedFiles: Set<string>;
}

/**
 * Metadata tracked for each file.
 */
interface FileMetadata {
  /** When the file last changed (ms since epoch) */
  timestamp: number;
  /** Whether the user has "seen" (interacted with) this file since last change */
  seen: boolean;
}

export interface UnseenTrackingResult {
  /**
   * Check if a file has unseen changes.
   */
  isUnseen: (path: string) => boolean;

  /**
   * Get the modification timestamp for a file, or null if it isn't tracked.
   */
  getTimestamp: (path: string) => number | null;

  /**
   * Mark a file as seen, when the user interacts with it.
   */
  markSeen: (path: string) => void;

  /**
   * Mark all files as seen at once.
   */
  markAllSeen: () => void;

  /**
   * Get count of unseen files (optionally filtered by paths).
   */
  getUnseenCount: (paths?: string[]) => number;

  /**
   * Total count of unseen files.
   */
  unseenCount: number;

  /**
   * Sort files by modification timestamp (most recent first).
   * Files without timestamps are sorted to the end alphabetically.
   */
  sortByTimestamp: <T extends [string, unknown]>(files: T[]) => T[];

  /**
   * Handle a path rename by transferring seen status from old paths to new paths.
   * Works for both files and folders. For folders, transfers status for all nested files.
   */
  handlePathRename: (oldPath: string, newPath: string) => void;
}

/**
 * Disabled tracking result - use when tracking is disabled.
 */
export const DISABLED_UNSEEN_TRACKING: UnseenTrackingResult = {
  isUnseen: () => false,
  getTimestamp: () => null,
  markSeen: () => {},
  markAllSeen: () => {},
  getUnseenCount: () => 0,
  unseenCount: 0,
  sortByTimestamp: <T extends [string, unknown]>(files: T[]): T[] => files,
  handlePathRename: () => {},
};

/**
 * Hook for unseen file change tracking: its state, its git status and
 * filesystem subscriptions, and the open file's exclusion.
 */
export function useUnseenTracking({
  git,
  cwd,
  enabled,
  currentlyOpenFile,
  gitChangedFiles,
}: UseUnseenTrackingOptions): UnseenTrackingResult {
  const [fileMetadata, setFileMetadata] = useState<Map<string, FileMetadata>>(
    () => new Map(),
  );

  // Track paths that should be ignored due to recent rename operations
  // This prevents marking files as unseen when they're just being renamed
  const renameGracePaths = useRef<Set<string>>(new Set());

  // Use refs for values that shouldn't trigger resubscription
  // This prevents the subscription from being torn down and recreated
  // every time the user selects a different file
  const currentlyOpenFileRef = useRef(currentlyOpenFile);
  const gitChangedFilesRef = useRef(gitChangedFiles);

  // Keep refs in sync
  useEffect(() => {
    currentlyOpenFileRef.current = currentlyOpenFile;
  }, [currentlyOpenFile]);

  useEffect(() => {
    gitChangedFilesRef.current = gitChangedFiles;
  }, [gitChangedFiles]);

  // ---------------------------------------------------------------------------
  // Tracking State
  // ---------------------------------------------------------------------------

  const isUnseen = useCallback(
    (path: string): boolean => {
      const metadata = fileMetadata.get(path);
      return metadata ? !metadata.seen : false;
    },
    [fileMetadata],
  );

  const getTimestamp = useCallback(
    (path: string): number | null => {
      const metadata = fileMetadata.get(path);
      return metadata?.timestamp ?? null;
    },
    [fileMetadata],
  );

  const markSeen = useCallback((path: string) => {
    setFileMetadata((prev) => {
      const metadata = prev.get(path);
      if (!metadata || metadata.seen) return prev;

      const next = new Map(prev);
      next.set(path, { ...metadata, seen: true });
      return next;
    });
  }, []);

  const markAllSeen = useCallback(() => {
    setFileMetadata((prev) => {
      let hasChanges = false;
      const next = new Map(prev);

      for (const [path, metadata] of next) {
        if (!metadata.seen) {
          next.set(path, { ...metadata, seen: true });
          hasChanges = true;
        }
      }

      return hasChanges ? next : prev;
    });
  }, []);

  const getUnseenCount = useCallback(
    (paths?: string[]): number => {
      if (paths) {
        return paths.filter((path) => {
          const metadata = fileMetadata.get(path);
          return metadata && !metadata.seen;
        }).length;
      }

      let count = 0;
      for (const metadata of fileMetadata.values()) {
        if (!metadata.seen) count++;
      }
      return count;
    },
    [fileMetadata],
  );

  const unseenCount = useMemo(() => getUnseenCount(), [getUnseenCount]);

  const sortByTimestamp = useCallback(
    <T extends [string, unknown]>(files: T[]): T[] => {
      return [...files].sort((a, b) => {
        const timeA = fileMetadata.get(a[0])?.timestamp ?? null;
        const timeB = fileMetadata.get(b[0])?.timestamp ?? null;

        // Files without timestamps go to the end
        if (timeA === null && timeB === null) {
          return a[0].localeCompare(b[0]);
        }
        if (timeA === null) return 1;
        if (timeB === null) return -1;

        // Sort by timestamp descending (most recent first)
        if (timeA !== timeB) {
          return timeB - timeA;
        }

        // Fall back to alphabetical for same timestamp
        return a[0].localeCompare(b[0]);
      });
    },
    [fileMetadata],
  );

  /**
   * Mark changed files as unseen with a fresh timestamp, skipping any under a
   * path that was just renamed. It's stable, so the subscriptions below don't
   * churn.
   */
  const markChanged = useCallback((paths: string[]) => {
    const gracePaths = renameGracePaths.current;
    const changed = paths.filter((path) => {
      for (const gracePrefix of gracePaths) {
        if (path === gracePrefix || path.startsWith(gracePrefix + "/")) {
          return false;
        }
      }
      return true;
    });
    if (changed.length === 0) return;

    const now = Date.now();
    setFileMetadata((prev) => {
      const next = new Map(prev);
      for (const path of changed) {
        next.set(path, { timestamp: now, seen: false });
      }
      return next;
    });
  }, []);

  /**
   * Handle a path rename by transferring metadata from old paths to new paths.
   * Works for both files and folders. For folders, transfers status for all nested files.
   *
   * IMPORTANT: Due to race conditions, git status may fire `added` events for the
   * new paths BEFORE or AFTER this function runs. We handle this by:
   * 1. Adding the new path to a "grace period" set that blocks markChanged
   * 2. Transferring any existing metadata from old paths to new paths
   * 3. Clearing the grace period after a short delay
   */
  const handlePathRename = useCallback(
    (oldPrefix: string, newPrefix: string) => {
      // Add the new prefix to grace paths BEFORE doing anything else
      // This prevents any markChanged calls from marking new paths as unseen
      renameGracePaths.current.add(newPrefix);

      // Clear the grace period after a delay (give git status time to settle)
      setTimeout(() => {
        renameGracePaths.current.delete(newPrefix);
      }, 500);

      setFileMetadata((prev) => {
        // First pass: collect transfers from old paths to new paths
        // These take PRIORITY over any existing entries at the new paths
        const transfers = new Map<string, FileMetadata>();
        for (const [path, metadata] of prev) {
          if (path === oldPrefix || path.startsWith(oldPrefix + "/")) {
            const newPath =
              path === oldPrefix
                ? newPrefix
                : newPrefix + path.slice(oldPrefix.length);
            transfers.set(newPath, metadata);
          }
        }

        if (transfers.size === 0) {
          return prev;
        }

        // Second pass: build new map
        // - Skip old prefix paths (they're being transferred)
        // - For new prefix paths, use transferred metadata (priority) or keep existing
        // - Keep all other paths as-is
        const next = new Map<string, FileMetadata>();
        for (const [path, metadata] of prev) {
          if (path === oldPrefix || path.startsWith(oldPrefix + "/")) {
            // Skip old paths - they're being transferred
            continue;
          }
          const transferred = transfers.get(path);
          if (transferred !== undefined) {
            // This path matches a transfer target - use the transferred metadata
            // (handles race condition where git added new path before rename completed)
            next.set(path, transferred);
            transfers.delete(path); // Mark as handled
          } else {
            // Keep other paths as-is
            next.set(path, metadata);
          }
        }

        // Add any remaining transfers (new paths that weren't in the map yet)
        for (const [newPath, metadata] of transfers) {
          next.set(newPath, metadata);
        }

        return next;
      });
    },
    [],
  );

  // ---------------------------------------------------------------------------
  // Git Status Subscription
  // ---------------------------------------------------------------------------

  useEffect(() => {
    if (!enabled) return;

    const cleanup = git.onStatusChanged((event) => {
      // Mark newly added files as unseen
      // We only process event.added, not event.modified, because:
      // - Modified includes staging state changes (stage/unstage)
      // - Actual content changes are handled by the filesystem watcher
      if (event.added.length > 0) {
        // Filter out the currently open file - user is already looking at it
        const openFile = currentlyOpenFileRef.current;
        const filesToMark = openFile
          ? event.added.filter((path) => path !== openFile)
          : event.added;

        if (filesToMark.length > 0) {
          markChanged(filesToMark);
        }
      }
    });

    return cleanup;
  }, [git, enabled, markChanged]);

  // ---------------------------------------------------------------------------
  // Filesystem Watcher Subscription
  // ---------------------------------------------------------------------------

  useEffect(() => {
    if (!enabled || !cwd) return;

    let fsApi: ReturnType<
      typeof FileSystemSubscriptionPool.getInstance
    > | null = null;
    let cleanup: (() => void) | null = null;

    try {
      fsApi = FileSystemSubscriptionPool.getInstance();
      const api = fsApi.acquire(cwd);

      // Subscribe to all file content changes in this cwd
      cleanup = api.onAnyFileContentChanged((fullPath: string) => {
        // Convert full path to relative path from cwd
        // Use case-insensitive comparison on macOS/Windows
        const cwdWithSlash = cwd.endsWith("/") ? cwd : cwd + "/";
        const normalizedFullPath = normalizePathForKey(fullPath);
        const normalizedCwdWithSlash = normalizePathForKey(cwdWithSlash);

        if (!normalizedFullPath.startsWith(normalizedCwdWithSlash)) return;

        // Extract relative path - use the normalized prefix length for correct slicing
        const relativePath = fullPath.slice(cwdWithSlash.length);
        const normalizedRelativePath = normalizePathForKey(relativePath);

        // Use normalized paths for comparisons
        const normalizedOpenFile = currentlyOpenFileRef.current
          ? normalizePathForKey(currentlyOpenFileRef.current)
          : null;
        const isCurrentlyOpen = normalizedRelativePath === normalizedOpenFile;

        // Skip if this is the currently open file - user is already looking at it
        if (isCurrentlyOpen) return;

        // Find matching path in gitChangedFiles (case-insensitive on macOS/Windows)
        // We need to find the original path from git to pass to markChanged
        let matchedGitPath: string | null = null;
        for (const gitPath of gitChangedFilesRef.current) {
          if (normalizePathForKey(gitPath) === normalizedRelativePath) {
            matchedGitPath = gitPath;
            break;
          }
        }

        // Only process if it's a file we're tracking (in git status)
        if (matchedGitPath) {
          markChanged([matchedGitPath]);
        }
      });
    } catch {
      // FileSystemSubscription not available (e.g., in test environment)
    }

    return () => {
      cleanup?.();
      if (fsApi) {
        fsApi.release(cwd);
      }
    };
  }, [cwd, enabled, markChanged]);

  // ---------------------------------------------------------------------------
  // Return API
  // ---------------------------------------------------------------------------

  if (!enabled) {
    return DISABLED_UNSEEN_TRACKING;
  }

  return {
    isUnseen,
    getTimestamp,
    markSeen,
    markAllSeen,
    getUnseenCount,
    unseenCount,
    sortByTimestamp,
    handlePathRename,
  };
}
