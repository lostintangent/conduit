import {
  mkdir,
  mkdtemp,
  readlink,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createSymlinks } from "./symlinks";

let root: string;
let repo: string;
let home: string;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "conduit-symlinks-"));
  repo = path.join(root, "repo");
  home = path.join(root, "home");
  await mkdir(repo);
  await mkdir(home);
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

it("leaves a symlink another tool made where it points", async () => {
  await writeFile(path.join(repo, ".zshrc"), "");
  const elsewhere = path.join(root, "elsewhere", ".zshrc");
  await symlink(elsewhere, path.join(home, ".zshrc"));

  await createSymlinks(repo, home);

  expect(await readlink(path.join(home, ".zshrc"))).toBe(elsewhere);
});
