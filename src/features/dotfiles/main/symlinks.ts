/**
 * Symlink management for dotfiles.
 * Handles creating and removing symlinks between the repo and home directory.
 */

import { promises as fs } from "node:fs";
import * as path from "node:path";

const MAX_CLEANUP_DEPTH = 4;
const EXCLUDED_FILES = [".git", "README.md"];

/**
 * macOS directories that require Full Disk Access permission.
 * Accessing these without FDA triggers the "access data from other apps" dialog.
 * These directories never contain dotfiles, so we skip them during cleanup.
 */
const MACOS_PROTECTED_DIRECTORIES = new Set([
  "Library",
  "Pictures",
  "Music",
  "Movies",
  "Applications",
]);

/** Where a symlink points, or null for anything that isn't one. */
async function readLink(linkPath: string): Promise<string | null> {
  return fs.readlink(linkPath).catch(() => null);
}

function isInside(target: string | null, directory: string): boolean {
  return (
    target !== null &&
    (target === directory || target.startsWith(directory + path.sep))
  );
}

/**
 * Checks if any parent directory of destPath is a symlink pointing into repoPath.
 */
async function isParentSymlinkedToRepo(
  destPath: string,
  repoPath: string,
  homeDirectory: string,
): Promise<boolean> {
  let current = path.dirname(destPath);

  while (current.length >= homeDirectory.length && current !== homeDirectory) {
    if (isInside(await readLink(current), repoPath)) {
      return true;
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }

  return false;
}

/**
 * Synchronizes symlinks between the dotfiles repo and home directory.
 *
 * This is the main entry point for symlink management. It:
 * 1. Removes broken symlinks (handles deletions/renames from remote)
 * 2. Creates/updates symlinks (handles additions from remote)
 *
 * Safe to call on both initial clone and subsequent fetches.
 */
export async function synchronizeSymlinks(
  repoPath: string,
  homeDirectory: string,
): Promise<void> {
  await cleanupBrokenSymlinks(repoPath, homeDirectory, homeDirectory);
  await createSymlinks(repoPath, homeDirectory);
}

/**
 * Removes all symlinks that point to the dotfiles repository.
 * Used when clearing the dotfiles repo from settings.
 */
export async function removeSymlinks(
  repoPath: string,
  homeDirectory: string,
): Promise<void> {
  let items: string[];
  try {
    items = await fs.readdir(repoPath);
  } catch {
    return;
  }

  for (const item of items) {
    if (EXCLUDED_FILES.includes(item)) continue;

    const sourcePath = path.join(repoPath, item);
    const destPath = path.join(homeDirectory, item);

    try {
      const destStats = await fs.lstat(destPath);

      if (destStats.isSymbolicLink()) {
        if ((await fs.readlink(destPath)) === sourcePath) {
          await fs.unlink(destPath);
        }
      } else if (
        destStats.isDirectory() &&
        (await fs.lstat(sourcePath)).isDirectory()
      ) {
        await removeSymlinks(sourcePath, destPath);
      }
    } catch {
      // Dest doesn't exist, nothing to remove
    }
  }
}

/**
 * Syncs a single symlink when a file is created/deleted in the repo.
 *
 * Note: This only handles direct symlinks. If a parent directory is already
 * symlinked to the repo, the new file is automatically visible and no action
 * is needed (nor should we create a nested symlink).
 */
export async function syncSymlink(
  repoPath: string,
  homeDirectory: string,
  filePath: string,
  remove = false,
): Promise<void> {
  if (!isInside(filePath, repoPath)) return;

  const relativePath = path.relative(repoPath, filePath);
  const destPath = path.join(homeDirectory, relativePath);

  if (remove) {
    if ((await readLink(destPath)) === filePath) {
      await fs.unlink(destPath);
    }
    return;
  }

  // If a parent is already symlinked to our repo, file is auto-visible
  if (await isParentSymlinkedToRepo(destPath, repoPath, homeDirectory)) {
    return;
  }

  try {
    // Check if destination already exists
    await fs.lstat(destPath);
    return; // Exists, don't overwrite
  } catch {
    // Doesn't exist, proceed
  }

  try {
    await fs.mkdir(path.dirname(destPath), { recursive: true });
    await fs.symlink(filePath, destPath);
  } catch (err) {
    console.warn(`Failed to sync symlink for ${relativePath}:`, err);
  }
}

/**
 * Creates symlinks from repo to home directory, recursively merging with
 * existing directories.
 */
export async function createSymlinks(
  sourceDir: string,
  destDir: string,
): Promise<void> {
  let items: string[];
  try {
    items = await fs.readdir(sourceDir);
  } catch {
    return;
  }

  for (const item of items) {
    if (EXCLUDED_FILES.includes(item)) continue;

    const source = path.join(sourceDir, item);
    const dest = path.join(destDir, item);

    try {
      const destStats = await fs.lstat(dest).catch(() => null);

      if (!destStats) {
        await fs.symlink(source, dest);
      } else if (
        destStats.isDirectory() &&
        (await fs.lstat(source)).isDirectory()
      ) {
        // Both are real directories, recurse to merge
        await createSymlinks(source, dest);
      } else if (!destStats.isSymbolicLink()) {
        // Conflict: existing file, skip to preserve user data
        console.warn(
          `Skipping symlink for ${item}: already exists and is not a symlink/mergeable dir`,
        );
      }
      // A symlink is ours already, or another tool's, which stays
    } catch (err) {
      console.warn(`Failed to process symlink for ${item}:`, err);
    }
  }
}

/**
 * Scans home directory for broken symlinks pointing into the repo and removes them.
 * Limited to MAX_CLEANUP_DEPTH levels to avoid scanning the entire filesystem.
 * Skips macOS protected directories (Library, Pictures, etc.) to avoid triggering
 * the "access data from other apps" permission dialog.
 */
async function cleanupBrokenSymlinks(
  repoPath: string,
  currentDir: string,
  homeDirectory: string,
  depth = 0,
): Promise<void> {
  if (depth >= MAX_CLEANUP_DEPTH) return;

  let items: string[];
  try {
    items = await fs.readdir(currentDir);
  } catch {
    return;
  }

  for (const item of items) {
    // Skip macOS protected directories at the home directory level
    if (currentDir === homeDirectory && MACOS_PROTECTED_DIRECTORIES.has(item)) {
      continue;
    }

    const itemPath = path.join(currentDir, item);

    try {
      const stats = await fs.lstat(itemPath);

      if (stats.isSymbolicLink()) {
        const target = await fs.readlink(itemPath);
        if (isInside(target, repoPath)) {
          try {
            await fs.access(target);
          } catch {
            // Target doesn't exist - broken symlink, remove it
            await fs.unlink(itemPath);
          }
        }
        // Don't recurse into symlinked directories
      } else if (stats.isDirectory()) {
        await cleanupBrokenSymlinks(
          repoPath,
          itemPath,
          homeDirectory,
          depth + 1,
        );
      }
    } catch {
      // Skip items we can't access
    }
  }
}
