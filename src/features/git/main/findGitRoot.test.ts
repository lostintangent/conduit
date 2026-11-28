import * as fsp from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { findGitRoot } from "./findGitRoot";

describe("findGitRoot", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await fsp.realpath(
      await fsp.mkdtemp(path.join(os.tmpdir(), "find-git-root-")),
    );
  });

  afterEach(async () => {
    await fsp.rm(dir, { recursive: true, force: true });
  });

  it("finds the repo from the root and from a nested folder", async () => {
    await fsp.mkdir(path.join(dir, ".git"));
    await fsp.mkdir(path.join(dir, "src", "components"), { recursive: true });

    expect(await findGitRoot(dir)).toBe(dir);
    expect(await findGitRoot(path.join(dir, "src", "components"))).toBe(dir);
  });

  it("finds a worktree, whose .git is a file", async () => {
    await fsp.writeFile(path.join(dir, ".git"), "gitdir: /elsewhere\n");

    expect(await findGitRoot(dir)).toBe(dir);
  });

  it("returns null outside a repo", async () => {
    expect(await findGitRoot(dir)).toBeNull();
  });

  it("keeps the symlinked path the caller used", async () => {
    const repo = path.join(dir, "repo");
    const link = path.join(dir, "link");
    await fsp.mkdir(path.join(repo, ".git"), { recursive: true });
    await fsp.mkdir(path.join(repo, "src"));
    await fsp.symlink(repo, link);

    expect(await findGitRoot(path.join(link, "src"))).toBe(link);
  });
});
