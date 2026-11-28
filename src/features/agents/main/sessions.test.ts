import { expect, it, vi } from "vitest";

vi.mock("./git", () => ({
  fileExists: vi.fn(),
  findRepoRoot: vi.fn(async () => null),
  runGit: vi.fn(),
  safeGitCommand: vi.fn(),
}));

const { spawnSession } = await import("./sessions");

// The renderer shows this message as is, so it has to say what to do.
it("explains that an agent session needs a Git repository", async () => {
  await expect(spawnSession("/tmp/not-a-repo")).rejects.toThrow(
    "No Git repository found. Agent sessions require a Git repository to create an isolated worktree.",
  );
});
