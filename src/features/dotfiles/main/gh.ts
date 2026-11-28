import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/**
 * Normalize a dotfiles repository URL or owner/repo string into a full GitHub HTTPS URL.
 *
 * Supports formats like:
 * - owner/repo
 * - github.com/owner/repo
 * - https://github.com/owner/repo
 * - https://github.com/owner/repo.git
 *
 * @param input - The repository identifier to normalize
 * @returns Full HTTPS GitHub URL, or null if input is invalid
 */
export function normalizeDotfilesRepo(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Remove trailing .git extension for consistent pattern matching
  const withoutGit = trimmed.replace(/\.git$/, "");

  // Extract owner/repo from GitHub URLs or simple format
  const githubMatch = withoutGit.match(
    /(?:(?:https?:\/\/)?(?:www\.)?github\.com\/)?([^/\s]+)\/([^/\s]+)$/,
  );

  if (githubMatch) {
    const [, owner, repo] = githubMatch;
    return `https://github.com/${owner}/${repo}.git`;
  }

  // Non-GitHub URL (e.g., GitLab, Bitbucket) - return as-is
  if (/^https?:\/\//.test(trimmed)) {
    return trimmed;
  }

  return null;
}

/** The URL of the "dotfiles" repo on the user's GitHub account. */
async function dotfilesRepoUrl(): Promise<string> {
  const { stdout } = await execFileAsync("gh", [
    "repo",
    "view",
    "dotfiles",
    "--json",
    "url",
  ]);
  return JSON.parse(stdout).url;
}

/**
 * Finds a "dotfiles" repo on the user's GitHub account. Most users have none,
 * and some don't have gh, so either way there's no URL.
 */
export function discoverDotfilesRepo(): Promise<string | undefined> {
  return dotfilesRepoUrl().catch(() => undefined);
}

/** Creates a private "dotfiles" repo on the user's GitHub account. */
export async function createDotfilesRepo(): Promise<string> {
  await execFileAsync("gh", ["repo", "create", "dotfiles", "--private"]);
  return dotfilesRepoUrl();
}
