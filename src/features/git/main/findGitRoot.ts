import * as fs from "node:fs";
import * as path from "node:path";

/**
 * The nearest folder at or above `startPath` holding a `.git` folder, or the
 * `.git` file a worktree or submodule has. It's spelled the way the caller
 * spelled `startPath`, so a repo opened through a symlink keeps that path.
 */
export async function findGitRoot(startPath: string): Promise<string | null> {
  let current = path.resolve(startPath);
  while (true) {
    try {
      await fs.promises.access(path.join(current, ".git"));
      return current;
    } catch {
      const parent = path.dirname(current);
      if (parent === current) return null;
      current = parent;
    }
  }
}
