import { promises as fs } from "node:fs";
import * as path from "node:path";
import type { SimpleGit } from "simple-git";
import { createGit } from "@features/git/main/createGit";
import { createSymlinks, synchronizeSymlinks } from "./symlinks";

export async function repoExists(repoPath: string): Promise<boolean> {
  try {
    await fs.access(path.join(repoPath, ".git"));
    return true;
  } catch {
    return false;
  }
}

export async function getRemoteUrl(repoPath: string): Promise<string | null> {
  try {
    const remotes = await createGit(repoPath).getRemotes(true);
    const origin = remotes.find((r) => r.name === "origin");
    return origin?.refs.fetch || null;
  } catch {
    return null;
  }
}

/** Clones the repo and links its files into the home directory. */
export async function cloneRepo(
  url: string,
  repoPath: string,
  homeDirectory: string,
): Promise<void> {
  await fs.mkdir(repoPath, { recursive: true });
  await createGit().clone(url, repoPath);
  await createSymlinks(repoPath, homeDirectory);
}

/** Commits local edits, if there are any, and returns whether there were. */
async function commitEdits(git: SimpleGit): Promise<boolean> {
  if ((await git.status()).isClean()) return false;
  await git.add(".");
  await git.commit("Auto-update from Conduit");
  return true;
}

export async function commitAndPush(git: SimpleGit): Promise<void> {
  if (await commitEdits(git)) {
    await git.push();
  }
}

/**
 * Commits any local edits, rebases them onto the remote's, and pushes them,
 * then links whatever the pull brought in. Committing first sends out an edit
 * whose debounced push quit cut short, and rebasing keeps it when the remote
 * moved too. A rebase that conflicts is aborted, so the files keep the local
 * edits rather than conflict markers.
 */
export async function syncRepo(
  git: SimpleGit,
  repoPath: string,
  homeDirectory: string,
): Promise<void> {
  await commitEdits(git);
  try {
    await git.pull(["--rebase"]);
  } catch (error) {
    await git.rebase(["--abort"]).catch(() => {});
    throw error;
  }
  if ((await git.status()).ahead > 0) {
    await git.push();
  }
  await synchronizeSymlinks(repoPath, homeDirectory);
}
