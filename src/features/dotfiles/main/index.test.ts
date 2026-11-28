import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { appendFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getStatus, setDotfilesRepo } from "./index";
import { stopSync } from "./sync";

let root: string;
let home: string;
let remote: string;
let clone: string;
const gitEnv = [
  "GIT_CONFIG_GLOBAL",
  "GIT_CONFIG_NOSYSTEM",
  "GIT_DIR",
  "GIT_WORK_TREE",
  "GIT_INDEX_FILE",
];
const savedEnv = gitEnv.map((key) => [key, process.env[key]] as const);

vi.mock("electron", () => ({
  app: { getPath: () => home },
  BrowserWindow: { getAllWindows: () => [] },
}));

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", args, { cwd, encoding: "utf8", stdio: "pipe" }).trim();

// Another Mac that shares the repo.
const pushFromElsewhere = async (file: string, line: string) => {
  const elsewhere = path.join(root, "elsewhere");
  git(root, "clone", "-q", remote, elsewhere);
  await appendFile(path.join(elsewhere, file), line);
  git(elsewhere, "commit", "-qam", "Edit from elsewhere");
  git(elsewhere, "push", "-q");
};

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "conduit-dotfiles-"));
  home = path.join(root, "home");
  remote = path.join(root, "remote.git");
  clone = path.join(home, ".conduit", "dotfiles");

  // Git runs without the user's config, which could sign commits, and outside
  // the repo the tests run in, which a git hook would point it at.
  const config = path.join(root, "gitconfig");
  await writeFile(
    config,
    "[user]\n\tname = Test\n\temail = test@example.com\n[init]\n\tdefaultBranch = main\n",
  );
  for (const key of gitEnv) {
    delete process.env[key];
  }
  process.env.GIT_CONFIG_GLOBAL = config;
  process.env.GIT_CONFIG_NOSYSTEM = "1";

  git(root, "init", "-q", "--bare", remote);
  const seed = path.join(root, "seed");
  git(root, "clone", "-q", remote, seed);
  await writeFile(path.join(seed, ".zshrc"), "export A=1\n");
  await writeFile(path.join(seed, ".gitconfig"), "[core]\n");
  git(seed, "add", ".");
  git(seed, "commit", "-qm", "Initial commit");
  git(seed, "push", "-q", "origin", "main");
  git(root, "clone", "-q", remote, clone);

  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(async () => {
  await stopSync();
  vi.restoreAllMocks();
  for (const [key, value] of savedEnv) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  await rm(root, { recursive: true, force: true });
});

it("pushes an edit the last session left waiting, on top of the remote's", async () => {
  await pushFromElsewhere(".gitconfig", "\tautocrlf = false\n");
  await appendFile(path.join(clone, ".zshrc"), "export B=2\n");

  await setDotfilesRepo(remote);

  expect(getStatus()).toBe("idle");
  expect(git(root, "--git-dir", remote, "show", "main:.zshrc")).toBe(
    "export A=1\nexport B=2",
  );
  expect(await readFile(path.join(home, ".gitconfig"), "utf8")).toBe(
    "[core]\n\tautocrlf = false\n",
  );
});

it("keeps the local edit when the remote's conflicts with it", async () => {
  await pushFromElsewhere(".zshrc", "export B=elsewhere\n");
  await appendFile(path.join(clone, ".zshrc"), "export B=here\n");

  await setDotfilesRepo(remote);

  expect(getStatus()).toBe("failed");
  expect(await readFile(path.join(clone, ".zshrc"), "utf8")).toBe(
    "export A=1\nexport B=here\n",
  );
  expect(existsSync(path.join(clone, ".git", "rebase-merge"))).toBe(false);
});
