/**
 * DirectoryCache - LRU cache for directory listings.
 *
 * This module provides a module-level singleton cache for directory entries.
 * It's designed to make file tree rendering instant by avoiding repeated
 * disk I/O for frequently accessed directories.
 *
 * Key Design Decisions:
 *
 * 1. **Module-level singleton**: The cache persists across component
 *    mount/unmount cycles. If a user closes and reopens a file tree,
 *    the cache is still warm.
 *
 * 2. **LRU eviction**: Limits memory usage by evicting least-recently-used
 *    entries when the cache is full. The map's insertion order is the
 *    recency order, so a read or write moves its folder to the end.
 *
 * 3. **Path normalization**: Handles trailing slashes and ensures
 *    consistent cache keys regardless of how paths are formatted.
 *
 * Memory Budget:
 * - Average directory: ~20 files × 50 bytes = 1KB
 * - 500 directories = ~500KB
 * - Reasonable for long-running editor sessions
 */

import { normalizePathForComparison, pathStartsWith } from "./pathUtils";
import { compareEntries, type DirectoryEntry } from "../model";

/**
 * LRU cache for directory listings. The app shares one, `DirectoryCache`.
 */
export class DirectoryCacheImpl {
  /** Listings by normalized path, least recently used first. */
  private cache = new Map<string, DirectoryEntry[]>();

  constructor(private readonly maxSize = 500) {}

  // -------------------------------------------------------------------------
  // Core Operations
  // -------------------------------------------------------------------------

  /**
   * Get a cached directory listing, which makes it the most recently used.
   *
   * @param dirPath - Absolute path to the directory
   * @returns The entries if cached, undefined if not
   */
  get(dirPath: string): DirectoryEntry[] | undefined {
    const normalizedPath = this.normalizePath(dirPath);
    const entries = this.cache.get(normalizedPath);

    if (entries) {
      this.cache.delete(normalizedPath);
      this.cache.set(normalizedPath, entries);
    }

    return entries;
  }

  /**
   * Cache a directory listing, as the most recently used.
   *
   * If the cache is full, the least-recently-used entry is evicted.
   *
   * @param dirPath - Absolute path to the directory
   * @param entries - Directory entries to cache
   */
  set(dirPath: string, entries: DirectoryEntry[]): void {
    const normalizedPath = this.normalizePath(dirPath);

    // Map.set keeps a present key in its old place
    if (!this.cache.delete(normalizedPath) && this.cache.size >= this.maxSize) {
      const leastRecentlyUsed = this.cache.keys().next().value;
      if (leastRecentlyUsed !== undefined) {
        this.cache.delete(leastRecentlyUsed);
      }
    }

    this.cache.set(normalizedPath, entries);
  }

  /**
   * Check if a directory is cached, without counting as a use.
   *
   * @param dirPath - Absolute path to the directory
   * @returns true if the directory is in the cache
   */
  has(dirPath: string): boolean {
    const normalizedPath = this.normalizePath(dirPath);
    return this.cache.has(normalizedPath);
  }

  // -------------------------------------------------------------------------
  // In-Place Updates
  // -------------------------------------------------------------------------

  /**
   * Add a single entry to a cached directory listing, without counting as a use.
   *
   * If the directory is not cached, this is a no-op.
   * If an entry with the same name already exists, it is replaced.
   *
   * @param dirPath - Absolute path to the directory
   * @param entry - The entry to add
   */
  addEntry(dirPath: string, entry: DirectoryEntry): void {
    const normalizedPath = this.normalizePath(dirPath);
    const cached = this.cache.get(normalizedPath);

    if (!cached) {
      return; // Directory not cached, nothing to update
    }

    // Remove existing entry with same name if present
    // Use case-insensitive comparison on macOS/Windows
    const entries = cached.filter(
      (e) => !this.entryNamesMatch(e.name, entry.name),
    );
    entries.push(entry);
    entries.sort(compareEntries);

    this.cache.set(normalizedPath, entries);
  }

  /**
   * Remove a single entry from a cached directory listing, without counting
   * as a use.
   *
   * If the directory is not cached or the entry doesn't exist, this is a no-op.
   *
   * @param dirPath - Absolute path to the directory
   * @param entryName - Name of the entry to remove
   */
  removeEntry(dirPath: string, entryName: string): void {
    const normalizedPath = this.normalizePath(dirPath);
    const cached = this.cache.get(normalizedPath);

    if (!cached) {
      return; // Directory not cached, nothing to update
    }

    // Use case-insensitive comparison on macOS/Windows
    this.cache.set(
      normalizedPath,
      cached.filter((e) => !this.entryNamesMatch(e.name, entryName)),
    );
  }

  /**
   * Remove a cached entry completely.
   *
   * Use this when a directory is deleted or you want to force a fresh read.
   *
   * @param dirPath - Absolute path to the directory
   */
  delete(dirPath: string): void {
    this.cache.delete(this.normalizePath(dirPath));
  }

  /**
   * Clear the entire cache.
   *
   * Use sparingly - typically only needed for testing or major CWD changes.
   */
  clear(): void {
    this.cache.clear();
  }

  /**
   * Get all cached directory paths under a given prefix.
   *
   * Used for bulk operations like refreshing gitignore status.
   * Does NOT update access order (peek operation).
   *
   * @param prefix - Path prefix to filter by (e.g., git root)
   * @returns Array of cached paths that start with the prefix
   */
  getPathsUnder(prefix: string): string[] {
    const normalizedPrefix = this.normalizePath(prefix);
    const paths: string[] = [];

    // Use case-aware comparison (handles macOS/Windows case-insensitivity)
    const prefixToMatch = normalizePathForComparison(normalizedPrefix);

    for (const cachedPath of this.cache.keys()) {
      const pathToMatch = normalizePathForComparison(cachedPath);
      // Include exact match and children (prefix + /)
      if (
        pathToMatch === prefixToMatch ||
        pathStartsWith(cachedPath, normalizedPrefix)
      ) {
        paths.push(cachedPath); // Return original path, not lowercased
      }
    }

    return paths;
  }

  // -------------------------------------------------------------------------
  // Internal Helpers
  // -------------------------------------------------------------------------

  /**
   * Normalize a path for consistent cache keys.
   *
   * - Removes trailing slashes (except for root '/')
   * - Lowercases on case-insensitive filesystems (macOS/Windows)
   * - Ensures consistent format
   */
  private normalizePath(dirPath: string): string {
    let normalized = dirPath;

    // Remove trailing slash unless it's the root
    if (normalized.length > 1 && normalized.endsWith("/")) {
      normalized = normalized.slice(0, -1);
    }

    // Normalize case on case-insensitive filesystems
    // This ensures watcher events (with canonical casing) match cached entries
    return normalizePathForComparison(normalized);
  }

  /**
   * Check if two entry names match, ignoring case.
   *
   * This ensures that when a watcher reports a file with different casing than
   * what's in the cache, we still match correctly.
   */
  private entryNamesMatch(name1: string, name2: string): boolean {
    return name1.toLowerCase() === name2.toLowerCase();
  }
}

// ============================================================================
// Module-Level Singleton Export
// ============================================================================

/**
 * The global directory cache instance.
 *
 * All providers and components share this single cache.
 * This ensures cache hits across different parts of the application
 * and prevents duplicate caching of the same directories.
 */
export const DirectoryCache = new DirectoryCacheImpl();
